#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""音效建置：網路上的 CC0 素材 → 剪輯、疊層、響度對齊 → assets/pack_sfx.js

  python tools/sfx_build.py --fetch    下載原始素材到 tools/raw/sfx（已經有的跳過）
  python tools/sfx_build.py            建置 assets/pack_sfx.js；試聽檔放在 tools/raw/sfx_out/（<名稱>_<變體>.mp3）
  python tools/sfx_build.py ui.click   只重做這幾個（其他沿用 tools/raw/sfx_out 裡上次的結果），方便一個一個調

需要：Python 3.8+、numpy、scipy、ffmpeg（含 libmp3lame）。
素材全部是 CC0（公眾領域）：Freesound（只用授權 = Creative Commons 0 的）、Kenney、OpenGameArt 上 rubberduck / artisticdude 的音效包。
出處清單在 README 的「音效」一節，也會寫到 tools/raw/sfx_out/sources.json。

每個素材（RECIPES 裡的一項）可以有好幾個變體；遊戲裡輪流挑、不連續重複。處理流程：
  取段落 → 修剪 → 變速（音高）/ 濾波 / 反轉 / 殘響 → 疊層（加上合成的低頻衝擊、噪音上升音、風聲、心跳）
  → 每個變體各自對齊響度（最大瞬時響度 -14 LUFS，峰值 -1 dBFS，超過的用限制器壓）→ 單聲道 mp3
持續音（LOOPS）頭尾交叉淡化成無縫循環，前後再各接 0.1 秒循環本身的內容，鍵名帶上循環區間（sfx/名稱/編號@起點,終點），
這樣不管瀏覽器解 mp3 時有沒有扣掉編碼器延遲，循環點都是接得上的。
"""
import os, sys, io, re, json, glob, base64, subprocess, shutil, zipfile, urllib.request
from fractions import Fraction
import numpy as np
from scipy import signal
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RAW = os.path.join(HERE, 'raw', 'sfx')
OUTD = os.path.join(HERE, 'raw', 'sfx_out')
PACK = os.path.join(ROOT, 'assets', 'pack_sfx.js')
TARGET, CEIL, MAXLIM = -14.0, -1.5, 4.0        # 最大瞬時響度 LUFS、峰值上限 dBFS、限制器最多壓幾 dB
LOOP_PAD = 0.1

# ====================================================================
# 素材來源
# ====================================================================
PFX = {
    'fs': 'fs/{}.ogg',
    'ki': 'kenney_interface-sounds/Audio/{}.ogg', 'kim': 'kenney_impact-sounds/Audio/{}.ogg',
    'kc': 'kenney_casino-audio/Audio/{}.ogg', 'kr': 'kenney_rpg-audio/Audio/{}.ogg',
    'ks': 'kenney_sci-fi-sounds/Audio/{}.ogg', 'ku': 'kenney_ui-audio/Audio/{}.ogg',
    's100': 'oga_100-CC0-SFX_0/{}.ogg', 'wm': 'oga_100-CC0-wood-metal-SFX/{}.ogg',
    'r80': 'oga_80-CC0-RPG-SFX_0/{}.ogg', 'c80': 'oga_80-CC0-creature-SFX_0/{}.ogg',
    'bf': 'oga_sfx_breaking_and_falling/{}.ogg', 'rpg': 'oga_rpg_sound_pack/RPG Sound Pack/{}.*',
}
KENNEY = {'kenney_interface-sounds': 'interface-sounds', 'kenney_impact-sounds': 'impact-sounds', 'kenney_casino-audio': 'casino-audio',
          'kenney_rpg-audio': 'rpg-audio', 'kenney_sci-fi-sounds': 'sci-fi-sounds', 'kenney_ui-audio': 'ui-audio'}
OGA = {'oga_100-CC0-SFX_0': ('100-cc0-sfx', '100-CC0-SFX_0.zip'), 'oga_100-CC0-wood-metal-SFX': ('100-cc0-metal-and-wood-sfx', '100-CC0-wood-metal-SFX.zip'),
       'oga_80-CC0-RPG-SFX_0': ('80-cc0-rpg-sfx', '80-CC0-RPG-SFX_0.zip'), 'oga_80-CC0-creature-SFX_0': ('80-cc0-creature-sfx', '80-CC0-creature-SFX_0.zip'),
       'oga_sfx_breaking_and_falling': ('75-cc0-breaking-falling-hit-sfx', 'sfx_breaking_and_falling.zip'), 'oga_rpg_sound_pack': ('rpg-sound-pack', 'rpg_sound_pack.zip')}
# Freesound：編號 → (作者, 標題, 預覽檔網址)。只列有用到的；授權都是 CC0
FS = {}  # 由下方 FS_LIST 展開
FS_LIST = '''
60011	qubodup	whoosh 24	https://cdn.freesound.org/previews/60/60011_71257-hq.ogg
60025	qubodup	Double Whoosh 2	https://cdn.freesound.org/previews/60/60025_71257-hq.ogg
75329	Oddworld	oddworld_ReverseBang.wav	https://cdn.freesound.org/previews/75/75329_339378-hq.ogg
84322	Splashdust	flipCard.wav	https://cdn.freesound.org/previews/84/84322_754949-hq.ogg
90801	fotoshop	Ripping Paper.wav	https://cdn.freesound.org/previews/90/90801_428447-hq.ogg
85568	JoelAudio	DRAGON_ROAR.wav	https://cdn.freesound.org/previews/85/85568_1206321-hq.ogg
105302	kovrov	massive.wav	https://cdn.freesound.org/previews/105/105302_1065505-hq.ogg
105303	kovrov	massiveamorph.wav	https://cdn.freesound.org/previews/105/105303_1065505-hq.ogg
105307	kovrov	prettyclose.wav	https://cdn.freesound.org/previews/105/105307_1065505-hq.ogg
132874	ecfike	Monster Short Roar.wav	https://cdn.freesound.org/previews/132/132874_2337290-hq.ogg
143565	YvesSch	zap.mp3	https://cdn.freesound.org/previews/143/143565_2581209-hq.ogg
157616	bspiller5	Fire Breath.wav	https://cdn.freesound.org/previews/157/157616_2554042-hq.ogg
167916	ani_music	Steel chain hard clicking	https://cdn.freesound.org/previews/167/167916_3008343-hq.ogg
181772	keweldog	tearing paper.wav	https://cdn.freesound.org/previews/181/181772_3153523-hq.ogg
207397	jameswrowles	Guillotine Rec 6.wav	https://cdn.freesound.org/previews/207/207397_3874107-hq.ogg
211624	qubodup	Magic Wand Glitter	https://cdn.freesound.org/previews/211/211624_71257-hq.ogg
217657	Reitanna	earth rumble.wav	https://cdn.freesound.org/previews/217/217657_950925-hq.ogg
222521	uagadugu	Cracking Earthquake (cracking soil, cracking stone)	https://cdn.freesound.org/previews/222/222521_255863-hq.ogg
242195	ketamineface	Werewolf Stalks Then Pounces	https://cdn.freesound.org/previews/242/242195_4401939-hq.ogg
244230	SyntaxSeed	Gas Torch Burn	https://cdn.freesound.org/previews/244/244230_4465058-hq.ogg
260555	LookIMadeAThing	Basic Fire Whoosh 2	https://cdn.freesound.org/previews/260/260555_3968707-hq.ogg
264532	Logicogonist	crash - china cymbal 1.wav	https://cdn.freesound.org/previews/264/264532_3797507-hq.ogg
274007	tony_bear	prize wheel	https://cdn.freesound.org/previews/274/274007_4993416-hq.ogg
274121	bone666138	Choir of Voices - Single Chord	https://cdn.freesound.org/previews/274/274121_285997-hq.ogg
276577	MickBoere	Dragons Dying Breath	https://cdn.freesound.org/previews/276/276577_3411936-hq.ogg
320345	999999990	Dino Hiss Dragon Roar	https://cdn.freesound.org/previews/320/320345_5286377-hq.ogg
329519	SirBedlam	Ghost Moan 1.wav	https://cdn.freesound.org/previews/329/329519_1931580-hq.ogg
334969	dominictreis	Many Coins Dumped on a Wooden Surface.mp3	https://cdn.freesound.org/previews/334/334969_5058825-hq.ogg
336023	adamgryu	Rocks.wav	https://cdn.freesound.org/previews/336/336023_4054883-hq.ogg
336567	Anthousai	coins 04.wav	https://cdn.freesound.org/previews/336/336567_5923045-hq.ogg
336568	Anthousai	coins 03.wav	https://cdn.freesound.org/previews/336/336568_5923045-hq.ogg
336569	Anthousai	coins 02.wav	https://cdn.freesound.org/previews/336/336569_5923045-hq.ogg
336570	Anthousai	coins 01.wav	https://cdn.freesound.org/previews/336/336570_5923045-hq.ogg
336571	Anthousai	coins 05.wav	https://cdn.freesound.org/previews/336/336571_5923045-hq.ogg
344415	jawbutch	Male Gasp 4.wav	https://cdn.freesound.org/previews/344/344415_4986214-hq.ogg
344416	jawbutch	Male Gasp 3.wav	https://cdn.freesound.org/previews/344/344416_4986214-hq.ogg
351408	newagesoup	GLEAM-GLOW-SFX-CHIME.wav	https://cdn.freesound.org/previews/351/351408_4067257-hq.ogg
361346	jack126guy	slot machine payout.wav	https://cdn.freesound.org/previews/361/361346_5506271-hq.ogg
361704	Dasgoat	Shimmer glass	https://cdn.freesound.org/previews/361/361704_3424781-hq.ogg
363089	TheWoodlandNomad	Coins Being Poured	https://cdn.freesound.org/previews/363/363089_6612464-hq.ogg
366096	bevibeldesign	Dragon Death	https://cdn.freesound.org/previews/366/366096_4557960-hq.ogg
373267	sgossner	F Horn - sustain - F#2 (MOHorn_sus_G1_v3_1.wav)	https://cdn.freesound.org/previews/373/373267_2475994-hq.ogg
373936	sgossner	Timpani - F3 (Timpani5_Hit_v4_rr2_Sum.wav)	https://cdn.freesound.org/previews/373/373936_2475994-hq.ogg
373941	sgossner	Timpani - rolls - F3 (Timpani5_Roll_v3_rr1_Sum.wav)	https://cdn.freesound.org/previews/373/373941_2475994-hq.ogg
374000	sgossner	Tenor Trombone - staccato - E#3 (tenortbn_stac_F2_v4_rr2.wav)	https://cdn.freesound.org/previews/374/374000_2475994-hq.ogg
374032	sgossner	Tenor Trombone - sustain - E#4 (tenortbn_sus_F3_v3_1.wav)	https://cdn.freesound.org/previews/374/374032_2475994-hq.ogg
374248	sgossner	Tuba - staccato - E#3 (Tuba3_stac_F2_v2_rr4_Sum.wav)	https://cdn.freesound.org/previews/374/374248_2475994-hq.ogg
374271	sgossner	Tuba - sustain - E#3 (Tuba3_sus_F2_v3_rr1_Mid.wav)	https://cdn.freesound.org/previews/374/374271_2475994-hq.ogg
385011	Selector	hit of orchestral cymbals and bass drum	https://cdn.freesound.org/previews/385/385011_270868-hq.ogg
385966	minituffy	Large Swede Stab with Whoosh.wav	https://cdn.freesound.org/previews/385/385966_4705955-hq.ogg
386174	ldezem	Chain pulley 750kg - Chain pull	https://cdn.freesound.org/previews/386/386174_1655965-hq.ogg
395824	Norman_Hittle	spilled coins	https://cdn.freesound.org/previews/395/395824_1549917-hq.ogg
395038	AslakHostaker	Flamethrower_Weapon_Short_Medium_Bursts.wav	https://cdn.freesound.org/previews/395/395038_7487276-hq.ogg
401621	Roxis_Boy	Chain Rattling - 2	https://cdn.freesound.org/previews/401/401621_7516983-hq.ogg
402465	LampEight	Door Open Close Heavy Wooden Hard Loud Creak Seal Theatre	https://cdn.freesound.org/previews/402/402465_706234-hq.ogg
405417	Mrthenoronha	Pulling Chain.wav	https://cdn.freesound.org/previews/405/405417_2402876-hq.ogg
408613	miguelab1998	39.1.Roots_Creeping.wav	https://cdn.freesound.org/previews/408/408613_7673623-hq.ogg
411753	Tmd17	Colossal growl.wav	https://cdn.freesound.org/previews/411/411753_6370876-hq.ogg
435780	kinglseyzissou	coin drop into coins	https://cdn.freesound.org/previews/435/435780_4379588-hq.ogg
414671	zouzmusic	short pigeon wing flap	https://cdn.freesound.org/previews/414/414671_6651484-hq.ogg
442816	qubodup	Goblin Scream	https://cdn.freesound.org/previews/442/442816_71257-hq.ogg
442964	qubodup	Dragon Roar	https://cdn.freesound.org/previews/442/442964_71257-hq.ogg
447941	Breviceps	Blast + Flamethrower cooldown	https://cdn.freesound.org/previews/447/447941_9159316-hq.ogg
450381	kyles	wood window shutter very stiff heavy creak on offmic.flac	https://cdn.freesound.org/previews/450/450381_612689-hq.ogg
453769	kyles	blood squirt gob splash sponge.flac	https://cdn.freesound.org/previews/453/453769_612689-hq.ogg
454381	kyles	wood impact axe chop real int echo.flac	https://cdn.freesound.org/previews/454/454381_612689-hq.ogg
457531	Breviceps	Dinosaur falls to the ground	https://cdn.freesound.org/previews/457/457531_9159316-hq.ogg
485773	SpaceJoe	Heavy Money Bag - 2	https://cdn.freesound.org/previews/485/485773_6150892-hq.ogg
485776	SpaceJoe	Heavy Money Bag - 5.wav	https://cdn.freesound.org/previews/485/485776_6150892-hq.ogg
486285	craigsmith	R16-33-Chains Dragging.wav	https://cdn.freesound.org/previews/486/486285_2524442-hq.ogg
465697	Breviceps	Owl Hoot	https://cdn.freesound.org/previews/465/465697_9159316-hq.ogg
485768	SpaceJoe	Coins Shake - 3	https://cdn.freesound.org/previews/485/485768_6150892-hq.ogg
481863	craigsmith	R18-35-Drag Body Across Floor.wav	https://cdn.freesound.org/previews/481/481863_2524442-hq.ogg
500904	Bertsz	Spell explosion	https://cdn.freesound.org/previews/500/500904_6714882-hq.ogg
500905	Bertsz	Spell explosion 2	https://cdn.freesound.org/previews/500/500905_6714882-hq.ogg
500908	Bertsz	Spell shoot	https://cdn.freesound.org/previews/500/500908_6714882-hq.ogg
509880	slamaxu	male_gasp.wav	https://cdn.freesound.org/previews/509/509880_9238038-hq.ogg
512243	NeoSpica	Rock Smash	https://cdn.freesound.org/previews/512/512243_7704891-hq.ogg
514578	NicknameLarry	Scary: Werewolf - Voice Sound Effect	https://cdn.freesound.org/previews/514/514578_10418401-hq.ogg
521956	Kastenfrosch	Stone Crumble 2	https://cdn.freesound.org/previews/521/521956_311243-hq.ogg
522169	magnuswaker	Gut Rip (L to R)	https://cdn.freesound.org/previews/522/522169_11537497-hq.ogg
524584	_bliind	SparksFly7.wav	https://cdn.freesound.org/previews/524/524584_2329414-hq.ogg
524589	_bliind	SparksFly8.wav	https://cdn.freesound.org/previews/524/524589_2329414-hq.ogg
530988	patchytherat	moving stone platform.wav	https://cdn.freesound.org/previews/530/530988_5911297-hq.ogg
532155	soundmast123	mighty dragon roaring	https://cdn.freesound.org/previews/532/532155_9829875-hq.ogg
535952	doudar41	Electro_Hit_04.wav	https://cdn.freesound.org/previews/535/535952_2393492-hq.ogg
535953	doudar41	Electro_Hit_03.wav	https://cdn.freesound.org/previews/535/535953_2393492-hq.ogg
535954	doudar41	Electro_Hit_02.wav	https://cdn.freesound.org/previews/535/535954_2393492-hq.ogg
545238	Mr._Fritz_	Item Sparkle	https://cdn.freesound.org/previews/545/545238_11408647-hq.ogg
545479	Elenalostale	OLD MISER LAUGH	https://cdn.freesound.org/previews/545/545479_10933546-hq.ogg
545748	Logicogonist	thunder-crack 3.wav	https://cdn.freesound.org/previews/545/545748_3797507-hq.ogg
553374	xoiziox	Snake Hiss	https://cdn.freesound.org/previews/553/553374_3940234-hq.ogg
558600	SuddenDice	AS060822_Negation_No.flac	https://cdn.freesound.org/previews/558/558600_11464399-hq.ogg
563315	magnuswaker	Gushing Flesh	https://cdn.freesound.org/previews/563/563315_11537497-hq.ogg
565024	Khrinx	Monster screech	https://cdn.freesound.org/previews/565/565024_1187042-hq.ogg
565699	ralph.whitehead	Coin Bag Pickup Drop.wav	https://cdn.freesound.org/previews/565/565699_1971023-hq.ogg
565700	ralph.whitehead	Coin Bag Jangling Shake.wav	https://cdn.freesound.org/previews/565/565700_1971023-hq.ogg
565928	Fenodyrie	goblin dying in fight.wav	https://cdn.freesound.org/previews/565/565928_6371307-hq.ogg
572216	shatterstars	Giant Wings Flapping.mp3	https://cdn.freesound.org/previews/572/572216_5186268-hq.ogg
577408	choomaque-crispydinner	crdn_cinematic_heavy_drums - 14.wav	https://cdn.freesound.org/previews/577/577408_1939565-hq.ogg
577613	MissloonerVoiceOver255	16 Second Drum Roll with Cymbal Accent.aiff	https://cdn.freesound.org/previews/577/577613_12672827-hq.ogg
582631	ironcross32	Long Crackle 04.wav	https://cdn.freesound.org/previews/582/582631_5965684-hq.ogg
590154	Greg_Surr	Creaking Wood 13.wav	https://cdn.freesound.org/previews/590/590154_8198141-hq.ogg
590155	Greg_Surr	Creaking Wood 6.wav	https://cdn.freesound.org/previews/590/590155_8198141-hq.ogg
590157	Greg_Surr	Creaking Wood 9.wav	https://cdn.freesound.org/previews/590/590157_8198141-hq.ogg
594401	Elandre01	Pulling roots.wav	https://cdn.freesound.org/previews/594/594401_13391684-hq.ogg
591527	Rudmer_Rotteveel	Cloth Rip Even Long	https://cdn.freesound.org/previews/591/591527_4921277-hq.ogg
621103	IBarona	Coins falling - Monedas cayendo.wav	https://cdn.freesound.org/previews/621/621103_13691499-hq.ogg
637910	kyles	tree cut crack and fall in forest1 mono.flac	https://cdn.freesound.org/previews/637/637910_612689-hq.ogg
643741	SnowFightStudios	Ghostly Moan.mp3	https://cdn.freesound.org/previews/643/643741_12064174-hq.ogg
643892	SuddenDice	AS054715_negation.flac	https://cdn.freesound.org/previews/643/643892_11464399-hq.ogg
669293	Jorgemaca	Guillotine Slam.mp3	https://cdn.freesound.org/previews/669/669293_11818414-hq.ogg
669294	Jorgemaca	Guillotine sequence.mp3	https://cdn.freesound.org/previews/669/669294_11818414-hq.ogg
674291	TheEndOfACycle	Reversed Crash Cymbal	https://cdn.freesound.org/previews/674/674291_3130497-hq.ogg
683096	florianreichelt	Woosh	https://cdn.freesound.org/previews/683/683096_6253486-hq.ogg
683101	florianreichelt	quick woosh	https://cdn.freesound.org/previews/683/683101_6253486-hq.ogg
683182	NearTheAtmoshphere	Magic Depleted 1	https://cdn.freesound.org/previews/683/683182_2578040-hq.ogg
683183	NearTheAtmoshphere	Magic Depleted 2	https://cdn.freesound.org/previews/683/683183_2578040-hq.ogg
685680	xkeril	Humming in F# Minor	https://cdn.freesound.org/previews/685/685680_13504080-hq.ogg
715784	DustyWind	Magic Whoosh	https://cdn.freesound.org/previews/715/715784_7943867-hq.ogg
724074	Sadiquecat	Wood under stress	https://cdn.freesound.org/previews/724/724074_5287430-hq.ogg
725210	zombieallen	Evil Screech	https://cdn.freesound.org/previews/725/725210_985232-hq.ogg
733608	C_Sander	chains_whipAndTighten	https://cdn.freesound.org/previews/733/733608_2853872-hq.ogg
734841	QuantumFellow	dyingBeast	https://cdn.freesound.org/previews/734/734841_14713973-hq.ogg
739487	qubodup	Fire Trap	https://cdn.freesound.org/previews/739/739487_71257-hq.ogg
743243	qubodup	Move Stone Rune 1	https://cdn.freesound.org/previews/743/743243_71257-hq.ogg
743244	qubodup	Move Stone Rune 2	https://cdn.freesound.org/previews/743/743244_71257-hq.ogg
743246	qubodup	Move Stone Rune 4	https://cdn.freesound.org/previews/743/743246_71257-hq.ogg
760212	Kinoton	Thunder Clap And Rumble #5	https://cdn.freesound.org/previews/760/760212_2247456-hq.ogg
767310	Hano_van_Dalen	GAMEMisc_Cards Dropping_HvD_OwSFX	https://cdn.freesound.org/previews/767/767310_15758192-hq.ogg
770116	Vrymaa	Magic - Fairy wings 01	https://cdn.freesound.org/previews/770/770116_13973196-hq.ogg
771164	steprock	Treasure Chest Open	https://cdn.freesound.org/previews/771/771164_789424-hq.ogg
784596	superEGsonic	werewolf_howl_01	https://cdn.freesound.org/previews/784/784596_663245-hq.ogg
785380	BaggoNotes	RailGun_Fire1	https://cdn.freesound.org/previews/785/785380_15107322-hq.ogg
787866	modusmogulus	Force Field Knock	https://cdn.freesound.org/previews/787/787866_15956618-hq.ogg
790713	WalliumVA	Low chuckle	https://cdn.freesound.org/previews/790/790713_13530059-hq.ogg
791469	modusmogulus	Real Steel Chain-whip  (Multiple cracks)	https://cdn.freesound.org/previews/791/791469_15956618-hq.ogg
797993	Comradar	tree_creak_3	https://cdn.freesound.org/previews/797/797993_17170252-hq.ogg
801386	Sadiquecat	Fear - ohno ohno ohno	https://cdn.freesound.org/previews/801/801386_5287430-hq.ogg
807998	Logicogonist	crash Zildjian 16 inches bassized very long	https://cdn.freesound.org/previews/807/807998_3797507-hq.ogg
814044	qubodup	Creation Magic Blast	https://cdn.freesound.org/previews/814/814044_71257-hq.ogg
831929	1bob	Flamethrower	https://cdn.freesound.org/previews/831/831929_11611892-hq.ogg
840566	Imp_sounds	foxy sly subtle wily mocker laugh	https://cdn.freesound.org/previews/840/840566_18292866-hq.ogg
840628	loganzsound	Closeup Thunder Strike 01	https://cdn.freesound.org/previews/840/840628_16682330-hq.ogg
840719	SoundEffectsForAll	Simple Riser	https://cdn.freesound.org/previews/840/840719_17848526-hq.ogg
844329	NahuelMartinez	Stone Slab Door Grinding - Heavy Rock Scrape (Mono)	https://cdn.freesound.org/previews/844/844329_17689204-hq.ogg
870838	CHallSmith	Large Wooden Ratchet	https://cdn.freesound.org/previews/870/870838_18412227-hq.ogg
873019	SignatureSoundsOrg	Door_Close_2	https://cdn.freesound.org/previews/873/873019_19205925-hq.ogg
873741	The_Elementus	Low_Mid_End_Void_Energy_Blast_Punch_07	https://cdn.freesound.org/previews/873/873741_13191712-hq.ogg
873742	The_Elementus	Low_Mid_End_Void_Energy_Blast_Punch_06	https://cdn.freesound.org/previews/873/873742_13191712-hq.ogg
873743	The_Elementus	Low_Mid_End_Void_Energy_Blast_Punch_05	https://cdn.freesound.org/previews/873/873743_13191712-hq.ogg
873744	The_Elementus	Low_Mid_End_Void_Energy_Blast_Punch_04	https://cdn.freesound.org/previews/873/873744_13191712-hq.ogg
873746	The_Elementus	Low_Mid_End_Void_Energy_Blast_Punch_02	https://cdn.freesound.org/previews/873/873746_13191712-hq.ogg
873747	The_Elementus	Low_Mid_End_Void_Energy_Blast_Punch_01	https://cdn.freesound.org/previews/873/873747_13191712-hq.ogg
876167	Assetsmith	Soft Magic Spell Cast Whoosh (Fantasy RPG)	https://cdn.freesound.org/previews/876/876167_19429311-hq.ogg
877909	boynet	Coins Shower - Rapid Coin Collection - 03	https://cdn.freesound.org/previews/877/877909_15111623-hq.ogg
877910	boynet	Coins Shower - Rapid Coin Collection - 04	https://cdn.freesound.org/previews/877/877910_15111623-hq.ogg
877978	Qvantor	Whoosh Fast Pass-By	https://cdn.freesound.org/previews/877/877978_19512113-hq.ogg
877981	Qvantor	Whoosh Magic Sparkle	https://cdn.freesound.org/previews/877/877981_19512113-hq.ogg
877983	Qvantor	Whoosh Swirl Spinning	https://cdn.freesound.org/previews/877/877983_19512113-hq.ogg
878619	Qvantor	Purchase Ka-Ching	https://cdn.freesound.org/previews/878/878619_19512113-hq.ogg
879797	Qvantor	Shine Chime	https://cdn.freesound.org/previews/879/879797_19512113-hq.ogg
879801	Qvantor	Celesta Chime Descending	https://cdn.freesound.org/previews/879/879801_19512113-hq.ogg
880767	Qvantor	Fairy Dust Sparkles	https://cdn.freesound.org/previews/880/880767_19512113-hq.ogg
880768	Qvantor	Twinkle Star Sparkle	https://cdn.freesound.org/previews/880/880768_19512113-hq.ogg
880769	Qvantor	Magic Shimmer Swell	https://cdn.freesound.org/previews/880/880769_19512113-hq.ogg
880771	Qvantor	Sparkle Burst	https://cdn.freesound.org/previews/880/880771_19512113-hq.ogg
880778	Qvantor	Magic Vanish Disappear	https://cdn.freesound.org/previews/880/880778_19512113-hq.ogg
881263	Qvantor	Weapon Charge Up	https://cdn.freesound.org/previews/881/881263_19512113-hq.ogg
'''
for _l in FS_LIST.strip().splitlines():
    _i, _u, _t, _p = _l.split('\t')
    FS[_i] = (_u, _t, _p)

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'}

def http(url, data=None):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r: return r.read()

def fetch():
    os.makedirs(os.path.join(RAW, 'fs'), exist_ok=True)
    for i, (u, t, p) in FS.items():
        f = os.path.join(RAW, 'fs', i + '.ogg')
        if os.path.exists(f): continue
        print('freesound', i, t); open(f, 'wb').write(http(p))
    def unzip(blob, d):
        z = zipfile.ZipFile(io.BytesIO(blob))
        for n in z.namelist():
            if '__MACOSX' in n or n.endswith('/') or not re.search(r'\.(ogg|wav|txt)$', n, re.I): continue
            out = os.path.join(d, *n.split('/'))
            os.makedirs(os.path.dirname(out), exist_ok=True)
            open(out, 'wb').write(z.read(n))
    for d, slug in KENNEY.items():
        dd = os.path.join(RAW, d)
        if os.path.isdir(dd): continue
        print('kenney', slug)
        link = json.loads(http('https://kenney.nl/download-link/' + ('assets/' + slug).encode().hex()))['url']
        unzip(http(link), dd)
    for d, (page, zf) in OGA.items():
        dd = os.path.join(RAW, d)
        if os.path.isdir(dd): continue
        print('opengameart', page)
        unzip(http('https://opengameart.org/sites/default/files/' + zf), dd)

# ====================================================================
# 訊號處理（單聲道 float32、48 kHz）
# ====================================================================
_cache, USED = {}, set()

def path(ref):
    k, n = ref.split(':', 1)
    p = os.path.join(RAW, PFX[k].format(n))
    if '*' in p:
        g = sorted(glob.glob(p))
        if not g: raise FileNotFoundError(ref)
        p = g[0]
    return p

def load(ref):
    if ref not in _cache:
        p = path(ref)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
        _cache[ref] = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    USED.add(ref)
    return _cache[ref]

def peak(x): return float(np.abs(x).max()) if len(x) else 0.0
def nrm(x, p=0.9):
    m = peak(x)
    return x * (p / m) if m > 0 else x

def S(ref, a=0.0, b=None):
    """取段落（秒），峰值對齊到 0.9 —— 疊層時各層的 dB 才有意義"""
    x = load(ref)
    return nrm(x[int(a * SR): int(b * SR) if b is not None else None].copy())

def envdb(x, win=0.005):
    n = max(1, int(win * SR)); m = len(x) // n
    if m < 1: return np.array([0.0]), n
    e = np.sqrt((x[:m * n].reshape(m, n) ** 2).mean(axis=1)) + 1e-12
    return 20 * np.log10(e / e.max()), n

def trim(x, db=-48, head=-30, pre=0.003, post=0.03):
    """頭：切到第一個高於峰值 head dB 的地方（底噪不算起音）；尾：低於 db 的切掉"""
    e, n = envdb(x)
    on = np.where(e > db)[0]; h = np.where(e > head)[0]
    if not len(on): return x
    a = max(0, h[0] * n - int(pre * SR)); b = min(len(x), (on[-1] + 1) * n + int(post * SR))
    return fade(x[a:b], 0.001, min(0.03, (b - a) / SR * 0.2))

def E(ref, i, thr=-24, gap=0.06, pre=0.005, post=0.12):
    """第 i 個「有聲段落」（包絡高於峰值 thr dB，間隔小於 gap 秒的算同一段）"""
    x = load(ref)
    e, n = envdb(x, 0.01)
    on = e > thr; segs = []; j = 0; g = int(gap / 0.01)
    while j < len(on):
        if on[j]:
            k = j
            while k < len(on) and (on[k] or on[k:k + g].any()): k += 1
            segs.append((j, k)); j = k
        else: j += 1
    a, b = segs[i]
    return fade(nrm(x[max(0, a * n - int(pre * SR)): min(len(x), b * n + int(post * SR))].copy()), 0.002, post * 0.8)

def fade(x, i=0.002, o=0.03):
    x = x.copy(); ni = min(len(x), int(i * SR)); no = min(len(x), int(o * SR))
    if ni > 1: x[:ni] *= np.linspace(0, 1, ni)
    if no > 1: x[-no:] *= np.cos(np.linspace(0, np.pi / 2, no)) ** 2
    return x

def fit(x, dur, o=None):
    """裁到 dur 秒，尾巴淡出"""
    x = x[:int(dur * SR)]
    return fade(x, 0.002, o if o is not None else min(0.15, len(x) / SR * 0.3))

def g(x, db): return x * 10 ** (db / 20)
def spd(x, r):
    """變速（音高與長度一起變，r > 1 = 變高變短）"""
    f = Fraction(r).limit_denominator(64)
    return signal.resample_poly(x, f.denominator, f.numerator)
def _sos(kind, f, order=2): return signal.butter(order, f, btype=kind, fs=SR, output='sos')
def hp(x, f, o=2): return signal.sosfilt(_sos('highpass', f, o), x)
def lp(x, f, o=2): return signal.sosfilt(_sos('lowpass', f, o), x)
def bp(x, f1, f2, o=2): return signal.sosfilt(_sos('bandpass', [f1, f2], o), x)
def rev(x): return x[::-1].copy()
def sat(x, k=2.0): return np.tanh(k * x) / np.tanh(k)

def verb(x, t60=1.2, mix=0.25, lo=180, hi=6500, seed=7):
    """合成殘響：指數衰減的噪音當脈衝響應（高頻衰減得比較快）"""
    n = int(t60 * 1.3 * SR); t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    ir = rng.standard_normal(n) * np.exp(-6.91 * t / t60)
    ir = lp(hp(ir, lo), hi)
    ir[:int(0.012 * SR)] = 0                              # 預延遲
    ir /= np.sqrt((ir ** 2).sum()) + 1e-12
    wet = signal.fftconvolve(x, ir)
    out = np.zeros(len(wet)); out[:len(x)] += x
    return fade(out + mix * wet, 0, min(0.3, t60 * 0.3))

def mix(*layers):
    """疊層：每一層是陣列，或 (陣列, 延遲秒數, dB)"""
    L = [(l, 0.0, 0.0) if isinstance(l, np.ndarray) else (l[0], l[1] if len(l) > 1 else 0.0, l[2] if len(l) > 2 else 0.0) for l in layers]
    n = max(int(o * SR) + len(a) for a, o, d in L)
    out = np.zeros(n)
    for a, o, d in L:
        i = int(o * SR); out[i:i + len(a)] += g(a, d)
    return out

def tail(x, dur):
    """只留最後 dur 秒（反轉的聲音：留衝到頂的那一段）"""
    return fade(x[-int(dur * SR):], min(0.2, dur * 0.3), 0.003)

def tile(x, n, xf=0.05):
    """把一段接成 n 倍長（接縫等功率交叉淡化）"""
    k = int(xf * SR); th = np.linspace(0, np.pi / 2, k); out = x.copy()
    for _ in range(n - 1): out = np.concatenate([out[:-k], out[-k:] * np.cos(th) + x[:k] * np.sin(th), x[k:]])
    return out

def loopify(x, xf=0.3):
    """頭尾交叉淡化（等功率）→ 無縫循環；長度 = len(x) - xf"""
    n = int(xf * SR)
    y = x[:len(x) - n].copy()
    th = np.linspace(0, np.pi / 2, n)
    y[:n] = x[:n] * np.sin(th) + x[len(x) - n:] * np.cos(th)
    return y

# ---- 合成 ----
def noise(dur, color='pink', seed=1):
    rng = np.random.default_rng(seed); n = int(dur * SR)
    w = rng.standard_normal(n)
    if color == 'white': return w / 3
    W = np.fft.rfft(w); f = np.fft.rfftfreq(n, 1 / SR); f[0] = f[1]
    W /= np.sqrt(f) if color == 'pink' else f
    y = np.fft.irfft(W, n)
    return y / (np.abs(y).max() + 1e-12) * 0.9

def thump(f0=70, f1=32, dur=0.5, k=None, seed=0):
    """低頻衝擊：頻率往下掉的正弦 + 一點點雜訊的起音"""
    n = int(dur * SR); t = np.arange(n) / SR
    k = k or 5.5 / dur
    f = f1 + (f0 - f1) * np.exp(-t * 9 / dur)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = (np.sin(ph) + 0.18 * np.sin(2 * ph)) * np.exp(-t * k)
    y[:int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))
    cl = lp(noise(0.03, 'white', seed), 900) * np.exp(-np.arange(int(0.03 * SR)) / SR * 120)
    y[:len(cl)] += 0.5 * cl
    return nrm(fade(y, 0, min(0.1, dur * 0.3)))

def sweep_filter(x, f0, f1, kind='lowpass', block=0.01, q=None):
    """逐塊改變截止頻率的濾波（噪音用，接縫聽不出來）"""
    n = int(block * SR); out = np.zeros_like(x); zi = None; nb = int(np.ceil(len(x) / n))
    for b in range(nb):
        u = b / max(1, nb - 1)
        fc = f0 * (f1 / f0) ** u if f0 > 0 and f1 > 0 else f0 + (f1 - f0) * u
        if kind == 'bandpass':
            bw = q or 0.5
            sos = signal.butter(2, [fc * (1 - bw / 2), fc * (1 + bw / 2)], btype='bandpass', fs=SR, output='sos')
        else:
            sos = signal.butter(2, min(fc, SR * 0.45), btype=kind, fs=SR, output='sos')
        if zi is None: zi = signal.sosfilt_zi(sos) * 0
        seg = x[b * n:(b + 1) * n]
        y, zi = signal.sosfilt(sos, seg, zi=zi)
        out[b * n:b * n + len(seg)] = y
    return out

def riser(dur=1.8, f0=250, f1=7000, seed=3):
    """噪音上升音：低通往上開、越來越大聲，加一條慢慢升高的音"""
    x = sweep_filter(noise(dur, 'pink', seed), f0, f1)
    t = np.arange(len(x)) / SR
    tone = np.sin(2 * np.pi * np.cumsum(180 * (4 ** (t / dur))) / SR) * 0.25
    y = (nrm(x) + tone) * (t / dur) ** 2.2
    return nrm(fade(y, 0.01, 0.02))

def wind(dur=3.2, seed=5):
    """夜風：帶通的中心頻率慢慢飄，音量一陣一陣"""
    n = int(dur * SR); t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    base = noise(dur, 'pink', seed)
    lfo = 0.5 + 0.5 * np.sin(2 * np.pi * (0.35 * t + rng.random()))
    nb = int(np.ceil(n / 480)); out = np.zeros(n); zi = None
    for b in range(nb):
        fc = 350 + 650 * lfo[min(n - 1, b * 480)]
        sos = signal.butter(2, [fc * 0.6, fc * 1.5], btype='bandpass', fs=SR, output='sos')
        if zi is None: zi = signal.sosfilt_zi(sos) * 0
        seg = base[b * 480:(b + 1) * 480]; y, zi = signal.sosfilt(sos, seg, zi=zi); out[b * 480:b * 480 + len(seg)] = y
    whistle = bp(noise(dur, 'white', seed + 1), 1100, 1500, 2) * (0.3 + 0.7 * lfo) * 0.35
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.2
    return nrm((nrm(out) * (0.55 + 0.45 * lfo) + nrm(whistle) * 0.25) * env)

def heartbeat(bpm=76):
    """心跳（一拍，循環用）：咚—咚"""
    per = 60.0 / bpm
    x = np.zeros(int(per * SR))
    for off, f0, d, db in ((0.0, 62, 0.17, 0), (0.24, 72, 0.13, -3)):
        h = g(lp(sat(thump(f0, 38, d, k=34, seed=int(off * 10)), 2.5), 700, 4), db)   # 一點飽和：小喇叭聽得到泛音
        i = int(off * SR); x[i:i + len(h)] += h[:len(x) - i]
    return x

# ====================================================================
# 配方：名稱 → 回傳一個或多個變體（遊戲裡的事件名稱見 js/sfx.js 的混音表；a = 素材名稱）
# ====================================================================
R, LOOPS = {}, set()
def rec(name, loop=False):
    def deco(f):
        R[name] = f
        if loop: LOOPS.add(name)
        return f
    return deco

# ---------- 介面：舊時代 RPG 的書本、紙張、皮革 —— 小小的、淡淡的；不要音階、不要叮、不要高頻（全部低通） ----------
@rec('ui.click')   # 一般按鈕：紙牌輕輕放下的「嗒」
def _(): return [lp(fit(trim(S('kc:card-slide-1'), head=-12), 0.12, 0.05), 5000), lp(fit(trim(S('kc:card-slide-2'), head=-12), 0.12, 0.05), 5000)]   # 從撞擊那一下開始，按下去不會慢半拍
@rec('ui.tick')   # 數字加減：更輕的紙片聲
def _(): return [lp(fit(trim(S('kc:card-place-1'), head=-12), 0.1, 0.04), 4500), lp(fit(trim(S('kc:card-slide-2'), head=-12), 0.08, 0.04), 4500)]
@rec('ui.bet')   # 押注加減：翻一頁
def _(): return [lp(fit(trim(S('kr:bookFlip3')), 0.2, 0.06), 5500), lp(fit(trim(S('kr:bookFlip2')), 0.3, 0.1), 5500)]
@rec('ui.deny')   # 押注到底：書本悶悶地頓一下
def _(): return lp(fit(trim(S('kr:bookPlace2')), 0.2, 0.08), 1800)
@rec('ui.on')   # 開關打開（LOCK、聲音）：書本輕放＋皮革
def _(): return mix(lp(fit(trim(S('kr:bookPlace1'), head=-12), 0.2, 0.07), 3500), (lp(trim(S('kr:handleSmallLeather')), 4000), 0, -6))
@rec('ui.off')   # 開關關掉：更輕、更悶
def _(): return lp(fit(trim(S('kr:bookPlace3')), 0.18, 0.07), 2500)
@rec('ui.open')   # 打開面板：翻開書本
def _(): return mix(lp(trim(S('kr:bookOpen')), 5000), (lp(fit(trim(S('kr:bookFlip3')), 0.2, 0.06), 5000), 0.04, -5))
@rec('ui.close')   # 關上面板：闔上書本
def _(): return lp(trim(S('kr:bookClose')), 4000)
@rec('ui.page')   # 說明翻頁
def _(): return [lp(trim(S('kr:bookFlip1', 0.25, 0.75)), 6000), lp(trim(S('kr:bookFlip2')), 6000), lp(trim(S('kr:bookFlip3')), 6000)]
@rec('ui.confirm')   # 開始自動施法：闔上書、扣上皮扣
def _(): return mix(lp(trim(S('kr:bookClose')), 4000), (lp(trim(S('kr:handleSmallLeather2')), 5000), 0.08, -4))
@rec('ui.lock')   # 點怪物鎖定（不是按鈕）
def _(): return [hp(trim(S('kr:metalLatch')), 400), hp(fit(trim(S('kr:metalClick')), 0.12, 0.04), 400)]
@rec('ui.weapon')   # 切換擴散彈：翻到另一頁咒語
def _(): return mix(lp(fit(trim(S('kr:bookFlip2')), 0.3, 0.1), 5500), (lp(fit(trim(S('kr:bookPlace1')), 0.2, 0.07), 3000), 0.02, -8))
@rec('ui.notice')   # 提示訊息：攤開一張紙
def _(): return lp(fit(trim(S('s100:paper_02')), 0.4, 0.15), 4500)
@rec('ui.gift')   # 學院贈送金幣：一袋金幣放下（悶悶的，不要叮）
def _(): return mix(lp(trim(S('kr:handleCoins')), 3500), (lp(trim(S('kr:dropLeather')), 3000), 0, -2))
@rec('count')   # 石化倒數的滴答（表演用，不是按鈕）
def _(): return [trim(S('ki:tick_001')), trim(S('ki:tick_002'))]
# ---------- 施法、命中：每秒好幾發，要短、要有變化、不刺耳 ----------
@rec('cast')
def _():
    return [hp(fit(S('fs:715784', 0.07, 0.5), 0.42, 0.14), 180), hp(lp(fit(trim(S('r80:spell_02')), 0.38, 0.12), 9000), 180),
            hp(fit(S('fs:876167', 0.03, 0.55), 0.5, 0.16), 180), hp(lp(fit(trim(S('r80:spell_01')), 0.4, 0.12), 9000), 180)]
@rec('cast.heavy')
def _(): return mix(lp(fit(S('fs:500908', 0, 0.7), 0.7), 3500), (thump(85, 40, 0.4), 0, -4))
# 擴散彈：整組都是「沒有音高」的聲音 —— 低頻厚實的能量爆破＋雷擊的爆裂聲＋電流的劈啪聲，4 kHz 以上幾乎不留。
# （原本用鈴聲、合成器滑音那一類素材，連發時一直響著高頻的音階，很吵。）
def fwd(x, f=350, db=8):
    """把 f 以上往前推 db：低頻很重的素材，中頻的瞬態才出得來，小喇叭也聽得到東西"""
    return mix(x, (hp(x, f), 0, db))
@rec('spread.charge')   # 集氣：能量爆破的尾段反過來（往內吸、越來越大聲），在出手的瞬間收掉。長度配合 CFG.spread.charge（0.26 秒）
def _():
    out = []
    for n, a in (('873747', 0.26), ('873743', 0.26), ('873744', 0.28)):
        x = trim(S('fs:' + n))[int(a * SR):]              # 只用後段：開頭那一筆往下掃的瞬態，反過來會變成往上滑的音
        swell = tail(rev(sat(nrm(lp(fwd(x, 350, 10), 5000)), 1.6)), 0.27)
        y = hp(mix(swell, (tail(lp(hp(S('fs:75329', 0.9, 1.3), 300), 5000), 0.27), 0, -4)), 110)
        out.append(y * np.linspace(0.15, 1, len(y)) ** 1.5)
    return out
@rec('spread.cast')     # 出手：能量爆破（6 個變體輪流，每 0.4 秒一發也不會像同一個聲音在重播）＋一層很短的氣爆
def _():
    out = []
    for n in ('873747', '873746', '873743', '873742', '873744', '873741'):
        body = sat(nrm(lp(fwd(trim(S('fs:' + n))), 6000)), 2.2)
        air = lp(hp(fit(S('fs:785380', 0, 0.34), 0.34, 0.22), 700), 5500)
        out.append(fit(mix(body, (air, 0, -9)), 0.6, 0.22))
    return out
@rec('hit')
def _():
    return [mix(lp(trim(S('kim:impactSoft_medium_00%d' % a)), 5000), (hp(fit(trim(S('r80:item_gem_0%d' % b)), 0.16, 0.06), 2500), 0, -5)) for a, b in ((0, 2), (1, 3), (2, 1), (3, 4))]
@rec('spread.hit')      # 命中：雷擊的爆裂聲＋電流的劈啪聲＋低頻衝擊
def _():
    out = []
    for crack, a, el in (('105302', 0.0, '535952'), ('105307', 0.04, '535953'), ('105303', 0.3, '535954')):
        body = fwd(fit(S('fs:' + crack, a, a + 0.36), 0.36, 0.14), 400, 4)
        zz = fit(lp(hp(S('fs:' + el, 0.47, 1.05), 350), 5500), 0.5, 0.36)
        out.append(mix(body, (fit(S('fs:545748', 0, 0.33), 0.3, 0.12), 0, -9), (zz, 0, -3), (thump(75, 36, 0.35), 0, -9)))
    return out
@rec('zap')             # 電弧竄到旁邊的怪物：短的爆裂聲（低頻切掉，一次好幾下才不會糊成一團）＋一點劈啪聲
def _():
    out = []
    for crack, a, d, cr, ca in (('105302', 0.04, 0.24, '582631', 0.12), ('105307', 0.05, 0.26, '143565', 0.0),
                                ('105303', 0.38, 0.19, '582631', 0.30), ('105307', 0.19, 0.28, '143565', 0.26)):
        body = fwd(hp(fit(S('fs:' + crack, a, a + d), d, d * 0.55), 240), 500, 3)
        zz = lp(hp(fit(S('fs:' + cr, ca, ca + d * 0.8), d * 0.8, d * 0.5), 500), 5200)
        out.append(mix(body, (zz, 0, -6)))
    return out
@rec('bounce')
def _(): return [fit(S('fs:787866', 0, 0.6), 0.6), mix(hp(fit(S('ks:forceField_001', 0, 0.45), 0.45), 200), (trim(S('r80:item_gem_04')), 0, -10))]
@rec('fizzle')
def _(): return [lp(fit(S('fs:683182', 0, 0.5), 0.5), 6000), lp(fit(S('fs:683183', 0, 0.45), 0.45), 6000)]
@rec('ground')
def _():
    return [mix(trim(S('kim:impactSoft_heavy_001')), (trim(S('kim:footstep_grass_000')), 0, -4)),
            mix(trim(S('kim:impactSoft_heavy_003')), (trim(S('kim:footstep_snow_002')), 0, -6))]

# ---------- 擊殺：魔法爆散，依體型分四級 ----------
@rec('kill.0')
def _():
    return [mix(fit(S('fs:545238', 0, 0.33), 0.33), (trim(S('kim:impactSoft_medium_004')), 0, -6)),
            mix(fit(S('fs:880771', 0, 0.6), 0.6), (trim(S('kim:impactPunch_medium_000')), 0, -8))]
@rec('kill.1')
def _():
    return [mix(fit(S('fs:880778', 0, 1.0), 1.0), (trim(S('kim:impactPunch_medium_002')), 0, -3), (thump(110, 50, 0.3), 0, -10)),
            mix(fit(S('fs:880771', 0, 1.0), 1.0), (trim(S('kim:impactPunch_medium_001')), 0, -3), (thump(100, 48, 0.3), 0, -10))]
@rec('kill.2')
def _(): return mix(fit(S('fs:500904', 0.08, 1.6), 1.5), (trim(S('kim:impactPunch_heavy_001')), 0, -4), (thump(70, 32, 0.7), 0, -5), (fit(S('fs:880771', 0, 0.8), 0.8), 0.02, -8))
@rec('kill.3')
def _(): return mix(fit(S('fs:814044', 0, 2.6), 2.6), (fit(S('fs:500905', 0, 2.0), 2.0), 0, -5), (thump(55, 26, 1.2), 0, -3), (fit(S('fs:880769', 0.08, 2.4), 2.3), 0.1, -9))

# ---------- 怪物的死亡 ----------
@rec('die.book')
def _(): return [mix(fit(trim(S('kr:bookFlip1')), 0.5), (trim(S('kr:bookClose')), 0.12, -2)), mix(trim(S('r80:book_03')), (trim(S('kr:bookPlace2')), 0.18, -4))]
@rec('die.fairy')
def _(): return [mix(fit(S('fs:880768', 0, 0.84), 0.84), (lp(fit(S('fs:770116', 0.1, 0.6), 0.5), 7000), 0, -8)), mix(fit(S('fs:880767', 0, 0.9), 0.9), (lp(fit(S('fs:770116', 5.5, 6.0), 0.5), 7000), 0, -8))]
@rec('die.owl')
def _(): return mix(fit(spd(S('fs:725210', 0.02, 0.75), 1.4), 0.5), (fit(S('fs:414671', 0, 0.8), 0.8), 0.03, -5))
@rec('die.brownie')
def _(): return [fit(S('fs:565928', 0.12, 0.68), 0.56), fit(S('fs:565928', 4.05, 4.9), 0.85), fit(S('fs:565928', 5.65, 6.45), 0.8)]
@rec('die.gargoyle')
def _(): return mix(trim(S('bf:bfh1_rock_breaking_02')), (fit(spd(trim(S('rpg:NPC/gutteral beast/mnstr5')), 0.8), 0.9), 0, -3), (fit(S('fs:512243', 2.62, 3.4), 0.78), 0.1, -6))
@rec('die.wraith')
def _(): return [verb(mix(trim(S('rpg:NPC/shade/shade12')), (rev(fit(S('fs:683096', 0.17, 1.0), 0.83)), 0, -10)), 1.6, 0.3), verb(trim(S('rpg:NPC/shade/shade9')), 1.6, 0.3)]
@rec('die.chest')
def _(): return mix(trim(S('kr:doorClose_4')), (fit(S('r80:item_coins_04', 0.05, 1.4), 1.3), 0.05, -3), (trim(S('rpg:NPC/beetle/bite-small')), 0, -8))
@rec('die.cockatrice')
def _(): return mix(fit(spd(S('fs:725210', 0, 1.8), 0.92), 1.9), (fit(S('fs:553374', 0.3, 1.2), 0.9), 0.05, -9))
@rec('die.treant')
def _(): return mix(fit(S('fs:637910', 2.2, 5.6), 3.4), (fit(spd(S('fs:590155', 0.05, 1.33), 0.55), 2.2), 0, -2))
@rec('die.werewolf')
def _(): return [fit(S('fs:514578', 0.55, 2.6), 2.05), fit(S('fs:514578', 3.4, 4.6), 1.2)]
@rec('die.giant')
def _(): return mix(fit(spd(trim(S('rpg:NPC/giant/giant2')), 0.78), 1.1), (fit(spd(S('fs:734841', 0.03, 3.1), 0.85), 3.0), 0.25, -2))
@rec('die.dragon')
def _(): return mix(fit(S('fs:366096', 0.08, 4.6), 4.5), (fit(S('fs:276577', 1.3, 5.0), 3.7), 0.2, -6))
@rec('die.hydra')
def _(): return mix(fit(spd(S('fs:411753', 0.12, 3.0), 0.9), 3.0), (fit(S('fs:366096', 0.08, 3.0), 2.9), 0.05, -5), (fit(S('fs:553374', 0.3, 2.0), 1.7), 0.5, -10))
@rec('fall.light')
def _(): return [mix(trim(S('kim:impactSoft_heavy_000')), (trim(S('kim:footstep_grass_003')), 0.01, -6)), mix(trim(S('kim:impactSoft_heavy_002')), (trim(S('kr:dropLeather')), 0, -4))]
@rec('fall.heavy')
def _():
    return [mix(lp(trim(S('kim:impactPunch_heavy_003')), 2500), (thump(65, 30, 0.5), 0, -2), (trim(S('bf:bfh1_falling_04')), 0.02, -8)),
            mix(trim(S('kim:impactSoft_heavy_004')), (thump(60, 28, 0.55), 0, -2), (trim(S('bf:bfh1_rock_falling_01')), 0.03, -10))]
@rec('fall.huge')
def _(): return [mix(fit(S('fs:457531', 0, 1.6), 1.6), (thump(48, 22, 1.0), 0, -1)), mix(fit(S('fs:457531', 2.9, 4.6), 1.7), (thump(45, 22, 1.0), 0, -1))]
@rec('stone.crash')
def _():
    return [fit(S('fs:512243', 0.33, 1.6), 1.2), fit(S('fs:512243', 2.62, 3.9), 1.2), fit(S('fs:512243', 6.45, 8.2), 1.6),
            mix(trim(S('bf:bfh1_rock_breaking_01')), (trim(S('bf:bfh1_rock_falling_03')), 0.05, -4))]

# ---------- 怪物平常的動作 ----------
@rec('act.brownie')   # 家精躲在提燈後面的竊笑「嘿、嘿、嘿」：成年人壓低嗓子的壞笑，放快一成多變成小個子；音高約 170 Hz，胸腔的厚度推起來、3.5 kHz 以上收掉，不要尖叫聲
def _():
    def elf(x, r):
        x = nrm(spd(x, r)); x = mix(x, (lp(hp(x, 110), 700), 0, 3))
        return verb(lp(hp(x, 100), 3600), 0.5, 0.08, lo=150, hi=3500)
    return [elf(fit(S('fs:840566', 0.2, 1.42), 1.22, 0.1), 1.12), elf(fit(S('fs:840566', 1.08, 2.72), 1.64, 0.15), 1.16), elf(fit(S('fs:790713', 5.97, 7.4), 1.42, 0.1), 1.22)]
@rec('act.wraith')
def _(): return [verb(trim(S('rpg:NPC/shade/shade6')), 1.4, 0.3), verb(trim(S('rpg:NPC/shade/shade11')), 1.4, 0.3)]
@rec('act.chest.open')
def _(): return fit(S('fs:771164', 0, 1.25), 1.25)
@rec('act.chest.chomp')
def _():
    return [mix(trim(S('kr:doorClose_4')), (trim(S('rpg:NPC/beetle/bite-small2')), 0, -3), (trim(S('r80:item_coins_01')), 0.03, -10)),
            mix(trim(S('kr:doorClose_2')), (trim(S('rpg:NPC/beetle/bite-small')), 0, -3))]
@rec('act.cockatrice')
def _(): return mix(fit(S('fs:565024', 2.42, 4.45), 2.03), (fit(S('fs:553374', 0.4, 1.3), 0.9), 0.9, -11))
@rec('act.treant')
def _(): return [verb(lp(fit(spd(S('fs:590154', 0, 1.2), 0.5), 2.3), 2500), 1.2, 0.15), verb(lp(fit(spd(S('fs:590157', 0, 1.85), 0.55), 3.2), 2500), 1.2, 0.15)]
@rec('act.gargoyle')
def _(): return mix(fit(S('fs:743244', 0.05, 0.58), 0.53), (fit(spd(trim(S('rpg:NPC/gutteral beast/mnstr9')), 0.82), 0.9), 0.05, -3))
@rec('act.owl')
def _(): return fit(S('fs:465697', 0, 1.6), 1.6)
@rec('step.heavy')
def _():
    return [mix(thump(60 + 6 * k, 26, 0.45, k=12, seed=k), (lp(trim(S('kim:impactPunch_heavy_00%d' % k)), 700), 0, -2), (trim(S('bf:bfh1_rock_falling_0%d' % (k + 2))), 0.01, -14)) for k in (0, 2, 4)]
@rec('flap.heavy')
def _(): return [fit(E('fs:572216', i, thr=-20), 0.6) for i in (0, 1, 2)]

# ---------- 贏分、金幣 ----------
@rec('coins.s')
def _(): return [fit(S('fs:336568', 0.07, 0.45), 0.38), fit(S('fs:336571', 0.02, 0.45), 0.43), trim(S('r80:item_coins_01'))]
@rec('coins.m')
def _(): return [fit(S('fs:336567', 0.04, 1.0), 0.95), fit(S('fs:336569', 0.07, 0.65), 0.58), fit(S('fs:877910', 0.03, 1.15), 1.12)]
@rec('coins.l')
def _(): return [fit(S('fs:877909', 0, 1.75), 1.75), fit(S('fs:363089', 4.1, 5.7), 1.6), mix(fit(S('fs:336570', 0.15, 1.25), 1.1), (trim(S('rpg:inventory/coin2')), 0.1, -4))]
@rec('win.s')
def _(): return mix(fit(S('fs:879797', 0, 1.1), 1.1), (trim(S('rpg:inventory/coin3')), 0, -6))
@rec('win.m')
def _(): return mix(fit(S('fs:880771', 0, 1.2), 1.2), (fit(S('fs:336567', 0.04, 1.0), 0.95), 0.05, -5), (trim(S('s100:bell_01')), 0, -8))
# 表演結算、大獎橫幅（BIG WIN…）、轉盤開場：整組是「管弦樂的重擊」—— 真的大鼓、定音鼓、低音銅管（VSCO 2 CE 的錄音）加上低通過的金幣。
# 沒有音階、沒有叮、沒有鑼和鐘，4 kHz 以上幾乎不留。（原本靠一段合成器的高音琶音小曲撐場，聽起來很幼稚，已拿掉。）
# 有音高的都定在 D（背景音樂是 D 小調）；銅管只吹空心五度的長音，不成旋律。
def damp(x, db):
    """每秒多衰減 db 分貝（餘音拖太久的素材收快一點）"""
    return x * 10 ** (-db * np.arange(len(x)) / SR / 20)
def swl(x, a, p, b):
    """音量從 a 倍漸強到第 p 秒的 1 倍，再收到結尾的 b 倍（往上衝的氣勢）"""
    return x * np.interp(np.arange(len(x)) / SR, [0, p, len(x) / SR], [a, 1, b])
def _timp(st=0, dur=2.2, o=1.0):
    """定音鼓一擊（原音 F3）：st = 移幾個半音，dur 秒後收掉"""
    return fit(spd(S('fs:373936', 0, 6.0), 2 ** (st / 12)), dur, o)
def _bdrum(dur, o, top=2500):
    """管弦大鼓的重擊（素材裡同時敲的對鈸用低通悶掉，只留一點空氣感；低頻的餘震收快一點）"""
    return lp(fit(damp(S('fs:385011', 0, 3.3), 9), dur, o), top)
def _brass(dur, o=None):
    """低音銅管的空心五度（低音號 D3＋法國號 A3＋長號 D4）：真的長音，低通悶一點"""
    x = mix(spd(S('fs:374271', 0, 3.2), 37 / 44), (spd(S('fs:373267', 0, 4.6), 55 / 49), 0, -4), (spd(S('fs:374032', 0, 5.0), 37 / 44), 0, -6))
    return lp(fit(x, dur, o if o is not None else dur * 0.45), 4000)
def _coins(dur=1.5):
    """一大把金幣嘩啦落下（低通：不要亮片感）"""
    return lp(fade(fit(S('r80:item_coins_04', 0.22, 1.58), dur, dur * 0.6), 0.08), 6000)
@rec('win.l')   # 表演結算（還不到大獎）：一記電影大鼓＋定音鼓＋低音銅管短短頓一下，金幣嘩啦落下
def _():
    return mix(lp(fit(S('fs:577408'), 0.9, 0.4), 5000), (_timp(-3, 1.1, 0.6), 0, -4), (thump(70, 32, 0.5), 0, -5),
               (lp(mix(fit(spd(S('fs:374248', 0.03), 37 / 44), 0.9, 0.5), (fit(spd(S('fs:374000', 0.03), 63 / 50), 0.8, 0.4), 0, -3)), 3000), 0, -6),
               (_coins(1.3), 0.08, 2))
@rec('big.start')   # 橫幅砸下來：管弦大鼓＋電影大鼓＋定音鼓的重擊，低音銅管與定音鼓滾奏跟著鼓起來（0.8 秒到頂，剛好接下一擊），金幣嘩啦落下
def _():
    roll = swl(spd(S('fs:373941', 2.0, 3.6), 37 / 44)[:int(1.7 * SR)], 0.1, 0.8, 0)
    return mix(_bdrum(2.2, 1.3), (lp(fit(S('fs:577408'), 1.0, 0.4), 5000), 0, -3), (thump(58, 27, 1.0), 0, -3), (_timp(-3, 2.0), 0, -2), (_timp(-15, 2.2), 0, -6),
               (swl(_brass(2.1, 1.1), 0.3, 0.8, 0.15), 0.03, -8), (roll, 0.1, -10), (_coins(1.15), 0.22, -1))
@rec('big.tier')   # 升級的那一下（BIG → SUPER → MEGA…）：只有鼓，沒有音高明顯的東西 —— 遊戲裡每升一級放快一個全音，聽起來是鼓越敲越緊，不是音階。
def _():            # 尾巴 0.9 秒內收完，一秒一下疊起來不糊；帶一小把金幣（畫面上同時噴金幣）
    x = mix(lp(fit(S('fs:577408'), 1.0, 0.4), 5000), (_bdrum(0.8, 0.5), 0, -4), (_timp(-10, 1.1, 0.6), 0, -6), (thump(95, 45, 0.3), 0, -5),
            (lp(trim(S('r80:item_coins_02')), 5000), 0.03, -2))
    return fit(verb(x, 1.2, 0.18), 1.4, 0.6)
@rec('big.end')   # 滾分落定：一大袋金幣「咚」地放下＋收銀機「ka-ching」＋錢袋沙沙聲＋一點低頻厚度（不要金屬鍋、鑼、刺耳的高音）
def _():
    return verb(mix(lp(fit(S('fs:485776', 0.19, 0.75), 0.56), 7000), (lp(fit(S('fs:878619', 0, 1.2), 1.2), 8500), 0.03, -2),
                    (lp(fit(S('fs:485773', 0.45, 1.23), 0.78), 6000), 0.06, -9), (thump(55, 28, 0.7), 0, -6)), 1.0, 0.12)
# 滾分：以前是籌碼的喀喀聲（能量九成在 4 kHz 以上，又細又輕）。改成拉斯維加斯老虎機掉 25 分硬幣的錄音當底，加上一大袋硬幣的重量：
# 200 Hz～1.4 kHz 推起來給厚度，金屬的亮度留到 9 kHz，每一枚落下都有低頻的「咚」。沒有音階。
def _gold(x, body=2, top=9000):
    """金幣的份量：200～1400 Hz 推 body 分貝，最上面的沙沙聲收掉"""
    x = nrm(x); return lp(mix(x, (bp(x, 200, 1400), 0, body)), top)
@rec('roll.loop', loop=True)   # 滾分的底：吃角子老虎機一直掉幣（3.4 秒一圈）＋錢堆晃動的厚度
def _(): return loopify(mix(_gold(S('fs:361346', 0.02, 3.78), 0), (_gold(spd(S('fs:485768', 1.35, 4.3), 0.8)[:int(3.76 * SR)], 3, 7000), 0, -10)), 0.3)
@rec('roll.tick')   # 一枚一枚落下的大金幣：幣落在桌上（放慢一點 → 幣比較大）＋落進錢堆的金屬聲＋一點桌面的悶響
def _():
    return [mix(lp(fit(trim(spd(S('fs:621103', a, a + 0.2), 0.88), head=-14), 0.18, 0.09), 10000), (lp(fit(trim(spd(hp(S('fs:435780', c, c + 0.25), 400), 0.72), head=-14), 0.18, 0.09), 8000), 0.002, -4), (thump(190, 100, 0.1, seed=k), 0, -9))
            for k, (a, c) in enumerate(((0.04, 0.15), (2.24, 1.2), (2.48, 2.35), (5.48, 3.55)))]
@rec('coin.rain', loop=True)   # 升級之後疊上去的金幣瀑布：兩大袋硬幣輪流倒在木桌上，聽得出一枚一枚，不是沙沙的雨聲
def _(): return loopify(mix(_gold(join(S('fs:334969', 0.62, 2.3), S('fs:334969', 2.62, 4.3), xf=0.15), 3), (_gold(spd(S('fs:485768', 1.35, 4.3), 0.9)[:int(3.2 * SR)], 3, 6000), 0, -11)), 0.3)
@rec('roll.dump')   # 滾完落定：一整袋金幣倒在桌上堆起來（墊在 big.end 的錢袋與收銀機後面）
def _(): return mix(_gold(fit(S('fs:334969', 2.6, 4.4), 1.8, 0.7), 5), (_gold(fit(S('fs:395824', 0.45, 1.4), 0.95, 0.4), 4), 0.05, -4), (thump(85, 40, 0.4), 0, -9))
@rec('show.bump')   # 表演中累計倍率跳一下：籌碼輕輕一碰
def _(): return [fit(trim(S('kc:chips-collide-1')), 0.08, 0.03), fit(trim(S('kc:chips-stack-2')), 0.08, 0.03)]
@rec('fanfare')   # 大獎轉盤開場：一記重擊，定音鼓滾奏托著低音銅管的長音慢慢鼓起來（1.3 秒到頂）再收掉；沒有小曲
def _():
    roll = swl(spd(S('fs:373941', 2.0, 4.4), 37 / 44)[:int(2.4 * SR)], 0.1, 1.3, 0)
    return mix(_bdrum(2.4, 1.4), (thump(52, 25, 1.2), 0, -4), (_timp(-3, 2.2), 0, -2), (_timp(-15, 2.6), 0, -6),
               (swl(_brass(2.9, 1.3), 0.3, 1.35, 0.4), 0.03, -4), (roll, 0.1, -5))

# ---------- 表演共用 ----------
@rec('show.start')
def _():
    return mix(fit(S('fs:880769', 0.08, 2.3), 2.2), (verb(trim(S('s100:gong_02')), 2.0, 0.3), 0, -6), (thump(60, 28, 0.8), 0, -6), (fit(S('fs:877981', 0.1, 1.4), 1.3), 0, -8))
@rec('whoosh.cine')
def _(): return [lp(fit(S('fs:683096', 0.15, 1.4), 1.25), 6000), lp(fit(S('fs:60011'), 0.7), 7000)]
@rec('whoosh')
def _(): return [fit(S('fs:877978', 0.07, 0.62), 0.55), fit(S('fs:60025', 0.03, 0.3), 0.27), fit(S('fs:60025', 0.5, 0.8), 0.3), fit(S('fs:683101', 0.17, 0.5), 0.33)]
@rec('riser')
def _(): return mix(fit(S('fs:881263', 0.05, 1.86), 1.8), (riser(1.8), 0, -6))
@rec('suck')
def _(): return mix(tail(rev(fit(S('fs:500905', 0, 1.2), 1.2)), 0.65), (tail(rev(fit(S('fs:880771', 0, 0.7), 0.7)), 0.6), 0.05, -6))
@rec('boom')
def _(): return mix(fit(S('ks:lowFrequency_explosion_000', 0, 1.2), 1.2), (thump(52, 24, 1.4), 0, -1), (lp(fit(S('fs:500904', 0.08, 1.8), 1.7), 900), 0, -6))
@rec('slam')
def _(): return mix(fit(S('fs:457531', 0, 0.9), 0.9), (trim(S('kim:impactPunch_heavy_002')), 0, -3), (fit(S('ks:lowFrequency_explosion_001', 0, 0.8), 0.8), 0, -3), (trim(S('bf:bfh1_rock_falling_01')), 0.02, -9))
@rec('rumble')
def _(): return mix(fade(fit(S('fs:222521', 0.2, 3.4), 3.2, 1.2), 0.3, 1.2), (lp(fit(S('fs:217657', 10, 13.2), 3.2, 1.2), 250), 0, -6))
@rec('magic.swell')
def _(): return fit(S('fs:880769', 0.05, 3.0), 2.95)
@rec('shimmer')
def _(): return [fit(S('fs:880767', 0, 1.6), 1.6), fit(S('fs:211624', 4.85, 7.0), 2.15), fit(S('fs:880768', 0, 0.9), 0.9)]
@rec('heartbeat', loop=True)
def _(): return heartbeat(76)

# ---------- 換場的黑洞（js/warp.js）：全部沒有音高、低中頻為主。長度要對上 warp.js 的時間軸（爆發在 2.7 秒） ----------
def _pull(dur):
    """被吸走的風：噪音的帶通越開越高，一圈一圈越轉越快，最後一刻最大聲然後斷掉"""
    n = int(dur * SR); t = np.arange(n) / SR; u = t / dur
    x = nrm(sweep_filter(noise(dur, 'pink', 21), 110, 1500, 'bandpass', q=1.1)) + 0.55 * nrm(sweep_filter(noise(dur, 'pink', 22), 60, 420))
    spin = 0.62 + 0.38 * np.sin(2 * np.pi * np.cumsum(1.6 + 8.5 * u ** 1.7) / SR)
    return nrm(fade(x * spin * (0.10 + 0.90 * u ** 1.9), 0.05, 0.012))
@rec('warp.in')
def _():
    crack = lp(fit(S('fs:545748', 0, 1.0), 0.9, 0.5), 2200)                    # 空間裂開
    quake = hp(lp(fade(fit(S('fs:222521', 0.2, 2.9), 2.66, 0.02), 1.6, 0.02), 1800), 75)   # 撕裂的隆隆聲
    boom = hp(lp(tail(rev(fit(S('fs:500904', 0.08, 2.0), 1.9)), 1.7), 2600), 55)   # 倒放的爆炸：衝到頂
    y = mix((sat(thump(64, 34, 0.7), 2.0), 0, -11), (crack, 0, -13), (quake, 0, -9), (_pull(2.68), 0, 0), (boom, 0.98, -2))[:int(2.69 * SR)]
    return fade(y * (0.42 + 0.58 * np.linspace(0, 1, len(y)) ** 1.5), 0.002, 0.012)                # 整段越來越逼近
@rec('warp.out')
def _():
    push = lp(fit(S('fs:683096', 0.15, 1.6), 1.45, 0.8), 2200)                 # 風壓往外推
    n = int(1.9 * SR); air = nrm(sweep_filter(noise(1.9, 'pink', 31), 2200, 140) * np.exp(-np.arange(n) / SR * 2.6))
    body = mix((sat(thump(68, 30, 1.3), 2.6), 0, -4), (hp(fit(S('ks:lowFrequency_explosion_000', 0, 1.2), 1.2), 45), 0, -4), (hp(lp(fit(S('fs:500904', 0.08, 2.4), 2.3, 1.2), 2400), 70), 0, 0),
               (push, 0.02, -4), (fade(air, 0.004, 0.5), 0, -4))
    return fit(verb(body, 1.8, 0.22, lo=60, hi=2600), 3.0, 1.4)

# ---------- 換場的裂縫（js/rift.js）：真的撕紙、撕布，放慢壓低成一張很大的羊皮紙；沒有音高、低中頻為主。長度要對上 rift.js 的時間軸（撕開在 1.24 秒） ----------
def _rip(ref, a, b, r, cut=3800):
    """一道撕裂聲：放慢（r < 1）紙就變大張，刺耳的高頻收掉"""
    return lp(hp(fade(spd(S(ref, a, b), r), 0.003, 0.06), 90), cut)
def _quill(dur, seed):
    """羽毛筆在羊皮紙上刷刷地畫：一筆一筆的窄帶噪音，長短、輕重、快慢都不一樣"""
    rng = np.random.default_rng(seed); out = np.zeros(int((dur + 0.2) * SR)); t = 0.0
    while t < dur:
        d = rng.uniform(0.035, 0.11); f = rng.uniform(700, 1500); n = int(d * SR); u = np.arange(n) / n
        s = bp(noise(d, 'white', int(rng.integers(1 << 30))), f, f * 2.4) * np.sin(np.pi * u ** rng.uniform(0.5, 1.4)) * (0.7 + 0.3 * np.sin(2 * np.pi * rng.uniform(60, 120) * u * d))
        i = int(t * SR); out[i:i + n] += nrm(s) * rng.uniform(0.35, 1.0); t += d * rng.uniform(0.75, 1.25)
    return nrm(out)
def _wings(dur, seed):
    """一群紙鳥拍翅膀：一下一下很短的紙聲，先密後疏、越飛越遠"""
    rng = np.random.default_rng(seed); out = np.zeros(int((dur + 0.3) * SR)); src = S('s100:paper_02'); t = 0.0
    while t < dur:
        a = rng.uniform(0.08, 0.38); x = lp(hp(spd(src[int(a * SR):int((a + rng.uniform(0.045, 0.08)) * SR)], rng.uniform(0.62, 0.95)), 160), 2600 - 1300 * t / dur)
        x = nrm(x) * np.sin(np.pi * np.linspace(0, 1, len(x)) ** 0.6) * rng.uniform(0.45, 1.0) * np.sin(np.pi * min(1.0, 0.12 + t / dur)) ** 0.8
        i = int(t * SR); out[i:i + len(x)] += x; t += rng.uniform(0.030, 0.075) * (1 + t / dur)
    return nrm(out)
@rec('rift.crack')   # 裂開的一下：厚紙繃斷＋雷擊的爆裂聲＋低頻衝擊
def _():
    def one(rip, a, seed): return fit(verb(mix((sat(thump(84, 36, 0.42, seed=seed), 1.8), 0, -5), (lp(fit(S('fs:840628', a, a + 0.6), 0.55, 0.35), 3000), 0, -3), (rip, 0.004, -2)), 0.9, 0.16, lo=90, hi=2400), 1.0, 0.5)
    return [one(_rip('fs:591527', 0.0, 0.16, 0.70), 0.64, 1), one(_rip('fs:591527', 0.58, 0.86, 0.78), 0.88, 2), one(_rip('fs:90801', 2.08, 2.38, 0.66), 0.64, 3)]
@rec('rift.open')    # 從第一下裂開到撕開之前：光灌出來的風、筆在紙上刷刷地畫、屏息、紙被撐得一絲一絲地斷
def _():
    dur = 1.25; t = np.arange(int(dur * SR)) / SR
    air = nrm(sweep_filter(noise(dur, 'pink', 41), 170, 820, 'bandpass', q=1.2)) * (0.22 + 0.55 * np.clip(t / 0.85, 0, 1) ** 1.2) * (1 - 0.65 * np.exp(-((t - 0.95) / 0.09) ** 2))
    breath = lp(tail(rev(fit(S('fs:683096', 0.15, 1.2), 1.05)), 0.40), 1900)          # 倒放的風聲：往裡吸，在撕開的那一刻斷掉
    strain = _rip('fs:591527', 0.62, 1.02, 1.25, 3000)[:int(0.27 * SR)]
    y = mix((air, 0, -3), (lp(_quill(0.56, 5), 3400), 0.27, -9), (breath, 0.84, -1), (strain * np.linspace(0.2, 1, len(strain)), 0.97, -5))[:int(dur * SR)]
    return fade(y, 0.02, 0.010)
@rec('rift.tear')    # 整頁撕開：三道撕裂聲疊起來一路撕到底，低頻推出去，最後是紙鳥拍著翅膀飛遠
def _():
    n = int(1.5 * SR); air = nrm(sweep_filter(noise(1.5, 'pink', 43), 1900, 150) * np.exp(-np.arange(n) / SR * 2.8))
    rip = mix((_rip('fs:591527', 0.0, 0.16, 0.58, 4200), 0, 0), (_rip('fs:181772', 4.20, 4.95, 0.66, 3800), 0.03, 0), (_rip('fs:90801', 0.02, 0.46, 0.55, 3400), 0.16, -3), (_rip('fs:591527', 0.60, 1.10, 0.62, 3200), 0.42, -8))
    body = mix((sat(thump(72, 31, 1.1), 2.4), 0, -4), (hp(fit(S('ks:lowFrequency_explosion_000', 0, 1.0), 1.0), 45), 0, -7), (hp(lp(fit(S('fs:500904', 0.08, 1.9), 1.8, 1.0), 1700), 70), 0, -7), (rip, 0, 0), (air, 0.02, -7))
    return fit(verb(mix(body, (_wings(1.5, 9), 0.50, -11)), 1.2, 0.14, lo=90, hi=2400), 2.7, 0.7)

# ---------- 黑袍幽魂「靈魂鎖鏈」 ----------
@rec('chain.throw')
def _(): return [fit(S('fs:791469', 0.85, 1.7), 0.85), fit(S('fs:791469', 2.7, 3.5), 0.8), mix(trim(S('r80:chain_03')), (fit(S('fs:877978', 0.07, 0.5), 0.43), 0, -6))]
@rec('chain.lock')
def _():
    return [mix(trim(S('r80:chain_01')), (trim(S('kr:metalLatch')), 0, -2), (trim(S('kim:impactMetal_light_002')), 0, -6)),
            mix(trim(S('r80:chain_02')), (trim(S('kr:metalClick')), 0, -3), (trim(S('kim:impactMetal_light_000')), 0, -6))]
@rec('chain.reel', loop=True)
def _():
    base = hp(S('fs:401621', 0.6, 2.5), 400)
    ticks = np.zeros(int(1.9 * SR)); rng = np.random.default_rng(11)
    clicks = [hp(fit(trim(S('kim:impactMetal_light_00%d' % k)), 0.09, 0.05), 900) for k in range(5)]
    for j in range(int(1.9 * 15)):
        c = g(clicks[j % 5], -4 - 6 * rng.random()); i = int(j / 15 * SR); ticks[i:i + len(c)] += c[:len(ticks) - i]
    return loopify(mix(base, (ticks, 0, -3)), 0.3)
@rec('chain.beat')
def _(): return mix(fit(S('fs:733608', 6.3, 7.0), 0.7), (trim(S('kim:impactMetal_heavy_001')), 0, -4), (thump(60, 30, 0.5), 0, -4))
@rec('chain.shatter')
def _():
    return [mix(trim(S('bf:bfh1_metal_falling_02')), (trim(S('kim:impactGlass_heavy_000')), 0, -4), (trim(S('r80:chain_02')), 0.02, -4)),
            mix(trim(S('bf:bfh1_metal_falling_01')), (trim(S('kim:impactGlass_heavy_002')), 0, -5))]
@rec('ghost.blast')
def _():
    return mix(fit(S('fs:500904', 0.08, 3.0), 2.9), (verb(spd(trim(S('rpg:NPC/shade/shade9')), 0.7), 2.0, 0.35), 0, -3),
               (thump(48, 22, 1.2), 0, -2), (fit(S('fs:880778', 0, 1.4), 1.4), 0, -8))
@rec('ghost.pop')
def _(): return [verb(fit(spd(trim(S('rpg:NPC/shade/shade14')), 1.25), 0.4), 0.9, 0.25), mix(fit(spd(S('fs:880778', 0, 0.8), 1.2), 0.65), (fit(S('fs:683101', 0.17, 0.45), 0.28), 0, -6))]
@rec('ghost.wail')
def _(): return [verb(fit(S('fs:329519', 0, 3.0), 3.0), 2.2, 0.3), verb(fit(S('fs:643741', 0, 4.2), 4.2), 2.2, 0.25)]
@rec('ghost.hum', loop=True)
def _(): return loopify(lp(fit(spd(S('fs:643741', 0.3, 4.2), 0.6), 3.6, 0), 2200), 0.5)

# ---------- 古樹人「根脈纏繞」 ----------
@rec('root.pop')
def _(): return [mix(trim(S('kim:footstep_grass_00%d' % a)), (trim(S('bf:bfh1_wood_breaking_0%d' % b)), 0, -6)) for a, b in ((1, 1), (2, 2), (4, 4))]
@rec('root.grow')   # 小藤蔓破土前：地底下的樹根一路鑽過來 —— 木頭受力的悶響、樹根在土裡扯動、地面的低鳴，0.95 秒頂到最大聲，剛好接上破土。沒有音高
def _():            # 中頻（250～1500 Hz）才是聽得到的木頭聲：手機、筆電的喇叭放不出 150 Hz 以下，所以低頻先切掉再疊
    wood = lambda x: (lambda y: lp(mix(y, (bp(y, 280, 1500), 0, 7)), 3000))(tame(hp(x, 130, 4), 8))
    soil = lambda a: tame(lp(hp(S('fs:222521', a, a + 1.25), 90), 700), 6)
    creep = lambda a: lp(hp(spd(S('fs:408613', a, a + 1.0), 0.8), 250), 2600)
    up = lambda x: fade(swl(x, 0.12, 0.95, 0.25), 0.03, 0.2)
    return [up(mix(wood(fit(spd(S('fs:724074', 1.72, 3.0), 1.05), 1.2)), (creep(2.0), 0, -9), (soil(0.4), 0, -8))),
            up(mix(wood(fit(spd(S('fs:797993', 0.1, 1.5), 1.15), 1.2)), (creep(6.0), 0, -9), (soil(1.8), 0, -8)))]
@rec('root.sprout')   # 破土的那一下：泥土從底下頂開的悶響＋樹根扯斷＋木頭裂開＋土塊落地，低中頻為主
def _():
    pull = lambda a: tame(hp(fit(spd(S('fs:594401', a, a + 0.34), 0.95), 0.36), 140), 6)
    dirt = lambda k: lp(trim(S('bf:bfh1_rock_falling_0%d' % k)), 2500)
    return [mix((thump(110, 48, 0.32), 0, -12), (pull(a), 0, -2), (lp(tame(hp(S('bf:bfh1_wood_breaking_0%d' % w), 200), 6), 3500), 0.01, 0), (lp(tame(hp(S('kim:footstep_grass_00%d' % g1), 160), 6), 3500), 0, 1), (dirt(k), 0.06, -7))
            for a, w, g1, k in ((0.94, 2, 1, 1), (1.34, 4, 3, 2))]
@rec('root.spike')
def _():
    return [mix(trim(S('bf:bfh1_wood_breaking_03')), (trim(S('kim:impactWood_heavy_000')), 0, -2), (fit(S('fs:877978', 0.07, 0.45), 0.38), 0, -6), (thump(80, 40, 0.3), 0, -8)),
            mix(fit(S('fs:637910', 1.42, 1.7), 0.28), (trim(S('kim:impactWood_heavy_003')), 0, -2), (fit(S('fs:60025', 0.03, 0.3), 0.27), 0, -6), (thump(75, 38, 0.3), 0, -8))]
@rec('impale')
def _():
    return [mix(fit(S('fs:385966', 0.18, 0.62), 0.44), (fit(S('fs:563315', 0, 0.52), 0.52), 0.03, -5), (trim(S('kim:impactWood_heavy_002')), 0, -4)),
            mix(fit(S('fs:522169', 0.03, 0.6), 0.57), (trim(S('kim:impactWood_heavy_004')), 0, -3))]
@rec('spurt')
def _(): return [fit(S('fs:453769', 0.08, 1.05), 0.97), fit(S('fs:563315', 0, 0.55), 0.55)]
@rec('cage')
def _():
    return [mix(fit(S('kr:creak1'), 0.6), (fit(spd(S('fs:590157', 0, 1.0), 1.3), 0.75), 0, -5), (trim(S('kr:cloth1')), 0, -6)),
            mix(fit(S('kr:creak2', 0.3, 0.83), 0.53), (trim(S('kr:cloth2')), 0, -5))]
@rec('drain')
def _(): return mix(fit(S('fs:683183', 0, 0.72), 0.72), (rev(fit(S('fs:880768', 0, 0.8), 0.8)), 0, -8))

# ---------- 山丘巨人「巨石骰寶」 ----------
@rec('giant.grunt')
def _(): return [verb(fit(spd(trim(S('rpg:NPC/giant/giant%d' % k)), 0.8), d), 0.8, 0.15) for k, d in ((2, 0.75), (5, 0.65), (1, 0.6))]
@rec('giant.roar')
def _(): return mix(fit(S('fs:411753', 0.1, 3.2), 3.1), (fit(spd(trim(S('rpg:NPC/giant/giant5')), 0.7), 0.75), 0, -2), (fit(S('fs:132874', 0, 1.3), 1.3), 0.05, -6))
@rec('dice.burst')
def _(): return mix(fit(S('fs:512243', 2.62, 3.5), 0.88), (trim(S('kim:impactMining_000')), 0, -3), (thump(58, 26, 0.7), 0, -3), (trim(S('bf:bfh1_rock_falling_02')), 0.05, -8))
@rec('dice.land')
def _():
    return [mix(fit(spd(trim(S('kc:die-throw-2')), 0.55), 0.8), (trim(S('kim:impactMining_001')), 0, -2), (thump(65, 30, 0.45), 0, -3)),
            mix(fit(spd(trim(S('kc:die-throw-4')), 0.55), 0.6), (trim(S('kim:impactMining_003')), 0, -2), (thump(60, 30, 0.45), 0, -3))]
@rec('bronze.land')
def _(): return mix(trim(S('kim:impactBell_heavy_001')), (trim(S('kim:impactMetal_heavy_002')), 0, -2), (thump(55, 26, 0.7), 0, -2))
@rec('bronze.scrape')
def _(): return mix(fit(S('fs:844329', 6.0, 7.4), 1.4), (lp(trim(S('s100:metal_12')), 5000), 0, -8))
@rec('bronze.tick')
def _(): return [lp(fit(trim(S('kim:impactMetal_medium_000')), 0.35), 4000), lp(fit(trim(S('kim:impactMetal_medium_002')), 0.35), 4000)]
@rec('dice.reveal')
def _(): return mix(fit(S('fs:879797', 0, 0.9), 0.9), (trim(S('kim:impactGlass_light_001')), 0, -8))
@rec('gong')
def _():
    return mix(verb(trim(S('s100:gong_01')), 2.5, 0.3), (verb(spd(trim(S('s100:gong_02')), 0.8), 2.5, 0.3), 0, -3),
               (trim(S('kim:impactBell_heavy_000')), 0, -6), (thump(55, 30, 1.0), 0, -6))
@rec('choir')
def _():
    return fit(mix(verb(fit(S('fs:880769', 0.05, 3.4), 3.35), 2.5, 0.35), (verb(fit(S('fs:351408', 1.3, 3.45), 2.15), 2.0, 0.3), 0.2, -4),
                   (lp(verb(fit(spd(S('fs:880769', 0.05, 3.0), 0.5), 5.0), 3.0, 0.4), 1500), 0, -8)), 4.8, 1.2)
@rec('stamp')
def _(): return mix(trim(S('kim:impactPunch_heavy_001')), (trim(S('kim:impactWood_heavy_002')), 0, -3), (thump(70, 35, 0.35), 0, -5))
@rec('card')
def _(): return [mix(trim(S('kc:card-place-2')), (trim(S('kc:card-slide-4')), 0, -6)), trim(S('kc:card-place-3'))]
@rec('bronze.shatter')
def _():
    return mix(trim(S('kim:impactBell_heavy_002')), (trim(S('bf:bfh1_metal_falling_01')), 0.01, -2), (lp(trim(S('bf:bfh1_glass_breaking_06')), 7000), 0.01, -6), (thump(50, 24, 0.9), 0, -3))
@rec('whack')
def _(): return [trim(S('kim:impactPunch_medium_00%d' % k)) for k in (1, 3, 4)]

# ---------- 古龍「龍焰審判」 ----------
@rec('dragon.roar')
def _(): return mix(fit(S('fs:442964', 0.02, 2.9), 2.88), (fit(spd(S('fs:532155', 0, 3.0), 0.9), 3.3), 0.05, -4), (lp(fit(spd(S('fs:85568', 0, 1.6), 0.8), 2.0), 600), 0.1, -3))
@rec('dragon.inhale')
def _(): return mix(fit(S('fs:276577', 0.0, 1.05), 1.05), (rev(fit(S('fs:260555', 0.05, 1.2), 1.15)), 0, -6))
@rec('fire.start')
def _(): return [mix(fit(S('fs:157616', 1.25, 3.6), 2.35), (fit(S('fs:739487', 0, 1.1), 1.1), 0, -3)), mix(fit(S('fs:447941', 0.04, 1.3), 1.26), (fit(S('fs:260555', 0.03, 1.4), 1.37), 0, -4))]
@rec('fire.loop', loop=True)
def _(): return loopify(mix(hp(S('fs:395038', 10.2, 13.6), 60), (S('fs:244230', 3.0, 6.4), 0, -8)), 0.4)
@rec('fire.end')
def _(): return mix(fit(S('fs:447941', 0.7, 1.9), 1.2), (fit(S('fs:260555', 0.6, 1.5), 0.9), 0, -4))
@rec('scorch')
def _(): return [mix(fit(spd(S('fs:739487', 0, 0.7), 1.15), 0.6), (trim(S('kim:impactSoft_medium_001')), 0, -6)), mix(fit(S('fs:831929', 0, 0.56), 0.56), (trim(S('kim:impactSoft_medium_003')), 0, -6))]

# ---------- 貪婪寶箱「貪婪開箱」 ----------
@rec('lid')
def _(): return [trim(S('kr:doorClose_1')), trim(S('kr:doorClose_3')), trim(S('s100:wooded_box_open'))]
@rec('charge.loop', loop=True)
def _(): return loopify(mix(lp(S('ks:engineCircular_001', 1.0, 4.4), 2500), (hp(S('fs:211624', 8.65, 12.05), 2000), 0, -6)), 0.4)
@rec('pulse')
def _(): return fit(lp(S('ks:forceField_002', 0, 0.5), 1800), 0.5)
@rec('spew')
def _(): return mix(fit(S('fs:500904', 0.08, 1.6), 1.5), (fit(S('fs:880771', 0, 1.2), 1.2), 0, -3), (thump(60, 28, 0.7), 0, -4))
@rec('fail')
def _(): return mix(fit(S('fs:683182', 0, 0.8), 0.8), (fit(spd(S('fs:683183', 0, 0.72), 0.8), 0.9), 0.15, -3), (fit(S('kr:creak3'), 0.34), 0.3, -8))

# ---------- 雞蛇「石化凝視」、全場定身 ----------
@rec('gaze')
def _():
    return mix(fit(S('fs:320345', 2.88, 5.35), 2.47), (fit(spd(S('fs:725210', 0, 1.5), 0.8), 1.85), 0.05, -7), (fit(S('fs:500905', 0, 2.2), 2.2), 0, -4),
               (thump(50, 24, 1.0), 0, -3), (fit(S('fs:880778', 0, 1.4), 1.4), 0.05, -9))
@rec('petrify')
def _():
    return [mix(fit(S('fs:743243', 0.05, 0.58), 0.53), (trim(S('bf:bfh1_rock_falling_06')), 0, -4)), mix(fit(S('fs:743244', 0.05, 0.57), 0.52), (trim(S('bf:bfh1_rock_falling_05')), 0, -4)),
            mix(fit(S('fs:743246'), 0.21), (trim(S('bf:bfh1_rock_falling_07')), 0, -3))]
@rec('stone.creak')
def _(): return [fit(S('fs:530988', 0.2, 1.3), 1.1), fit(S('fs:530988', 1.6, 2.8), 1.2)]
@rec('freeze.start')
def _(): return mix(verb(lp(trim(S('kim:impactGlass_heavy_001')), 9000), 1.5, 0.3), (fit(spd(S('fs:880778', 0, 1.4), 0.7), 2.0), 0, -3), (thump(50, 24, 1.0), 0, -4))
@rec('freeze.loop', loop=True)
def _(): return loopify(mix(hp(lp(S('ks:spaceEngineLow_002', 0.5, 4.3), 400), 40), (hp(S('fs:361704', 0.6, 4.4), 3000), 0, -4)), 0.5)
@rec('freeze.end')
def _(): return mix(fit(S('fs:880771', 0, 1.1), 1.1), (lp(trim(S('bf:bfh1_glass_breaking_03')), 8000), 0, -6), (fit(S('fs:877978', 0.07, 0.6), 0.53), 0, -8))

# ---------- 月夜狼人「月下狂獵」 ----------
@rec('howl')
def _(): return fit(verb(fit(S('fs:784596', 0.45, 5.4), 4.95, 1.5), 2.4, 0.25), 5.4, 0.8)
@rec('night.wind')
def _(): return verb(wind(3.4), 1.5, 0.2)
@rec('pounce')
def _(): return [mix(fit(S('fs:242195', 14.2, 15.3), 1.1), (fit(S('fs:877978', 0.07, 0.55), 0.48), 0, -6)), mix(trim(S('c80:roar_03')), (fit(S('fs:877978', 0.07, 0.55), 0.48), 0, -5))]
@rec('claw')
def _():
    return [mix(trim(S('kr:knifeSlice')), (trim(S('rpg:battle/swing2')), 0, -4), (fit(S('fs:522169', 0.03, 0.35), 0.32), 0.02, -8)),
            mix(trim(S('kr:knifeSlice2')), (trim(S('rpg:battle/swing')), 0, -4))]

# ---------- 九頭蛇「九首輪噬」＋ 大獎轉盤「星輝命輪」 ----------
@rec('hydra.roar')
def _():
    return mix(fit(spd(S('fs:411753', 0.12, 2.8), 1.08), 2.5), (fit(spd(S('fs:532155', 0, 2.8), 0.8), 3.4), 0.05, -4),
               (fit(spd(S('fs:442964', 0.02, 2.4), 1.15), 2.05), 0.12, -6), (fit(S('fs:553374', 0.3, 2.2), 1.9), 0.3, -10))
@rec('hiss')
def _(): return [fit(S('fs:553374', 0.3, 1.3), 1.0), fit(spd(S('fs:553374', 1.2, 2.4), 1.1), 1.1)]
@rec('spit')
def _(): return [mix(trim(S('c80:spit_02')), (fit(S('fs:453769', 0.08, 0.5), 0.42), 0, -6)), trim(S('c80:spit_01'))]
@rec('venom')
def _():
    return [mix(trim(S('s100:splash_01')), (fit(S('fs:244230', 3, 3.8), 0.8), 0.05, -12), (trim(S('r80:creature_slime_02')), 0, -6)),
            mix(trim(S('s100:splash_02')), (trim(S('r80:creature_slime_01')), 0, -6))]
@rec('thunder')
def _(): return [fit(S('fs:840628', 0.5, 4.0), 3.5, 1.5), fit(S('fs:760212', 1.1, 4.6), 3.5, 1.5)]
@rec('wheel.grind', loop=True)
def _(): return loopify(lp(S('fs:844329', 6.0, 10.4), 3000), 0.4)
@rec('slab.forge')   # 九頭蛇石化的頭在半空碎裂、重鑄成石板：石頭裂開＋碎石聚攏＋低沉的一下（不要閃亮的高頻）
def _():
    return [mix(lp(fit(S('fs:521956', 0.0, 0.6), 0.6), 7000), (lp(fit(S('fs:336023', 0.75, 1.65), 0.9), 4500), 0.04, -4), (thump(62, 28, 0.6), 0, -5), (lp(trim(S('bf:bfh1_rock_breaking_01')), 5000), 0, -7)),
            mix(lp(fit(S('fs:521956', 1.65, 2.2), 0.55), 7000), (lp(fit(S('fs:336023', 1.2, 2.1), 0.9), 4500), 0.04, -4), (thump(58, 27, 0.6), 0, -5), (lp(trim(S('bf:bfh1_rock_breaking_02')), 5000), 0, -7))]
@rec('slab.land')
def _():
    return [mix(trim(S('kim:impactMining_00%d' % k)), (fit(S('fs:743244', 0.05, 0.57), 0.52), 0.01, -5), (thump(70, 34, 0.35), 0, -5)) for k in (2, 4)]
@rec('spin.windup')   # 往回收蓄力 0.28 秒：倒放鈸＋倒放魔法呼嘯一路吸到頂，接甩出去的重擊
def _():
    x = mix(fit(S('fs:674291', 2.3, 2.66), 0.36, 0.004), (tail(rev(fit(S('fs:877981', 0.08, 0.9), 0.82)), 0.36), 0, -3), (fit(S('fs:530988', 0.2, 0.56), 0.36, 0.01), 0, -12))
    return fade(x * np.linspace(0.1, 1, len(x)) ** 1.6, 0.002, 0.006)
@rec('spin.fling')   # 甩出去：重擊＋旋轉的魔法呼嘯＋一把火花＋中國鈸
def _():
    return mix(trim(S('kim:impactMining_000')), (thump(55, 26, 0.8), 0, 1), (fit(S('fs:877983', 0.62, 2.0), 1.38), 0, -2), (fit(S('fs:877978', 0.07, 0.62), 0.55), 0, -7),
               (fit(S('fs:524589', 0.37, 1.4), 1.03), 0.02, -5), (fit(S('fs:264532', 0, 1.6), 1.6), 0, -9))
@rec('spin.loop', loop=True)   # 轉動的風切聲＋低低的轉動聲＋魔法閃光；遊戲裡音高、音量跟轉速走，每轉一圈呼一下
def _(): return loopify(mix(bp(noise(2.9, 'pink', 5), 250, 5000), (lp(S('ks:engineCircular_002', 0.5, 3.4), 1800), 0, -5), (hp(S('fs:880769', 0.7, 3.6), 1800), 0, -8)), 0.4)
@rec('friction.loop', loop=True)   # 煞車塊磨石輪：石頭刮擦＋噼啪火花
def _(): return loopify(mix(hp(S('fs:844329', 5.2, 8.1), 900), (fit(tile(S('fs:524584', 0.7, 2.2), 2), 2.9, 0.05), 0, -2)), 0.4)
@rec('spin.roll', loop=True)   # 小鼓滾奏：遊戲裡跟著轉盤變慢越打越大聲，停下那一下切斷接鈸
def _(): return loopify(hp(S('fs:577613', 11.0, 15.4), 90), 0.4)
@rec('spin.swell')   # 停下前最後 1.4 秒：倒放鈸＋上升音，衝到頂剛好停
def _(): return fade(mix(fit(S('fs:674291', 1.25, 2.66), 1.41, 0.004), (S('fs:840719', 1.6, 3.0), 0.01, -6)), 0.002, 0.006)
@rec('wheel.tick')   # 指針撥過銅釘：真的幸運轉盤擋片聲（撞一下＋彈回來），疊一點銅釘的金屬亮音
def _():
    return [mix(fit(S('fs:274007', a - 0.004, a + 0.098), 0.102, 0.025), (hp(fit(trim(S('kim:impactMetal_light_00%d' % k)), 0.06, 0.03), 2500), 0, -14))
            for a, k in ((14.886, 1), (14.778, 3), (15.396, 2), (8.936, 4))]
def _env(x, att=0.0, hold=0.0, t60=None):
    """包絡：att 秒漸入（餘弦）、維持到 hold 秒、之後每 t60 秒掉 60 dB（把長音素材收成「一聲」）"""
    t = np.arange(len(x)) / SR; e = np.ones(len(x))
    if att > 0: e *= 0.5 - 0.5 * np.cos(np.pi * np.clip(t / att, 0, 1))
    if t60: e *= 10 ** (-3 * np.maximum(0, t - hold) / t60)
    return x * e
# 停住：一聲低沉的人聲和弦（Dm7，跟背景音樂同一個調；有音高、沒有旋律）＋軟的 sub，大教堂殘響 —— 電影裡命運揭曉的那一刻。
# 不要鈸、鑼、鈴、亮片（原本是木頭重擊＋大鈸「鏘」＋中國鈸＋Sparkle Burst，像鼓組的鈸、綜藝節目音效），4 kHz 以上不留；
# 主要能量在前 0.6 秒，尾巴很輕，不蓋結算音。其他風格的候選（A 奧術收束／C 雷霆落定／D 寂靜一擊）和舊配方留在
# tools/raw/wheel_stop_candidates.py（試聽頁 tools/raw/sfx_out/_candidates/index.html）；要換就把那邊的函式內容貼過來。
@rec('wheel.stop')
def _():
    hum = spd(S('fs:685680', 2.0, 4.6), 2 ** (-4 / 12))                       # 真人哼唱的 F#m7 → Dm7（D3 F3 A3 C4）；放慢一點，共振峰跟著變暗
    hum = _env(lp(fwd(hum, 300, 5), 3000), 0.045, 0.30, 1.3)                  # 中頻往前推：哼唱的能量都在 400 Hz 以下，小喇叭會聽不到
    aah = spd(S('fs:274121', 0.32, 1.75), 2 ** (-11 / 12))                    # 合唱的 E 大三和弦 → 低八度的 F A C（Dm7 上面三個音）；「啊」放慢成暗的「喔」
    aah = _env(lp(fwd(aah, 500, 4), 3500), 0.05, 0.30, 1.3)
    sub = sat(thump(110, 73.4, 0.7, k=6.5), 2.0)                              # 軟的低頻一沉，落在 D2（73 Hz）
    thud = lp(trim(S('kim:impactPunch_heavy_001')), 450)                      # 很悶的一下，給和弦一個「落定」的起點（不是重擊）
    return verb(mix(hum, (aah, 0, -2), (sub, 0, -10), (thud, 0, -9)), 2.3, 0.28, lo=140, hi=3000)
@rec('res.mul')
def _(): return mix(verb(trim(S('s100:bell_03')), 1.6, 0.25), (fit(S('fs:880771', 0, 1.1), 1.1), 0, -3), (trim(S('kim:impactBell_heavy_003')), 0, -6))
@rec('res.spin')
def _(): return mix(fit(S('fs:877981', 0.08, 1.6), 1.52), (rev(fit(S('fs:879801', 0, 0.95), 0.95)), 0, -4))

# ---------- 鐵鍊守財奴「斷頭台的牌局」 ----------
# 整組寫實：鐵鍊、木頭、石頭、紙牌都是真的錄音；魔法只用低頻的湧起和中低頻、沒有音高的細碎沙沙聲（不要鈴、不要閃亮的高音）。
# 守財奴的聲音（笑、不要、倒抽一口氣）來自不同的錄音，用同一套處理（放慢一點、一點飽和的沙啞、同一個小殘響）統一成一個角色。
def join(*xs, xf=0.08):
    """幾段接起來（接縫等功率交叉淡化）"""
    k = int(xf * SR); th = np.linspace(0, np.pi / 2, k); out = xs[0].copy()
    for x in xs[1:]: out = np.concatenate([out[:-k], out[-k:] * np.cos(th) + x[:k] * np.sin(th), x[k:]])
    return out
def _gob(x, r=1.0, k=1.8):
    """守財奴的嗓子：變速（r < 1 放慢、變低）、飽和出沙啞、切掉 5 kHz 以上，加一點石頭庭院的殘響"""
    return verb(lp(hp(sat(nrm(spd(x, r)), k), 90), 5000), 0.6, 0.1, lo=150, hi=4000)
def lowswell(dur=3.6, pk=3.0, seed=21):
    """低沉的魔法湧起：粉紅噪音的低通慢慢打開（70 → 650 Hz）＋ D 的空心五度低音（73／110 Hz），越來越大聲，到 pk 秒頂點後收掉；沒有高音"""
    t = np.arange(int(dur * SR)) / SR
    env = np.where(t < pk, (t / pk) ** 2.2, np.exp(-(t - pk) * 5.0))
    air = nrm(sweep_filter(noise(dur, 'pink', seed), 70, 650))
    wob = 1 + 0.12 * np.sin(2 * np.pi * 4.2 * t)                          # 一點點脈動
    drone = sat(0.6 * np.sin(2 * np.pi * 73.4 * t) + 0.4 * np.sin(2 * np.pi * 110.0 * t + 1.0), 1.6)
    return nrm(fade((air + 0.5 * lp(drone, 600)) * env * wob, 0.01, 0.05))
def tame(x, db=6):
    """很尖的敲擊（紙牌拍下去）先把峰值削掉 db 分貝，響度對齊時才不會因為峰值限制變得太小聲、變體之間差太多"""
    return limit(nrm(x, 1.0), 10 ** (-db / 20))
def dust(dur=0.5, lo=350, hi=2600, n=90, seed=0):
    """魔法的細碎沙沙聲：很多 4～12 毫秒的帶通噪音顆粒，越來越稀、越來越小聲 —— 沒有音高（不是鈴聲的閃亮）"""
    rng = np.random.default_rng(seed); out = np.zeros(int(dur * SR))
    src = bp(noise(dur + 0.05, 'white', seed + 1), lo, hi, 2)
    for _ in range(n):
        u = rng.random() ** 1.8; i = int(u * (len(out) - 1)); L = int(rng.uniform(0.004, 0.012) * SR)
        if i + L >= len(out): continue
        out[i:i + L] += src[i:i + L] * np.hanning(L) * (1 - u) ** 1.5 * rng.uniform(0.3, 1.0)
    return nrm(out)

@rec('miser.drag', loop=True)   # 被鐵鍊拖過石板地：放慢的粗鐵鍊拖地＋身體和錢袋磨過石頭＋石頭摩擦的低頻＋袋裡的金幣偶爾晃一下（5 秒一圈）
def _():
    L, xf = 5.0, 0.4; n = int((L + xf) * SR)
    ch = lp(hp(spd(join(S('fs:486285', 7.15, 9.15), S('fs:486285', 3.15, 5.5), S('fs:486285', 0.05, 2.15)), 0.82), 120), 6500)
    body = lp(spd(tile(S('fs:481863', 0.1, 3.1), 2, 0.1), 0.85), 3800)
    grind = lp(S('fs:844329', 5.2, 11.2), 900)
    x = mix(ch[:n], (body[:n], 0, -3), (grind[:n], 0, -8), (lp(trim(S('kr:handleCoins')), 4500), 1.3, -14), (lp(trim(S('r80:item_coins_03')), 4500), 3.7, -16))
    return loopify(x[:n], xf)
@rec('miser.chain')   # 鐵鍊扣上鐵環、一下繃緊：很短的嘩啦聲接「鏗」一聲（鐵環的敲擊不要有鈴聲的餘音）＋低頻
def _():
    return [mix(lp(S('fs:405417', 0.45, 1.3), 7000), (lp(trim(S('bf:bfh1_metal_hit_02')), 5000), 0.12, -3), (thump(85, 40, 0.3), 0.12, -8)),
            mix(lp(spd(S('fs:733608', 7.12, 7.75), 0.85), 7000), (lp(trim(S('bf:bfh1_metal_hit_04')), 5000), 0.2, -3), (thump(80, 38, 0.3), 0.2, -8), (lp(trim(S('r80:chain_02')), 6000), 0.24, -8))]
@rec('scaffold.rise')   # 斷頭台從裂開的石板底下升起來：石板裂開、木樑擠出地面的磨擦和呻吟、三下木樑卡進定位的悶響（最後一下最重），底下墊著低沉的魔法湧起（約 3.9 秒）
def _():
    clunk = lambda k, f: mix(trim(S('wm:wood_slam_04')), (lp(trim(S('kim:impactWood_heavy_00%d' % k)), 3000), 0, -2), (thump(f, f * 0.46, 0.45), 0, -3), (lp(trim(S('bf:bfh1_rock_falling_05')), 4000), 0.04, -12))
    last = mix(lp(trim(S('fs:402465', 3.0, 3.9)), 4000), (trim(S('wm:wood_slam_04')), 0, -2), (thump(60, 28, 0.7), 0, -1), (lp(trim(S('bf:bfh1_rock_falling_03')), 4000), 0.03, -10))
    rumble = lp(fit(S('fs:222521', 0.2, 4.0), 3.8, 1.4), 2000)
    return fit(mix(lp(trim(S('bf:bfh1_rock_breaking_03')), 6000), (lp(fit(S('fs:521956', 0.0, 0.6), 0.6), 7000), 0.02, -4), (fade(rumble, 0.05), 0, -9),
                   (lp(trim(S('bf:bfh1_rock_falling_02')), 5000), 0.3, -8), (fade(lp(fit(S('fs:844329', 5.2, 8.6), 3.4, 0.8), 1800), 0.3), 0.35, -6),
                   (lp(fit(spd(S('fs:450381', 4.3, 5.45), 0.62), 1.85, 0.5), 2500), 0.5, -3), (clunk(1, 72), 1.25, -3),
                   (lp(fit(spd(S('fs:450381', 9.1, 10.7), 0.7), 2.2, 0.6), 2200), 1.6, -5), (lp(fit(spd(S('fs:590157', 0, 1.85), 0.6), 3.0, 0.8), 2500), 2.0, -8),
                   (clunk(3, 66), 2.35, -2), (last, 3.1, 1), (lowswell(3.9, 3.1), 0.1, -9)), 4.0, 0.5)
@rec('scaffold.lock')   # 木頭頸枷「砰」地闔上＋鐵門閂扣上的「喀」
def _():
    return [mix(lp(trim(S('fs:402465', 3.0, 3.9)), 6000), (trim(S('kim:impactWood_heavy_002')), 0, -5), (lp(trim(S('kr:metalLatch')), 6000), 0.17, -5), (thump(72, 34, 0.4), 0, -5)),
            mix(lp(trim(S('fs:873019')), 6000), (trim(S('wm:wood_slam_04')), 0, -3), (lp(trim(S('r80:lock_02')), 6000), 0.13, -4), (thump(70, 34, 0.4), 0, -5))]
@rec('card.draw')   # 從錢袋裡抽出紙牌：紙牌抽出來的唰聲＋袋裡金幣的沙沙聲＋麻布袋
def _():
    return [mix(lp(trim(S('kc:cards-pack-take-out-1')), 6500), (lp(trim(S('kr:handleCoins')), 4500), 0, -7), (lp(trim(S('kr:cloth2')), 5000), 0.02, -6)),
            mix(lp(trim(S('kc:cards-pack-take-out-2')), 6500), (lp(fit(S('fs:565700', 0.1, 0.8), 0.7), 4500), 0, -9), (lp(trim(S('kr:cloth3')), 5000), 0, -6))]
@rec('card.fan')   # 五張牌攤開成扇形
def _(): return [tame(lp(fit(trim(S('kc:card-fan-2', 0.3)), 0.95, 0.2), 7500), 7), lp(trim(S('kc:card-fan-1')), 7500)]
@rec('card.pick')   # 玩家點一張牌：單張牌滑出來
def _(): return [tame(lp(trim(S('kc:card-slide-%d' % k)), 7500), 5) for k in (7, 8, 6)]
@rec('card.flip')   # 翻牌：清脆的翻面＋一點中低頻、沒有音高的魔法沙沙聲和很輕的低頻（不要叮）
def _():
    out = []
    for i, flip in enumerate((lp(trim(S('fs:84322', 0.28, 0.9)), 8000), mix(lp(trim(S('kc:card-place-1')), 8000), (lp(trim(S('kc:card-slide-5')), 7000), 0, -4)),
                              mix(lp(fit(trim(S('kc:card-shove-2')), 0.3, 0.12), 8000), (lp(trim(S('kc:card-place-3')), 8000), 0.05, -2)))):
        out.append(mix(tame(flip, (2, 5, 4)[i]), (dust(0.55, seed=3 + i), 0.03, -12), (lp(thump(150, 90, 0.22, k=14, seed=i), 500), 0.02, -22)))
    return out
@rec('card.scatter')   # 一手牌撒落地面
def _(): return [tame(lp(fit(S('fs:767310', 4.05, 5.6), 1.55, 0.4), 8000), 8), tame(mix(lp(fit(S('fs:767310', 0.25, 1.3), 1.05, 0.3), 8000), (lp(trim(S('kc:card-shove-1')), 7000), 0, -8)), 5)]
@rec('blade.raise')   # 鐵鍊繞過滑輪、棘輪一格一格把刀拉上去，木架吱嘎，到頂「喀」一聲卡住（約 2.7 秒）
def _():
    ratchet = fit(lp(S('fs:870838', 1.1, 3.7), 5000), 2.3, 0.25)
    chain = lp(spd(S('fs:386174', 0.05, 1.45), 0.8), 6000)
    catch = mix(lp(trim(S('kr:metalLatch')), 6000), (lp(trim(S('bf:bfh1_metal_hit_04')), 5000), 0, -4))
    return fit(mix(ratchet, (chain, 0.1, -3), (lp(S('fs:167916', 0.08, 1.75), 6000), 0.3, -8), (lp(fit(spd(S('fs:450381', 9.1, 10.4), 0.6), 2.2, 0.6), 1800), 0, -10),
                   (catch, 2.35, 0), (thump(85, 40, 0.3), 2.35, -6)), 2.8, 0.3)
@rec('blade.drop')   # 刀落下：越來越快的呼嘯＋刀在木槽裡的嘎啦聲（0.4 秒，最後一刻切掉，接 blade.chop）
def _():
    out = []
    for x in (S('fs:669293', 0.1, 0.5), S('fs:669294', 50.95, 51.36)):
        y = mix(lp(x, 7000), (lp(hp(S('fs:486285', 7.3, 7.72), 300), 6000), 0, -8), (lp(fit(S('fs:877978', 0.07, 0.45), 0.38), 6000), 0, -8))[:int(0.4 * SR)]
        out.append(fade(y * np.linspace(0.25, 1, len(y)) ** 1.5, 0.003, 0.006))
    return out
@rec('blade.chop')   # 重刀砍進木頭：低沉的一記悶擊＋木頭裂開＋一點庭院的殘響
def _():
    return [verb(lp(mix(trim(S('fs:454381', 0.15, 1.2)), (trim(S('fs:207397', 0.35, 1.17)), 0, -4), (thump(62, 28, 0.8), 0, -2),
                        (lp(trim(S('bf:bfh1_wood_breaking_02')), 5000), 0.01, -9), (lp(trim(S('kr:chop')), 4000), 0, -8)), 7000), 1.0, 0.12),
            verb(lp(mix(trim(S('fs:669293', 0.52, 1.2)), (trim(S('fs:454381', 3.45, 4.3)), 0, -3), (thump(58, 27, 0.8), 0, -2),
                        (lp(trim(S('bf:bfh1_wood_breaking_04')), 5000), 0.01, -9)), 7000), 1.0, 0.12)]
@rec('miser.laugh')   # 貪心、沙啞的老哥布林竊笑（嘿嘿嘿）
def _():
    out = []
    for a, b in ((0.95, 2.3), (3.72, 5.62), (6.6, 8.3)):
        x = fit(S('fs:545479', a, b), b - a, 0.12)
        out.append(_gob(mix(x, (lp(x, 600, 4), 0, 6)), 0.82))           # 600 Hz 以下推 6 dB：胸腔的厚度，不要尖細
    return out
@rec('miser.no')   # 不甘願地哼哼唧唧「不、不」
def _(): return [_gob(trim(S('fs:643892', 0.5, 1.5)), 1.08), _gob(fit(S('fs:801386', 0.55, 1.55), 1.0, 0.15), 1.0), _gob(fit(S('fs:558600', 0.15, 1.5), 1.35, 0.15), 1.08)]
@rec('miser.gasp')   # 嚇一跳倒抽一口氣
def _(): return [_gob(trim(S('fs:344415')), 0.92), _gob(trim(S('fs:344416')), 0.9), _gob(trim(S('fs:509880')), 0.92)]
@rec('die.miser')   # 死前的哥布林慘叫（放慢、沙啞）＋錢袋掉地、金幣嘩啦灑出來（悶一點，不要亮片感）
def _():
    coins = lambda d: mix(lp(fit(S('r80:item_coins_04', 0.05, 1.4), 1.35, 0.5), 6000), (lp(trim(S('fs:485776', 0.19)), 6000), 0, -2))
    return [mix(_gob(fit(S('fs:442816', 0, 1.6), 1.6, 0.3), 0.92, 1.4), (coins(0), 0.35, -5), (thump(70, 32, 0.4), 0.35, -10)),
            mix(_gob(fit(S('fs:442816', 0.15, 1.4), 1.25, 0.3), 0.86, 1.4), (coins(1), 0.3, -5), (thump(66, 30, 0.4), 0.3, -10))]
@rec('act.miser')   # 平常的動作（一）：把錢袋往上一顛 —— 沉甸甸的錢袋悶響＋金幣擠在一起（短，低通，不要清脆的叮叮）
def _():
    return [lp(fit(S('fs:485773', 0.45, 1.23), 0.78), 6000),
            mix(lp(fit(S('fs:485776', 0.19, 0.75), 0.56), 6000), (lp(trim(S('kr:handleCoins2')), 5000), 0.05, -5), (lp(trim(S('fs:565699', 0.6)), 5000), 0.02, -10))]
@rec('act.miser.shake')   # 平常的動作（二）：左右晃錢袋，金幣嘩啦嘩啦（約 1 秒）
def _():
    return [mix(lp(fit(S('fs:565700', 0.09, 1.19), 1.1, 0.3), 6000), (lp(trim(S('r80:item_coins_02')), 5000), 0.1, -8)),
            mix(lp(trim(S('kr:handleCoins')), 6000), (lp(fit(S('fs:565700', 0.4, 1.19), 0.79, 0.25), 6000), 0.05, -4))]

# ====================================================================
# 響度（BS.1770 K 加權，最大瞬時 400 ms）、限制器、編碼
# ====================================================================
def kweight(x):
    f0, G, Q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    K = np.tan(np.pi * f0 / SR); Vh = 10 ** (G / 20); Vb = Vh ** 0.4996667741545416; a0 = 1 + K / Q + K * K
    b1 = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0]; a1 = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    f0, Q = 38.13547087602444, 0.5003270373238773; K = np.tan(np.pi * f0 / SR)
    b2 = [1, -2, 1]; a2 = [1, 2 * (K * K - 1) / (1 + K / Q + K * K), (1 - K / Q + K * K) / (1 + K / Q + K * K)]
    return signal.lfilter(b2, a2, signal.lfilter(b1, a1, x))

def mlufs(x, loop=False):
    y = kweight(np.concatenate([x, x]) if loop else x) ** 2
    n = int(0.4 * SR)
    if len(y) < n: y = np.pad(y, (0, n - len(y)))
    c = np.concatenate([[0], np.cumsum(y)]); ms = (c[n:] - c[:-n])[::480] / n
    return float(-0.691 + 10 * np.log10(ms.max() + 1e-20))

def limit(x, ceil):
    a = np.abs(x); r = np.minimum(1.0, ceil / np.maximum(a, 1e-12))
    w = int(0.003 * SR) | 1
    gg = uniform_filter1d(minimum_filter1d(r, size=2 * w + 1), size=w)
    return x * np.minimum(gg, r)

def finish(x, loop=False):
    x = np.asarray(x, dtype=np.float64)
    if loop: x = x - x.mean()
    else:
        x = hp(x, 25)
        e, n = envdb(x)
        on = np.where(e > -60)[0]
        if len(on): x = x[:min(len(x), (on[-1] + 1) * n + int(0.01 * SR))]
        x = fade(x, 0.0015, 0.012)
    gdb = TARGET - mlufs(x, loop)
    pk = 20 * np.log10(peak(x) + 1e-12)
    gdb = min(gdb, CEIL + MAXLIM - pk)                    # 峰值太突出（很短的敲擊聲）：寧可小聲一點，也不要壓扁
    x = limit(g(x, gdb), 10 ** (CEIL / 20))
    return x

def mp3(x):
    pcm = x.astype('<f4').tobytes()
    return subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-ar', '44100', '-c:a', 'libmp3lame', '-q:a', '5', '-f', 'mp3', '-'],
                          input=pcm, capture_output=True, check=True).stdout

def cue_assets():
    """js/sfx.js 混音表裡用到的素材名稱（a 或事件本身）"""
    s = open(os.path.join(ROOT, 'js', 'sfx.js'), encoding='utf8').read()
    out = set()
    for names, body in re.findall(r"cue\('([^']+)',\s*\{([^}]*)\}", s):
        m = re.search(r"\ba:\s*'([^']+)'", body)
        for n in names.split(' '): out.add(m.group(1) if m else n)
    return out

def build(only):
    os.makedirs(OUTD, exist_ok=True)
    need = cue_assets()
    missing = sorted(need - set(R))
    if missing: print('!! 混音表要用、但沒有配方：', ', '.join(missing))
    extra = sorted(set(R) - need)
    if extra: print('-- 有配方、混音表沒用到（照樣打包）：', ', '.join(extra))
    meta_p = os.path.join(OUTD, 'build.json')
    old = json.load(open(meta_p, encoding='utf8')) if os.path.exists(meta_p) else {}
    meta, sources = {}, {}
    for name in sorted(R):
        if only and name not in only and name in old:
            meta[name] = old[name]; continue
        USED.clear()
        v = R[name]()
        v = v if isinstance(v, list) else [v]
        loop = name in LOOPS
        items = []
        for i, x in enumerate(v):
            y = finish(x, loop)
            key = 'sfx/%s/%d' % (name, i)
            if loop:
                L = len(y) / SR; p = int(LOOP_PAD * SR)
                y = np.concatenate([y[-p:], y, y[:p]])
                key += '@%.4f,%.4f' % (LOOP_PAD, LOOP_PAD + L)
            b = mp3(y)
            fn = '%s_%d.mp3' % (name, i)
            open(os.path.join(OUTD, fn), 'wb').write(b)
            items.append({'key': key, 'file': fn, 'dur': round(len(y) / SR, 3), 'bytes': len(b),
                          'mlufs': round(mlufs(y), 1), 'peak': round(20 * np.log10(peak(y) + 1e-12), 1)})
        meta[name] = {'loop': loop, 'v': items, 'src': sorted(USED)}
        print('%-16s %s' % (name, '  '.join('%.2fs M%.1f pk%.1f %dKB' % (it['dur'], it['mlufs'], it['peak'], it['bytes'] // 1024) for it in items)))
    json.dump(meta, open(meta_p, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    # 打包
    out = ['/* 自動產生（tools/sfx_build.py）：CC0 音效，剪輯混音後轉成 mp3、base64 內嵌。出處見 README「音效」 */', '(function (A) {']
    total = 0
    for name in sorted(meta):
        for it in meta[name]['v']:
            b = open(os.path.join(OUTD, it['file']), 'rb').read(); total += len(b)
            out.append('A["%s"] = "data:audio/mpeg;base64,%s";' % (it['key'], base64.b64encode(b).decode()))
    out.append('})(window.ASSETS = window.ASSETS || {});')
    s = '\n'.join(out) + '\n'
    open(PACK, 'w', encoding='utf8', newline='\n').write(s)
    # 出處（README 用）
    used = sorted({r for m in meta.values() for r in m['src']})
    json.dump({'freesound': {i: FS.get(i, ('?', '?', '?'))[:2] for i in sorted({r[3:] for r in used if r.startswith('fs:')}, key=int)},
               'packs': sorted({r.split(':')[0] for r in used if not r.startswith('fs:')})},
              open(os.path.join(OUTD, 'sources.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    nv = sum(len(m['v']) for m in meta.values())
    print('\n%d 個素材、%d 個變體；mp3 共 %.0f KB，pack_sfx.js %.0f KB（%d 位元組）' % (len(meta), nv, total / 1024, len(s.encode()) / 1024, len(s.encode())))

if __name__ == '__main__':
    if hasattr(sys.stdout, 'reconfigure'): sys.stdout.reconfigure(encoding='utf-8')
    args = sys.argv[1:]
    if '--fetch' in args: fetch(); sys.exit(0)
    build(set(args))
