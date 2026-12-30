#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""胖小丑 BOSS「紅心豪賭」的音效：CC0 素材 → 剪輯、疊層、響度對齊 → assets/pack_sfx_clown.js

  python tools/sfx_clown.py --fetch         下載原始素材到 tools/raw/sfx_clown（已經有的跳過；沿用 tools/raw/sfx 的部分要先跑過 sfx_build.py --fetch）
  python tools/sfx_clown.py                 全部重做；試聽檔在 tools/raw/sfx_clown_out/
  python tools/sfx_clown.py dart.thunk      只重做這幾個（其他沿用上次的結果）
  python tools/sfx_clown.py --music saloon  換一首酒館音樂（MUSIC 裡的代號），再打包

素材的剪輯、疊層、響度、循環、mp3 的規則都沿用 tools/sfx_build.py（同一套函式），只是另外打成一包，所以不用動到 pack_sfx.js。
素材全部是 CC0；出處在 README 的「音效」一節，也會寫到 tools/raw/sfx_clown_out/sources.json。
開發時可以用環境變數 SFX_ROOT（專案位置）、SFX_RAW、SFX_OUT、SFX_PACK 指到別的地方。
"""
import os, sys, json, re, base64, time
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('SFX_ROOT') or os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import numpy as np
from scipy import signal
import sfx_build as B
from sfx_build import (SR, S, E, trim, fade, fit, g, spd, hp, lp, bp, rev, sat, verb, mix, tail, tile, loopify, noise, thump, sweep_filter, nrm,
                       join, bend, tame, dust, damp, swl, peak, limit, finish, mlufs, mp3, LOOP_PAD, _gold, _bdrum, _timp, _coins)

RAW = os.environ.get('SFX_RAW') or os.path.join(HERE, 'raw', 'sfx_clown')
OUTD = os.environ.get('SFX_OUT') or os.path.join(HERE, 'raw', 'sfx_clown_out')
PACK = os.environ.get('SFX_PACK') or os.path.join(ROOT, 'assets', 'pack_sfx_clown.js')

# ====================================================================
# 素材來源（Freesound 都是 Creative Commons 0；編號、作者、標題、預覽檔）
# ====================================================================
FS_LIST = '''
113750	xdrav	rotary_switches_boiler_room.WAV	https://cdn.freesound.org/previews/113/113750_1965075-hq.ogg
124996	phmiller42	aww.wav	https://cdn.freesound.org/previews/124/124996_687791-hq.ogg
137148	chaosportal	Triple Finger Snap	https://cdn.freesound.org/previews/137/137148_880637-hq.ogg
170777	esperar	hmmm question 2.wav	https://cdn.freesound.org/previews/170/170777_377731-hq.ogg
171942	esperar	surprise_gasps.wav	https://cdn.freesound.org/previews/171/171942_377731-hq.ogg
179312	simonjeffery13	snort.WAV	https://cdn.freesound.org/previews/179/179312_1326393-hq.ogg
235474	jcdecha	Single_Jingle_Bell_quick.wav	https://cdn.freesound.org/previews/235/235474_3843719-hq.ogg
254884	jmayoff	Man sneezing	https://cdn.freesound.org/previews/254/254884_233371-hq.ogg
264377	HowardV	small crowd cheering	https://cdn.freesound.org/previews/264/264377_1654262-hq.ogg
264499	noah0189	Crowd Ooohs and Ahhhs in Excitement	https://cdn.freesound.org/previews/264/264499_3890365-hq.ogg
321129	dleigh	arrow hitting target.wav	https://cdn.freesound.org/previews/321/321129_3853968-hq.ogg
324898	deleted_user_2104797	Crowd shock.wav	https://cdn.freesound.org/previews/324/324898_2104797-hq.ogg
325195	EpicWizard	Drinking Glasses contact (Clink)	https://cdn.freesound.org/previews/325/325195_2291325-hq.ogg
326313	ivolipa	Tavern_Ambience_Inside_Laughter.WAV	https://cdn.freesound.org/previews/326/326313_3474310-hq.ogg
367232	rLess	aggressive bag-rummage.WAV	https://cdn.freesound.org/previews/367/367232_6748066-hq.ogg
380101	sqeeeek	Chuckles_man_grinning_sqeeek.wav	https://cdn.freesound.org/previews/380/380101_4277312-hq.ogg
383207	Kinoton	Sitcom Laughter 9x, Small Audience	https://cdn.freesound.org/previews/383/383207_2247456-hq.ogg
383785	deleted_user_7146007	Man Sneezing Sneeze	https://cdn.freesound.org/previews/383/383785_7146007-hq.ogg
383786	deleted_user_7146007	Man Sneezing Sneeze 2	https://cdn.freesound.org/previews/383/383786_7146007-hq.ogg
384701	bassmosphere	Relay and loud click	https://cdn.freesound.org/previews/384/384701_1067129-hq.ogg
393402	Stevedrums	Group_Yay_Cheer.wav	https://cdn.freesound.org/previews/393/393402_36872-hq.ogg
394231	daalvinz	Hmm reflexion male voice thinking	https://cdn.freesound.org/previews/394/394231_1847127-hq.ogg
414767	samarobryn	Crackling Fire	https://cdn.freesound.org/previews/414/414767_4955305-hq.ogg
418417	wormer2	Water splash, emptying a bucket 9	https://cdn.freesound.org/previews/418/418417_2383863-hq.ogg
423778	SomeoneCool15	Rubber ball bouncing.mp3	https://cdn.freesound.org/previews/423/423778_8326967-hq.ogg
428149	vdublin	Saloon piano, honky tonk	https://cdn.freesound.org/previews/428/428149_4810077-hq.ogg
429695	Ko0kix	Bag_leather.wav	https://cdn.freesound.org/previews/429/429695_1059195-hq.ogg
435534	vintage2005	Leather bag being dropped and picked up	https://cdn.freesound.org/previews/435/435534_4807538-hq.ogg
438805	craigsmith	G51-06-Leon Errol Laugh.wav	https://cdn.freesound.org/previews/438/438805_2524442-hq.ogg
439258	dreamstobecome	gasps small crowd.wav	https://cdn.freesound.org/previews/439/439258_7758073-hq.ogg
445975	Breviceps	Sniffing / Snuffle / Nose sound	https://cdn.freesound.org/previews/445/445975_9159316-hq.ogg
451659	steffcaffrey	Giant Beer Glass	https://cdn.freesound.org/previews/451/451659_1844073-hq.ogg
468898	unfa	woohoo	https://cdn.freesound.org/previews/468/468898_1038806-hq.ogg
480806	craigsmith	R15-82-Men Laughing Heartily.wav	https://cdn.freesound.org/previews/480/480806_2524442-hq.ogg
481735	craigsmith	R15-32-Man Laughing Heartily.wav	https://cdn.freesound.org/previews/481/481735_2524442-hq.ogg
501015	Crinkem	Leather Stress 1 (Short)	https://cdn.freesound.org/previews/501/501015_3544425-hq.ogg
516076	Breviceps	Pirate band performs "Drunken Sailor"	https://cdn.freesound.org/previews/516/516076_9159316-hq.ogg
520931	code_box	Rogue Strings Rag	https://cdn.freesound.org/previews/520/520931_10962806-hq.ogg
521706	mixmasterdylan	Rubber chicken	https://cdn.freesound.org/previews/521/521706_11550355-hq.ogg
527737	khenshom	Angry frustrated and disappointed - Male - Various Sounds.wav	https://cdn.freesound.org/previews/527/527737_6652872-hq.ogg
534956	JoeDinesSound	ARROW_WOOD_IMPACT_SINGLE_ARCHERY_01	https://cdn.freesound.org/previews/534/534956_579267-hq.ogg
540132	aidansamuel	Darts.wav	https://cdn.freesound.org/previews/540/540132_10965608-hq.ogg
543641	se2001	Funny Boing	https://cdn.freesound.org/previews/543/543641_8472935-hq.ogg
593147	21100375	Walking In Flip Flops.wav	https://cdn.freesound.org/previews/593/593147_13371625-hq.ogg
611480	cchenail	Male Laugh	https://cdn.freesound.org/previews/611/611480_7864610-hq.ogg
619007	mrrap4food	crowd `oh - - disappointed.mp3	https://cdn.freesound.org/previews/619/619007_781461-hq.ogg
635110	RadioCounseling	Crowd gasp.wav	https://cdn.freesound.org/previews/635/635110_13862996-hq.ogg
635375	daddy_z	beer mugs	https://cdn.freesound.org/previews/635/635375_2345688-hq.ogg
643669	SnowFightStudios	Man sobbing, crying, or whimpering.mp3	https://cdn.freesound.org/previews/643/643669_12064174-hq.ogg
655040	juanstrydom2002	Beach Ball Bouncing.wav	https://cdn.freesound.org/previews/655/655040_14379945-hq.ogg
661686	Dokuta_Gerovv	Ambience_Bar_No_Music.wav	https://cdn.freesound.org/previews/661/661686_11310256-hq.ogg
674300	TheEndOfACycle	Snapping Fingers 03	https://cdn.freesound.org/previews/674/674300_3130497-hq.ogg
680135	DeqstersLab	Grunting effort pushing something.wav	https://cdn.freesound.org/previews/680/680135_189858-hq.ogg
691327	Wastefield	Single jingle bells shaking 045 - Weak - Smooth 10	https://cdn.freesound.org/previews/691/691327_15046244-hq.ogg
693938	tadiyan	man laugh.wav	https://cdn.freesound.org/previews/693/693938_7369543-hq.ogg
701175	connerdrake98	sh sound effect (voice shh)	https://cdn.freesound.org/previews/701/701175_14688220-hq.ogg
703511	JfishSoM	Splash Recording 1.m4a	https://cdn.freesound.org/previews/703/703511_15240916-hq.ogg
714591	Potapooo	A_Character_Effort09	https://cdn.freesound.org/previews/714/714591_14973167-hq.ogg
733736	chungus43A	50Hz  electrical mains hum	https://cdn.freesound.org/previews/733/733736_12024110-hq.ogg
737534	Nalgotico	Knife getting stuck on wood	https://cdn.freesound.org/previews/737/737534_14466598-hq.ogg
738610	ideaph	Rubber chicken	https://cdn.freesound.org/previews/738/738610_1478305-hq.ogg
752709	Nox_Sound	Voice_Crowd_Small_Expression_Applause_Cheer_Stereo	https://cdn.freesound.org/previews/752/752709_9250976-hq.ogg
752711	Nox_Sound	Voice_Crowd_Small_Expression_Laugh_Stereo	https://cdn.freesound.org/previews/752/752711_9250976-hq.ogg
785689	emainta	Purse rummaging	https://cdn.freesound.org/previews/785/785689_8860118-hq.ogg
792080	Ultra-Edward	Dartsboard	https://cdn.freesound.org/previews/792/792080_16786392-hq.ogg
801291	Sadiquecat	Joyful - Wouhouh	https://cdn.freesound.org/previews/801/801291_5287430-hq.ogg
801292	Sadiquecat	Joyful - YAY	https://cdn.freesound.org/previews/801/801292_5287430-hq.ogg
863035	Robo9418	Small Audience Cheer	https://cdn.freesound.org/previews/863/863035_15176424-hq.ogg
870631	CHallSmith	Group Groan 2	https://cdn.freesound.org/previews/870/870631_18412227-hq.ogg
882279	Qvantor	Rubber Band Twang	https://cdn.freesound.org/previews/882/882279_19512113-hq.ogg
'''
NEW = {}
for _l in FS_LIST.strip().splitlines():
    if '\t' in _l:
        _i, _u, _t, _p = _l.split('\t'); NEW[_i] = (_u, _t, _p); B.FS[_i] = (_u, _t, _p)
# OpenGameArt 的整首音樂（都標 CC0；沒有打包，換曲時才用得到）
OGA = {'minisaloon': ('Zane Little Music', 'Miniature Saloon', 'https://opengameart.org/content/miniature-saloon', 'wav'),
       'oldtower': ('RandomMind', 'Medieval: The Old Tower Inn', 'https://opengameart.org/content/medieval-the-old-tower-inn', 'wav'),
       'accordion': ('Spring Spring', 'The Accordion Sample', 'https://opengameart.org/content/the-accordion-sample', 'ogg')}

_path = B.path
def path(ref):
    k, n = ref.split(':', 1)
    if k == 'fs':
        p = os.path.join(RAW, 'fs', n + '.ogg')
        if os.path.exists(p): return p
    if k == 'og': return os.path.join(RAW, 'oga', n, n + '.' + OGA[n][3])
    return _path(ref)
B.path = path

def fetch():
    os.makedirs(os.path.join(RAW, 'fs'), exist_ok=True)
    for i, (u, t, p) in NEW.items():
        f = os.path.join(RAW, 'fs', i + '.ogg')
        if os.path.exists(f): continue
        print('freesound', i, t); open(f, 'wb').write(B.http(p)); time.sleep(1)
    for k, (a, t, page, ext) in OGA.items():
        if not os.path.exists(path('og:' + k)): print('請到', page, '下載', t, '放在', path('og:' + k))

R, LOOPS, NOTE = {}, set(), {}
def rec(name, note, loop=False):
    def deco(f):
        R[name] = f; NOTE[name] = note
        if loop: LOOPS.add(name)
        return f
    return deco

# ====================================================================
# 共用的聲音零件
# ====================================================================
def eq(x, lo, hi, db):
    """把 lo～hi 這一段推（或壓）db 分貝"""
    y = bp(x, lo, hi, 1)
    return x + y * (10 ** (db / 20) - 1)
def fat(x, r=0.75, chest=6, top=4800, k=1.5, room=0.07, near=6):
    """小丑的嗓子：放慢降調（體型變大）、推胸腔 110～380 Hz、一點飽和、收掉 4.8 kHz 以上，加一點點房間。
    笑聲來自好幾段不同的錄音，全部過這一道，聽起來才是同一個胖子"""
    x = hp(nrm(spd(trim(x, head=-19, pre=0.012), r)), 70)                                                 # 從出聲那一刻開始，不然動作對不上
    x = eq(eq(x, 110, 380, chest), 600, 2200, near)                                                       # near：咬字的那一段推回來，手機喇叭才聽得到
    return verb(lp(sat(nrm(x), k), top), 0.5, room, lo=160, hi=3500)
def _saw(f, dur, n=40, top=3200, seed=0):
    """鋸齒波（一根一根泛音加起來，沒有折疊失真）；f 可以是常數或跟長度一樣的陣列"""
    N = int(dur * SR); f = np.broadcast_to(np.asarray(f, dtype=float), (N,)); ph = 2 * np.pi * np.cumsum(f) / SR; rng = np.random.default_rng(seed); y = np.zeros(N)
    for h in range(1, n + 1):
        if h * f.min() > top: break
        y += np.sin(h * ph + rng.random() * 0.4) / h * (h * f < top)
    return y
def bass(f, dur, cut0=1600, cut1=180, k=6.0, det=0.006, sub=0.7, drive=1.8, seed=0):
    """電子機台的合成器低音：兩把微微走音的鋸齒波＋一個八度下的正弦，低通很快關起來 —— 一記悶而厚的「嗡」，音高固定、不成旋律"""
    N = int(dur * SR); t = np.arange(N) / SR
    x = _saw(f * (1 - det), dur, seed=seed) + _saw(f * (1 + det), dur, seed=seed + 1)
    x = sweep_filter(x, cut0, cut1) + sub * np.sin(2 * np.pi * f / 2 * t) * (1 if f > 90 else 0) + sub * np.sin(2 * np.pi * f * t)
    return nrm(fade(sat(nrm(x) * np.exp(-t * k), drive), 0.003, min(0.08, dur * 0.3)))
def hum(dur, buzz=0.35, seed=3):
    """通電的嗡鳴：真的 50 Hz 變壓器哼聲（低通），加上跟著市電一明一暗的電流沙沙聲（200～1600 Hz，沒有音高）"""
    N = int(dur * SR); t = np.arange(N) / SR
    h = tile(S('fs:733736', 0.3, 5.0), 1 + int(dur / 4.5), 0.2)[:N]
    z = nrm(bp(noise(dur, 'white', seed), 220, 1600)) * np.clip(np.sin(2 * np.pi * 50 * t) ** 2 * 1.6 - 0.5, 0, 1)
    return nrm(lp(h, 900) + buzz * z)
def pulses(times, lo=260, hi=1500, w=0.02, seed=5):
    """電子脈衝：很短的帶通噪音「嗒嗒嗒」（沒有音高）。times = [(秒, dB), …]"""
    out = np.zeros(int((max(t for t, d in times) + 0.12) * SR)); src = nrm(bp(noise(2.0, 'white', seed), lo, hi))
    n = int(0.05 * SR); e = np.exp(-np.arange(n) / SR / w * 2.2); e[:24] *= np.linspace(0, 1, 24); rng = np.random.default_rng(seed)
    for t, d in times:
        i = int(t * SR); a = int(rng.integers(0, len(src) - n)); out[i:i + n] += g(src[a:a + n] * e, d)
    return nrm(out)
def relay(i=0, r=0.8, top=4200):
    """機台裡的繼電器／電磁鐵「喀」一聲（真的旋鈕開關、真的彈珠台敲擊器）"""
    a, b, ref = ((3.80, 4.05, 'fs:113750'), (1.0, 1.16, 'fs:113750'), (0.03, 0.24, 'fs:384701'), (0.245, 0.45, 'fs:384701'))[i % 4]
    return lp(fit(trim(spd(S(ref, a, b), r), head=-16), 0.26, 0.12), top)
def body(f0, f1, d, k=None, top=900, seed=0): return lp(sat(thump(f0, f1, d, k=k, seed=seed), 2.2), top)
def hit_at(ref, t, d=0.3, o=None, pre=0.004): return fit(trim(S(ref, max(0, t), t + d + 0.05), head=-14, pre=pre), d, o or d * 0.6)
def pat(*a): return mix(*a)

# ====================================================================
# 小丑：大胸腔的胖子
# ====================================================================
L1, L2, L3 = 'fs:611480', 'fs:438805', 'fs:481735'
@rec('clown.laugh', '捧腹大笑（三段：悶在肚子裡的呵呵呵、老派的仰頭大笑、停不下來的哈哈哈）')
def _():
    return [fat(fit(S(L1, 9.42, 11.2), 1.78, 0.3), 0.70), fat(fit(S(L2, 5.1, 7.42), 2.32, 0.4), 0.72, chest=9, top=4200), fat(fit(S(L3, 4.0, 6.1), 2.1, 0.5), 0.72, chest=9, top=4200)]
@rec('clown.giggle', '壓低聲音的賊笑「嘿、嘿嘿」')
def _():
    return [fat(fit(join(S('fs:693938', 4.33, 4.80), S('fs:693938', 1.10, 1.42), xf=0.03), 0.85, 0.12), 0.84, chest=4), fat(fit(S('fs:380101', 2.62, 3.65), 1.03, 0.2), 0.74, chest=8, top=4200),
            fat(fit(S(L1, 15.1, 16.35), 1.25, 0.3), 0.76, chest=5)]
@rec('clown.hmm', '鼻音「嗯～？」（上揚的疑問、沉思的一聲、短短的）')
def _():
    n = lambda x, r: fat(eq(x, 700, 1300, 5), r, chest=3, top=3600)
    return [n(fit(S('fs:170777', 3.6, 4.6), 1.0, 0.12), 0.84), n(fit(S('fs:394231', 0.56, 1.75), 1.0, 0.3), 0.92), n(fit(S('fs:170777', 5.05, 5.75), 0.7, 0.1), 0.80)]
@rec('clown.gasp', '嚇一跳倒抽一口氣「呵！」')
def _(): return [fat(trim(S('fs:171942', a, b)), r, chest=4, top=5200) for a, b, r in ((9.2, 9.75, 0.72), (3.75, 4.3, 0.68), (1.4, 1.85, 0.74))]
@rec('clown.sniff', '打噴嚏前：吸鼻子、「啊……啊……」（約 0.75 秒，剛好接 clown.sneeze）')
def _():
    snf = lambda r: lp(hp(spd(fit(S('fs:445975', 0.0, 0.42), 0.42, 0.15), r), 160), 4200)
    ah = lambda a, b, r: fat(trim(S('fs:171942', a, b)), r, chest=4, top=4500)
    return [mix((snf(0.95), 0, -5), (ah(12.6, 13.05, 0.80), 0.30, -3)), mix((lp(hp(spd(fit(S('fs:179312', 1.15, 1.62), 0.47, 0.1), 0.95), 140), 4000), 0, -4), (ah(6.3, 6.75, 0.70), 0.36, -3))]
@rec('clown.sneeze', '超大的噴嚏（一開始就爆出來，配合 at.burst）：人聲＋一大口氣＋胸腔的悶震')
def _():
    air = lambda d, s: nrm(sweep_filter(noise(d, 'pink', s), 3600, 500)) * np.exp(-np.arange(int(d * SR)) / SR * 5.5)
    return [mix(fat(fit(S('fs:383786', 1.49, 1.98), 0.49, 0.12), 0.72, chest=6, top=5200, room=0.14), (air(0.8, 4), 0.17, 0), (body(130, 55, 0.35), 0.2, -8)),
            mix(fat(fit(S('fs:254884', 1.29, 1.95), 0.66, 0.2), 0.78, chest=8, top=5000, room=0.14), (air(0.8, 6), 0.02, -3), (body(120, 50, 0.4), 0.02, -7)),
            mix(fat(fit(S('fs:383785', 1.0, 1.62), 0.62, 0.15), 0.66, chest=8, top=4800, room=0.14), (air(0.7, 8), 0.1, -3), (body(125, 52, 0.35), 0.1, -8))]
@rec('clown.grunt', '用力「嗯！」「呃！」（彎腰、頂肚子、爬起來）')
def _(): return [fat(trim(S('fs:680135', a, b)), r, chest=6, top=4200) for a, b, r in ((2.74, 3.2, 0.88), (0.70, 1.08, 0.70), (0.0, 0.32, 0.76))] + [fat(fit(S('fs:714591', 0.05, 0.5), 0.45, 0.2), 0.70, top=4000)]
def _wob(dur, f0, f1, rate, depth, k):
    """果凍一樣的肚子：低頻的音高一上一下、越彈越小"""
    N = int(dur * SR); t = np.arange(N) / SR; f = (f1 + (f0 - f1) * np.exp(-t * 7)) * (1 + depth * np.exp(-t * 3.0) * np.sin(2 * np.pi * rate * t))
    ph = 2 * np.pi * np.cumsum(f) / SR; y = np.sin(ph) + 0.45 * np.sin(2 * ph + 0.5) + 0.22 * np.sin(3 * ph) + 0.1 * np.sin(5 * ph)
    return nrm(fade(sat(y * np.exp(-t * k), 1.6), 0.003, 0.08))
@rec('clown.boing', '肚子把東西彈出去：低沉有彈性的「嗡～～」（不是尖尖的彈簧）')
def _():
    out = []
    for i, (r, f0, f1) in enumerate(((0.52, 175, 92), (0.46, 160, 84), (0.58, 190, 100))):
        jaw = lp(hp(fit(spd(S('fs:543641', 0.13, 0.92), r), 0.95, 0.5), 80), 2200)                     # 嘴巴做的 boing 放慢一半：低低的「蹦嗡嗡」
        band = lp(fit(spd(S('fs:882279', 0, 0.6), 0.55), 0.7, 0.4), 1500)
        out.append(mix(_wob(0.95, f0, f1, 8.5 - i * 0.7, 0.16, 4.6), (jaw, 0.01, -1), (band, 0, -9), (body(170, 80, 0.12), 0, -4), (lp(hit_at('fs:423778', (0.83, 2.36, 3.86)[i], 0.3), 1800), 0, -6)))
    return out
@rec('clown.bonk', '雜耍球砸在頭上「咚」：空心、好笑、不痛的悶響')
def _():
    return [mix(lp(hit_at('fs:423778', t, 0.3, 0.2), 2600), (body(330, 230, 0.13, k=24, top=2000, seed=i), 0, -3), (lp(trim(S('kim:impactWood_medium_00%d' % i)), 2600), 0, -5),
                (lp(hit_at('fs:655040', q, 0.2, 0.14), 2400), 0, -9), (_wob(0.32, 420, 330, 14, 0.05, 13), 0.012, -11)) for i, (t, q) in enumerate(((0.03, 0.42), (1.56, 1.10), (3.10, 1.78), (4.62, 4.12)))]
@rec('clown.catch', '雜耍接球：球落進手套「啪」（很小聲、每拍都不太一樣）')
def _():
    return [lp(mix(fit(hit_at('fs:423778', t, 0.16, 0.1), 0.15, 0.09), (fit(trim(S('kr:cloth%d' % c)), 0.12, 0.07), 0, -10), (body(210, 130, 0.07, k=40, seed=i), 0, -9)), 2600)
            for i, (t, c) in enumerate(((2.36, 1), (3.86, 2), (5.33, 3), (0.83, 4)))]
@rec('clown.step', '大皮鞋：「啪」落地、鞋底「嗒」拍下去，加上這個體重的悶響')
def _():
    out = []
    for i, (a, b) in enumerate(((0.72, 7.02), (4.48, 10.28), (7.02, 11.08), (10.28, 0.72))):
        slap = lambda t, d: lp(hp(hit_at('fs:593147', t, d, d * 0.7), 130), 3200)
        out.append(mix((spd(slap(a, 0.12), 0.62), 0, -2), (spd(slap(b, 0.10), 0.72), 0.075 + 0.008 * i, -5), (body(125, 62, 0.17, k=22, seed=i), 0, -3),
                       (lp(trim(S('kim:impactSoft_heavy_00%d' % i)), 1400), 0, -5), (lp(fit(trim(S('kr:handleSmallLeather')), 0.2, 0.1), 2200), 0.03, -14)))
    return out
@rec('clown.bell', '衣領、鞋尖的小鈴鐺輕輕晃一下（放慢、收掉高頻，只是一點點綴）')
def _(): return [lp(fit(spd(S('fs:691327', 0.04, 0.5), 0.78), 0.45, 0.3), 4500), lp(fit(spd(S('fs:235474', 5.12, 5.5), 0.80), 0.4, 0.25), 4000), lp(fit(spd(S('fs:235474', 1.98, 2.35), 0.76), 0.4, 0.25), 4000)]
@rec('clown.flop', '一屁股坐進金幣堆：大團的肉「噗通」、肚子晃一下、金幣被壓開')
def _():
    return [mix(lp(trim(S('kim:impactSoft_heavy_00%d' % a)), 2600), (body(95, 40, 0.5, k=9), 0, 0), (lp(trim(S('kr:dropLeather')), 2600), 0.01, -4), (lp(hit_at('fs:435534', q, 0.5), 2600), 0.0, -4),
                (_wob(0.6, 120, 78, 9, 0.14, 6), 0.05, -8), (_gold(fit(S('fs:485776', 0.19, 0.75), 0.56), 6, 4500), 0.03, -6), (_gold(fit(S('fs:395824', 0.45, 1.3), 0.85, 0.5), 5, 5000), 0.10, -10)) for a, q in ((1, 0.80), (3, 6.62))]
@rec('clown.snap', '戴著手套彈指「嗒」：有肉、有房間感')
def _(): return [verb(lp(mix(tame(eq(fit(trim(S('fs:137148', a, a + 0.22), head=-12), 0.2, 0.14), 700, 2200, 6), 8), (body(620, 420, 0.03, k=90, top=2600), 0, -15), (eq(lp(trim(S('fs:674300')), 5000), 700, 2200, 4), 0, -3)), 5500), 0.7, 0.2, hi=3500) for a in (0.02, 0.66, 1.37)]
@rec('clown.shush', '食指放嘴前「噓——」')
def _(): return [lp(hp(fit(spd(S('fs:701175', 0.02, 0.56), 0.72), 0.75, 0.3), 300), 4200), lp(hp(fit(spd(S('fs:701175', 0.02, 0.56), 0.60), 0.88, 0.35), 250), 3800)]
@rec('clown.cry', '哭喪著臉「嗚……」「噢……不」')
def _(): return [fat(fit(S('fs:643669', 4.06, 5.2), 1.14, 0.25), 0.86, chest=4), fat(fit(S('fs:527737', 25.95, 27.25), 1.3, 0.35), 0.90, chest=5), fat(fit(S('fs:643669', 2.55, 3.55), 1.0, 0.25), 0.84, chest=4)]
@rec('clown.yay', '得意地「耶～！」「嗚呼！」')
def _(): return [fat(fit(S('fs:801292', 0, 0.68), 0.68, 0.15), 0.86, chest=5, room=0.12), fat(fit(S('fs:801291', 0, 0.66), 0.66, 0.12), 0.56, chest=6, room=0.12)]
@rec('clown.whee', '被金幣沖走「喔嗚～～！」')
def _(): return [fat(fit(S('fs:468898', 0.09, 1.3), 1.21, 0.3), 0.62, chest=6, top=4200, room=0.14), fat(fit(S('fs:468898', 0.70, 1.62), 0.92, 0.3), 0.58, chest=6, top=4200, room=0.14)]
@rec('arrive.clown', '壓軸怪物進場：兩記大皮鞋、鈴鐺，接一串從肚子裡滾出來的笑')
def _():
    st = R['clown.step'](); bl = R['clown.bell']()
    return mix((st[0], 0, -2), (bl[0], 0.02, -12), (st[1], 0.42, 0), (bl[1], 0.44, -11), (body(80, 36, 0.5), 0.42, -4), (fat(fit(S(L1, 4.2, 5.7), 1.5, 0.3), 0.70, room=0.16), 0.72, 0))
@rec('act.clown', '平常的特殊動作：用力一聲「嘿！」接得意的悶笑，鈴鐺晃一下')
def _():
    gr = R['clown.grunt'](); bl = R['clown.bell']()
    return [mix((gr[2], 0, -3), (bl[0], 0.05, -13), (fat(fit(S(L1, 7.05, 8.2), 1.15, 0.3), 0.76), 0.45, 0)), mix((gr[0], 0, -3), (bl[2], 0.05, -13), (fat(fit(S('fs:693938', 4.33, 4.80), 0.47, 0.1), 0.80, chest=4), 0.55, 0))]
@rec('die.clown', '倒下（配合倒地動作）：抬頭看球「呵？！」→ 被砸完暈頭轉向「噢～～」一路往下掉，球一顆顆彈開')
def _():
    ball = lambda t: lp(hit_at('fs:423778', t, 0.22, 0.15), 2400)
    balls = lambda s: mix(*[(ball((0.03, 0.83, 1.56, 2.36, 3.1, 3.86, 4.62, 5.33)[(i + s) % 8]), q, -5 - (i % 5) * 1.6) for i, q in enumerate((0.0, 0.21, 0.36, 0.43, 0.62, 0.66, 0.80, 0.98, 1.05, 1.16, 1.32, 1.41, 1.55))])
    out = []
    for i, (gp, a, b, r0, r1) in enumerate(((0, 25.95, 27.25, 1.12, 0.74), (1, 16.45, 17.6, 1.05, 0.70))):
        moan = fat(bend(fit(S('fs:527737', a, b), b - a, 0.4), r0, r1), 0.92, chest=5, room=0.12)
        out.append(mix((R['clown.gasp']()[gp], 0, -2), (moan, 1.28, 0), (balls(i * 3), 0.95, -9), (R['clown.bell']()[i], 1.5, -15), (R['clown.bell']()[1], 2.05, -14)))
    return out

# ====================================================================
# 酒館：一屋子下班的怪物（人聲放慢一點 → 體型變大）
# ====================================================================
def crowd(x, r=0.88, top=5200, room=0.10): return verb(lp(eq(hp(nrm(spd(trim(x, head=-21, pre=0.015), r)), 90), 150, 500, 4), top), 0.8, room, lo=180, hi=4000)
@rec('pub.amb', '酒館的底：一屋子低低的人聲（放慢，聽不出在講什麼）、偶爾的杯子、壁爐的火（循環）', loop=True)
def _():
    L, xf = 20.0, 1.2; n = int((L + xf) * SR)
    a = lp(spd(S('fs:661686', 19.6, 39.8), 0.90), 3800)[:n]; b = lp(spd(S('fs:326313', 0.2, 20.2), 0.86), 3200)[:n]
    fire = lp(hp(S('fs:414767', 2.0, 2.0 + L + xf + 0.1), 120), 4200)[:n]; fire = limit(nrm(fire), 0.5)
    rng = np.random.default_rng(9); gl = [(lp(spd(hit_at('fs:325195', q, 0.25), 0.72), 3000), t, -20 - 5 * rng.random()) for t, q in ((2.3, 3.95), (6.9, 6.15), (7.2, 8.5), (12.1, 10.25), (16.4, 4.95))]
    x = mix(eq(nrm(a), 160, 600, 4), (eq(nrm(b), 160, 600, 3), 0, -3), (fire, 0, -13), *gl)[:n]
    return loopify(limit(nrm(x), 0.55), xf)

MUSIC = {}
def song(key, title, note):
    def deco(f): MUSIC[key] = (title, note, f); return f
    return deco
def old(x, top=5200):
    """老酒館：窄一點的音域、一點木頭房間的回音，低頻收乾淨（不跟鼓、心跳打架）"""
    return verb(lp(hp(x, 95), top), 0.7, 0.10, lo=220, hi=3000)[:len(x)]
@song('sailor', '〈Drunken Sailor〉（傳統船歌，喝醉的三人小樂隊，D 調）', '預設。真人合奏、微微走拍，30.3 秒整段循環')
def _(): return loopify(old(S('fs:516076')), 0.05)
@song('saloon', '西部酒館的走音鋼琴', '21 秒循環，輕快')
def _():
    x = S('fs:428149'); a, L = 0.02, 21.21; xf = 0.12
    return loopify(old(x[int(a * SR):int((a + L + xf) * SR)]), xf)
@song('rag', '吉他弦樂散拍（Rogue Strings Rag）', '26 秒循環，俏皮')
def _():
    x = S('fs:520931'); L = 25.7142; a = 0.3; xf = 0.03
    return loopify(old(x[int(a * SR):int((a + L + xf) * SR)]), xf)
@song('piano', '小調的酒館鋼琴（Miniature Saloon）', '33 秒，曲子結束後重頭開始')
def _(): return loopify(old(S('og:minisaloon')), 0.05)
@song('inn', '中世紀旅店（The Old Tower Inn）', '50 秒，作者做好的循環版')
def _(): return old(S('og:oldtower'))
@song('accordion', '手風琴獨奏（The Accordion Sample）', '41 秒循環，快、很滿')
def _():
    x = S('og:accordion'); a, L, xf = 1.0, 41.4388, 0.03
    return loopify(old(x[int(a * SR):int((a + L + xf) * SR)]), xf)
PICK = 'sailor'
@rec('pub.music', '酒館的現場音樂（循環）', loop=True)
def _(): return MUSIC[PICK][2]()

@rec('pub.hush', '全場安靜下來：人聲像被蓋上一樣沉下去，燈光一暗的低沉「呼」')
def _():
    N = int(1.5 * SR); t = np.arange(N) / SR
    v = crowd(S('fs:661686', 6.0, 8.0), 0.9)[:N]; v = sweep_filter(nrm(v), 3500, 160) * np.exp(-t * 2.6)
    oo = crowd(fit(S('fs:264499', 0.25, 1.35), 1.1, 0.5), 0.82, 2200)
    return mix(v, (oo, 0.0, -9), (nrm(sweep_filter(noise(1.3, 'pink', 8), 900, 90)) * np.sin(np.pi * np.linspace(0, 1, int(1.3 * SR))) ** 1.5, 0, -8), (body(70, 34, 0.9, k=5), 0.12, -7))
@rec('pub.cheer', '小歡呼＋拍手、拍桌（中獎、掏出飛鏢）')
def _():
    table = lambda *q: mix(*[(lp(trim(S('kim:impactWood_heavy_00%d' % (i % 5))), 1800), t, -4 - i * 0.5) for i, t in enumerate(q)])
    return [mix(crowd(fit(S('fs:752709', 0.0, 2.6), 2.6, 0.7), 0.88), (table(0.15, 0.42, 0.7, 1.0), 0, -11)),
            mix(crowd(fit(S('fs:393402', 0.2, 1.3), 1.1, 0.3), 0.80), (crowd(fit(S('fs:863035', 0.2, 2.6), 2.4, 0.9), 0.84, 3600), 0.05, -4), (table(0.3, 0.55, 0.8), 0, -10)),
            mix(crowd(fit(S('fs:752709', 0.35, 2.4), 2.05, 0.6), 0.78), (crowd(fit(S('fs:393402', 0.2, 1.3), 1.1, 0.3), 0.70), 0.12, -5), (table(0.1, 0.33, 0.62, 0.86), 0, -11))]
@rec('pub.bigcheer', '終局：整間酒館炸開，吼叫、拍手、跺地板、杯子亂碰（5.5 秒）')
def _():
    st = [(mix(lp(trim(S('kim:impactWood_heavy_00%d' % (i % 5))), 1500), (body(85, 45, 0.18, k=20, seed=i), 0, 0)), 0.25 + i * 0.29 + (0.03 if i % 3 == 1 else 0), -9 - 0.35 * i) for i in range(14)]
    x = mix(crowd(fit(S('fs:264377', 0.1, 5.2), 5.1, 2.0), 0.86, 4600), (crowd(fit(S('fs:393402', 0.2, 1.3), 1.1, 0.3), 0.76), 0, -5), (crowd(fit(S('fs:752709', 0, 2.7), 2.7, 0.8), 0.84), 0.25, -1), (crowd(fit(S('fs:752709', 0.3, 2.7), 2.4, 0.8), 0.76), 2.2, 0),
            (crowd(fit(S('fs:480806', 0.4, 3.0), 2.6, 0.8), 0.85), 2.6, -2), *st, (lp(spd(hit_at('fs:635375', 2.55, 0.5), 0.75), 3800), 0.9, -14), (lp(spd(hit_at('fs:635375', 22.8, 0.5), 0.75), 3800), 2.1, -15))
    return fit(tame(x, 7) * np.interp(np.arange(len(x)) / SR, [0, 0.35, 3.4, 5.6], [0.95, 1, 0.95, 0.5]), 5.6, 1.6)
@rec('pub.gasp', '全場倒抽一口氣「喔——！」')
def _(): return [crowd(fit(S('fs:324898', 0.72, 2.0), 1.28, 0.5), 0.84), crowd(fit(S('fs:439258', 5.35, 6.3), 0.95, 0.3), 0.80), crowd(fit(S('fs:635110', 0, 0.98), 0.95, 0.3), 0.90, 3800)]
@rec('pub.groan', '全場惋惜「噢～～」')
def _(): return [crowd(fit(S('fs:870631', 0.28, 2.6), 2.2, 0.8), 0.88), crowd(fit(S('fs:619007', 0.34, 1.85), 1.5, 0.5), 0.86), crowd(fit(S('fs:124996', 0.05, 1.7), 1.6, 0.6), 0.80)]
@rec('pub.laugh', '一屋子的鬨笑')
def _(): return [crowd(fit(S('fs:480806', 0.42, 2.7), 2.28, 0.7), 0.86), crowd(fit(S('fs:752711', 0.0, 2.5), 2.4, 0.7), 0.80), crowd(fit(S('fs:383207', 10.55, 12.7), 2.15, 0.7), 0.88, 4200)]
@rec('pub.glass', '吧檯上的杯子輕輕碰一下、放下')
def _(): return [mix(lp(spd(hit_at('fs:325195', a, 0.3), 0.70), 3200), (lp(trim(S('kim:impactWood_light_00%d' % i)), 1800), 0.0, -9), (body(190, 110, 0.07, k=40, seed=i), 0, -16)) for i, a in enumerate((8.5, 4.95, 10.25))]
@rec('pub.clink', '兩個厚厚的啤酒杯撞在一起：有重量、裡面有酒，不是高腳杯的叮')
def _():
    return [mix(tame(eq(lp(spd(hit_at('fs:635375', a, 0.6, 0.45), 0.66), 3600), 500, 1500, 7), 9), (lp(damp(spd(hit_at('fs:451659', 0.0, 0.5, 0.4), 0.60), 40), 1800), 0, -8), (body(260, 150, 0.09, k=34), 0, -12), (tame(lp(trim(S('kim:impactGlass_heavy_00%d' % i)), 2800), 5), 0, -5),
                (lp(hp(fit(spd(S('fs:703511', 9.0, 9.5), 0.8), 0.5, 0.35), 150), 2600), 0.03, -9)) for i, a in enumerate((6.9, 18.25))]
@rec('pub.splash', '整杯啤酒潑在鏡頭上：一大片水「啪」地糊滿，再順著往下流')
def _():
    big = lp(eq(fit(spd(S('fs:418417', 0.12, 1.5), 0.78), 1.6, 0.9), 200, 900, 6), 4600); low = lp(hp(fit(spd(S('fs:703511', 21.9, 23.0), 0.8), 1.2, 0.7), 60), 2600)
    drip = lp(fit(spd(S('fs:418417', 1.5, 2.9), 0.8), 1.6, 0.8), 3000)
    return [mix(big, (low, 0, -2), (body(140, 60, 0.22, k=14), 0.02, -5), (drip, 1.0, -10))]
@rec('pub.lamp', '全場燈暗、鏢靶通電：電閘「喀噠」推上去、低沉的電流湧起，燈環一圈亮起的電子脈衝，最後穩穩地嗡鳴')
def _():
    D = 1.9; N = int(D * SR); t = np.arange(N) / SR
    up = np.clip(t / 0.75, 0, 1) ** 1.6 * np.interp(t, [0, 0.8, 1.2, D], [1, 1, 0.6, 0.0])
    f = 73.4 * (0.5 + 0.5 * np.clip(t / 0.7, 0, 1) ** 0.6)                                             # 只有「起步」時往上滑半圈，像馬達轉起來；到位後音高不動
    surge = nrm(sweep_filter(_saw(f, D) + _saw(f * 1.006, D, seed=2), 140, 1100)) * up
    ring = [(0.22 + 0.62 * (1 - (1 - i / 15) ** 1.7), -10 + 0.5 * i) for i in range(16)]
    return mix(relay(0, 0.62), (relay(2, 0.72), 0.02, -5), (body(95, 40, 0.35), 0, -4), (surge, 0.06, -3), (hum(D, 0.5) * up, 0.06, -5), (pulses(ring), 0.06, -8), (bass(73.4, 0.6, 1300, 160, 5), 0.86, -5), (relay(0, 0.55), 0.86, -8))

# ====================================================================
# 飛鏢、皮袋
# ====================================================================
LEA = 'fs:435534'
@rec('dart.bagopen', '拉開皮袋口：皮革撐開的吱嘎＋繩子抽過去')
def _():
    return [mix(lp(spd(S('fs:501015', 0.42, 1.26), 0.85), 3600), (lp(trim(S('kr:beltHandle1')), 3600), 0.05, -4), (lp(hp(fit(S('fs:785689', 13.0, 13.6), 0.6, 0.3), 120), 2600), 0.1, -10), (body(120, 70, 0.2, k=16), 0, -10)),
            mix(lp(spd(S('fs:501015', 0.55, 1.26), 0.74), 3400), (lp(trim(S('kr:beltHandle2')), 3400), 0.02, -5), (lp(trim(S('kr:cloth3')), 3000), 0.1, -8), (body(115, 66, 0.2, k=16), 0, -10))]
@rec('dart.bagclose', '袋口整個罩下來、把鏡頭吞掉：皮革「噗」地蓋住，外面的聲音一下子悶掉')
def _():
    w = nrm(sweep_filter(noise(0.5, 'pink', 12), 1800, 120)) * np.sin(np.pi * np.linspace(0, 1, int(0.5 * SR)) ** 0.6)
    return mix((w, 0, -4), (lp(hit_at(LEA, 6.62, 0.5), 2600), 0.14, 0), (lp(trim(S('kr:dropLeather')), 2200), 0.13, -3), (body(105, 44, 0.45, k=9), 0.14, -1), (lp(spd(S('fs:501015', 0.62, 1.2), 0.7), 2200), 0.2, -8))
@rec('dart.inbag', '在袋子裡：外面的酒館悶成一團、皮革貼著耳朵慢慢吱嘎（循環）', loop=True)
def _():
    L, xf = 6.0, 0.6; n = int((L + xf) * SR)
    out = eq(lp(spd(S('fs:661686', 8.0, 15.0), 0.86), 420, 4), 120, 360, 5)[:n]
    lea = mix((lp(spd(S('fs:501015', 0.42, 1.26), 0.5), 1300), 0.9, -6), (lp(spd(S('fs:429695', 9.4, 10.6), 0.8), 1100), 3.3, -8), (lp(spd(S('fs:501015', 0.6, 1.2), 0.42), 1100), 4.5, -9))
    lea = np.pad(lea, (0, max(0, n - len(lea))))[:n]
    air = nrm(lp(noise(L + xf, 'brown', 4), 160))[:n]
    return loopify(mix(nrm(out), (lea, 0, -3), (air, 0, -9))[:n], xf)
@rec('dart.rummage', '大手套伸進來亂摸：皮革、雜物、金屬桿互相碰來碰去（悶、貼著耳朵）')
def _():
    out = []
    for a, k in ((13.9, 1), (18.6, 2)):
        x = lp(hp(S('fs:785689', a, a + 1.15), 110), 3400); x = limit(nrm(x), 0.45)
        out.append(fit(mix(eq(nrm(x), 180, 700, 4), (lp(trim(S('kr:handleSmallLeather%s' % ('' if k == 1 else '2'))), 2600), 0.1, -5), (lp(hp(S('fs:367232', 0.05 + k * 0.2, 1.0 + k * 0.2), 90), 1800), 0, -6), (lp(trim(S('wm:keys_0%d' % k)), 2600), 0.4, -16)), 1.2, 0.3))
    return out
@rec('dart.squeak', '橡皮雞！（全場唯一可以尖的聲音，6 kHz 以上還是收掉）')
def _(): return [lp(hp(spd(trim(S('fs:521706', 2.92, 3.82)), 0.92), 200), 6000), lp(hp(spd(trim(S('fs:521706', 4.38, 5.22)), 0.98), 200), 6000), lp(hp(spd(fit(S('fs:738610', 5.45, 6.75), 1.3, 0.2), 1.12), 200), 5500)]
def steel(r=0.8, i=0): return lp(hp(spd(trim(S('kim:impactMetal_light_00%d' % i)), r), 350), 3600)
@rec('dart.pull', '從袋子（帽子、耳朵……）裡「唰」地抽出飛鏢')
def _():
    out = []
    for i, (w, a, b) in enumerate((('fs:877978', 0.07, 0.5), ('fs:60025', 0.03, 0.3), ('fs:683101', 0.17, 0.5))):
        out.append(mix(lp(hp(fit(S(w, a, b), b - a, 0.15), 140), 4200), (lp(spd(S('kr:drawKnife%d' % (1 + i % 3)), 0.72), 3800), 0.02, -6), (steel(0.62, i), 0.16, -13), (lp(trim(S('kr:cloth%d' % (1 + i))), 3000), 0, -6), (body(170, 95, 0.1, k=30), 0.12, -9)))
    return out
@rec('dart.wood', '飛鏢插進酒桶桌面「篤」：實心橡木，桶子裡空空的回一下')
def _():
    out = []
    for i, (ref, t) in enumerate((('fs:737534', 12.17), ('fs:737534', 20.17), ('fs:737534', 5.47))):
        out.append(mix(lp(hit_at(ref, t, 0.4), 4200), (lp(trim(S('kim:impactWood_heavy_00%d' % (i + 1))), 2400), 0, -3), (body(255, 165, 0.17, k=19, top=1800, seed=i), 0, -2), (body(430, 320, 0.05, k=50, top=2200, seed=i), 0, -6), (body(105, 82, 0.3, k=12, seed=i), 0.004, -7), (damp(steel(0.62, i), 90), 0.004, -20)))
    return [eq(x, 420, 1600, 6) for x in out]
@rec('dart.take', '從桌面拔起飛鏢、握進手裡')
def _(): return [mix(lp(trim(S('wm:wood_squeak_0%d' % (1 + i % 2))), 2600), (lp(hit_at('fs:534956', 0.09, 0.15), 2600), 0.05, -4), (lp(trim(S('kr:handleSmallLeather%s' % ('' if i else '2'))), 3000), 0.08, -5), (steel(0.66, i), 0.05, -15)) for i in (0, 1)]

@rec('dart.reveal', '一格一格通電翻成獎項：繼電器「喀」＋很短的低音電流（每格換一個變體，音高不變，不會變成音階）')
def _():
    out = []
    for i in range(5):
        b = bass(73.4, 0.17, 1500, 260, 15, seed=i) if i % 2 else bass(73.4, 0.15, 1100, 220, 17, seed=i)
        z = nrm(hum(0.16, 1.3, seed=i)) * np.exp(-np.arange(int(0.16 * SR)) / SR * 18)
        out.append(mix((relay(i, 0.78 + 0.03 * (i % 3), 3600), 0, -2), (b, 0.004, -2), (z, 0.0, -7), (pulses([(0, 0), (0.045, -5)], seed=i), 0.02, -11)))
    return out
@rec('dart.revealend', '整盤亮起：總電門「砰」地合上，厚厚的合成器低音撐開，電流嗡鳴收尾')
def _():
    N = int(1.5 * SR); t = np.arange(N) / SR
    return mix((relay(0, 0.55, 3000), 0, -2), (lp(trim(S('kim:impactMetal_heavy_002')), 1800), 0, -7), (body(88, 36, 0.7, k=7), 0, 0), (bass(73.4, 1.3, 2000, 150, 3.0), 0.01, -1), (bass(110.1, 1.0, 1500, 150, 3.6, seed=4), 0.01, -8),
               (hum(1.5, 0.5) * np.exp(-t * 2.2), 0.02, -7), (pulses([(0.10 + 0.055 * i, -1.3 * i) for i in range(9)]), 0, -12))
@rec('dart.focus', '瞄準：慢而重的心跳，底下是一條很低的緊張嗡鳴（循環，兩拍）', loop=True)
def _():
    per = 60 / 63.0; N = int(2 * per * SR); t = np.arange(N) / SR; x = np.zeros(N)
    for k in (0, 1):
        for off, f0, d, db in ((0.0, 66, 0.20, 0), (0.27, 78, 0.15, -4)):
            h = g(lp(eq(sat(thump(f0, 40, d, k=27, seed=k * 2 + int(off * 10)), 7.0), 250, 700, 7), 900, 4), db - 0.8 * k); i = int((k * per + off + 0.02) * SR); x[i:i + len(h)] += h[:N - i]
    f = round(55.0 * N / SR) * SR / N
    dr = np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * 2 * f * t + 1) + 0.25 * np.sin(2 * np.pi * 4 * f * t)
    air = nrm(lp(np.tile(loopify(noise(2 * per + 0.2, 'pink', 3), 0.2), 2)[:N], 500))
    return nrm(x) + 0.085 * dr * (0.8 + 0.2 * np.cos(2 * np.pi * t / per)) + 0.05 * air
@rec('dart.throw', '出手：手臂帶過去的一下短促「呼」＋衣袖')
def _():
    return [mix(eq(lp(hp(fit(S(w, a, b), b - a, 0.14), 230), 3600), 500, 1600, 6), (lp(fit(trim(S('kr:cloth%d' % c)), 0.2, 0.1), 3000), 0, -8), (body(150, 80, 0.09, k=30), 0.02, -14)) for w, a, b, c in (('fs:60025', 0.03, 0.3, 1), ('fs:60025', 0.5, 0.8, 2), ('fs:683101', 0.17, 0.5, 4))]
@rec('dart.fly', '慢動作跟著飛鏢飛：空氣被鏢翼切成一下一下，越來越近，在命中前一刻收掉（約 1 秒）')
def _():
    D = 1.05; N = int(D * SR); t = np.arange(N) / SR; out = []
    for s, r0, r1 in ((21, 17, 27), (22, 15, 24)):
        air = nrm(sweep_filter(noise(D, 'pink', s), 380, 1500)); low = nrm(sweep_filter(noise(D, 'pink', s + 9), 140, 420))
        fl = 0.55 + 0.45 * np.sin(2 * np.pi * np.cumsum(np.linspace(r0, r1, N)) / SR) ** 3                       # 鏢翼轉動：一下一下
        w = lp(spd(S('fs:877983', 0.1, 1.1), 0.8), 2200)[:N]; w = np.pad(w, (0, N - len(w)))
        e = (0.25 + 0.75 * (t / D) ** 1.8) * np.interp(t, [0, 0.05, D - 0.03, D], [0, 1, 1, 0])
        out.append(mix(air * fl * e, (low * e, 0, -2), (nrm(w) * e, 0, -8)))
    return out

def _thunk(ref, t, i, big=0.0):
    """主角音「篤」：真的飛鏢射進麻盤 → 弓箭入木的起音 → 200 Hz 的軟木身體 → 90 Hz 的重量 → 木櫃與牆面回一下"""
    src = lp(hp(hit_at(ref, t, 0.34, 0.24), 95), 5200)
    y = mix((tame(eq(eq(nrm(src), 200, 700, 5), 700, 2400, 8), 3), 0, 2), (tame(eq(lp(hit_at('fs:534956', 0.095, 0.16, 0.1), 4200), 600, 2200, 6), 4), 0, 0), (body(305 - 8 * i, 205, 0.13, k=24, top=2200, seed=i), 0.0015, -3), (body(560 - 14 * i, 400, 0.05, k=52, top=2600, seed=i + 9), 0.001, -4),
            (body(118, 62, 0.30 + 0.2 * big, k=13 - 4 * big, seed=i), 0.0015, -4 + 4 * big), (lp(trim(S('kim:impactWood_medium_00%d' % (i % 5))), 1800), 0.001, -7))
    y = eq(y, 420, 1500, 5)
    return verb(sat(nrm(y), 1.35), 0.45, 0.16, lo=140, hi=2600, seed=11 + i)
HITS = (('fs:540132', 2.255), ('fs:792080', 3.49), ('fs:540132', 0.345), ('fs:792080', 5.86), ('fs:792080', 2.18))
@rec('dart.thunk', '★ 射中！「篤」：扎實的麻盤撞擊，尾巴帶一小截電子靶感應到的低音')
def _(): return [mix(_thunk(ref, t, i), (bass(73.4, 0.30, 900, 150, 9, seed=i), 0.055, -11), (pulses([(0.0, 0), (0.05, -4), (0.10, -8)], 240, 900, seed=i), 0.07, -18)) for i, (ref, t) in enumerate(HITS)]
@rec('dart.bull', '★ 紅心！同一個「篤」再重一級：牛眼的鋼圈、下沉的低頻，合成器低音整個撐開')
def _():
    return [mix(_thunk(*HITS[i], i, 1.0), (body(82, 32, 0.8, k=5.5), 0.002, 0), (lp(spd(trim(S('kim:impactMetal_heavy_00%d' % (1 + i))), 0.8), 1500), 0.002, -9), (bass(73.4, 0.95, 2200, 140, 3.4, seed=i), 0.05, -4), (bass(110.1, 0.7, 1600, 140, 4.5, seed=i + 7), 0.05, -12)) for i in (0, 1)]
@rec('dart.wire', '射在鐵絲上「叮」：短、悶、收得快，跟著鐵絲嗡一下')
def _():
    out = []
    for i in (0, 2):
        ring = lp(damp(spd(trim(S('kim:impactMetal_light_00%d' % i)), 0.60), 60), 2600)
        mid = lp(damp(spd(trim(S('kim:impactMetal_medium_00%d' % (1 + i // 2))), 0.80), 30), 2400)
        out.append(verb(mix((ring, 0, -3), (mid, 0, 0), (lp(trim(S('fs:475221', 0, 0.35)), 1600), 0, -7), (body(210, 140, 0.1, k=26), 0, -6), (lp(hp(fit(spd(S('fs:321129', 0.23, 1.0), 1.25), 0.45, 0.35), 150), 1400), 0.02, -7)), 0.4, 0.10, hi=2200))
    return out
@rec('dart.wobble', '卡在鐵絲上搖搖欲墜：鏢桿一上一下地顫、鐵絲被扭得吱嘎')
def _():
    D = 1.7; N = int(D * SR); t = np.arange(N) / SR
    v = lp(hp(fit(spd(S('fs:321129', 0.23, 2.5), 0.92), D, 0.7), 90), 1500); v = np.pad(v, (0, max(0, N - len(v))))[:N]; e = np.sqrt(signal.filtfilt(*signal.butter(1, 6, fs=SR), v ** 2).clip(1e-9)); v = v / (e / e.max() + 0.06) ** 0.8 * np.interp(t, [0, 0.03, 1.2, D], [0, 1, 0.7, 0]); am = (0.5 + 0.5 * np.cos(2 * np.pi * 3.1 * t) ** 2) * (1 - 0.35 * np.sin(2 * np.pi * 0.9 * t) ** 2)
    cr = lp(fit(spd(S('fs:590155', 0.05, 1.33), 0.9), 1.4, 0.5), 2000)
    v = eq(eq(sat(nrm(v), 2.5), 400, 1300, 9), 90, 260, -4)
    return mix(nrm(v) * am, (cr, 0.15, -6), *[(lp(damp(spd(trim(S('kim:impactMetal_light_002')), 0.55), 70), 2000), q, -15 - 2 * i) for i, q in enumerate((0.12, 0.42, 0.68, 0.98, 1.24))])
@rec('dart.drop', '從鐵絲上滑下來：刮一下、落空的半拍')
def _():
    f = nrm(sweep_filter(noise(0.38, 'pink', 31), 1500, 380)) * np.sin(np.pi * np.linspace(0, 1, int(0.38 * SR))) ** 1.3
    return mix((lp(spd(S('kr:drawKnife2', 0.05, 0.3), 0.7), 3000), 0, -5), (lp(damp(spd(trim(S('kim:impactMetal_light_000')), 0.58), 60), 2200), 0, -8), (lp(trim(S('wm:wood_squeak_02')), 2200), 0, -9), (f, 0.06, -3))

# ---- 獎項：電子機台的低音脈衝＋真的金幣，一級比一級重（中獎 → 加飛鏢 → 乘倍 → 終局） ----
def gold(ref, a, b, body_db=6, top=5200, sq=7):
    """一把金幣：真的硬幣，200～1400 Hz 推厚；尖峰先削掉 sq 分貝，疊在低音上面才聽得到份量"""
    return tame(_gold(fit(S(ref, a, b), b - a, (b - a) * 0.5), body_db, top), sq)
@rec('dart.win', '中獎（第一級）：機台「咚咚」兩下低音脈衝，一把厚厚的硬幣落進盤子')
def _():
    out = []
    for i, (ref, a, b) in enumerate((('fs:334969', 2.65, 3.45), ('fs:334969', 0.64, 1.4), ('fs:485768', 1.35, 2.1))):
        hi = (('fs:336567', 0.04, 0.85), ('fs:336569', 0.07, 0.65), ('fs:877910', 0.03, 0.95))[i]
        out.append(mix((relay(i, 0.72, 3200), 0, -9), (bass(73.4, 0.22, 1700, 260, 12, seed=i), 0, -3), (bass(73.4, 0.32, 1900, 220, 9, seed=i + 3), 0.125, -2), (body(150, 80, 0.16, k=20), 0.125, -7), (gold(ref, a, b, 8, 5000), 0.11, 2), (gold(*hi, 6, 4500, 9), 0.10, -3), (tame(lp(trim(S('kr:handleCoins')), 3600), 5), 0.12, -2), (pulses([(0.0, 0), (0.125, 0), (0.19, -4), (0.255, -8)]), 0, -16)))
    return out
@rec('dart.mul', '乘倍（第二級）：電流往上一衝，總電門砸下來，合成器低音撐滿，一大把金幣')
def _():
    n = int(0.22 * SR); t = np.arange(n) / SR; zap = nrm(sweep_filter(noise(0.22, 'white', 41), 300, 1900)) * (t / 0.22) ** 2 * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 50 * t)))
    return [mix((zap, 0, -6), (relay(0, 0.55, 3000), 0.2, -2), (body(92, 36, 0.75, k=6.5), 0.2, 1), (lp(fit(S('fs:577408'), 0.8, 0.4), 3500), 0.2, -4), (bass(73.4, 1.1, 2600, 150, 3.2, drive=2.6), 0.2, 0), (bass(110.1, 0.9, 1900, 150, 3.8, seed=5), 0.2, -8), (gold('fs:334969', c, c + 1.3, 8, 5200), 0.24, 5), (gold('fs:485776', 0.19, 0.75, 6, 4500), 0.22, 2), (tame(lp(trim(S('kr:handleCoins2')), 3500), 5), 0.24, -2),
                (pulses([(0.2 + 0.06 * i, -1.2 * i) for i in range(8)]), 0, -14)) for c in (2.65, 0.62)]
@rec('dart.plus', '加飛鏢（第三級）：彈珠台送球的敲擊器「叩、叩」，兩把鋼鏢滑進鏢架，接著合成器低音重重頂上來，整疊金幣跟著跳起來')
def _():
    k = lambda r: tame(mix(relay(2, r, 3000), (body(180, 95, 0.16, k=16), 0, 1)), 6); T = 0.40
    return mix((k(0.72), 0, -2), (bass(73.4, 0.22, 1500, 240, 11), 0, -4), (k(0.68), 0.17, -1), (bass(73.4, 0.24, 1700, 240, 10, seed=2), 0.17, -3), (lp(spd(S('kr:drawKnife1'), 0.68), 3400), 0.06, -8), (lp(spd(S('kr:drawKnife3'), 0.64), 3400), 0.22, -8), (steel(0.60, 0), 0.34, -10), (steel(0.56, 2), 0.50, -10),
               (tame(relay(0, 0.52, 2800), 5), T, -3), (body(98, 38, 0.8, k=6), T, 1), (lp(fit(S('fs:577408'), 0.8, 0.4), 3500), T, -4), (bass(73.4, 1.25, 2800, 150, 2.8, drive=2.8), T, 1), (bass(110.1, 1.0, 2000, 150, 3.4, seed=5), T, -6), (hum(1.1, 0.9) * np.exp(-np.arange(int(1.1 * SR)) / SR * 3), T, -9),
               (gold('fs:334969', 0.62, 1.9, 8, 5000), T + 0.03, 5), (gold('fs:485776', 0.19, 0.75, 6, 4500), T + 0.01, 3), (gold('fs:334969', 2.65, 3.45, 8, 4800), T + 0.30, 3), (pulses([(0.06 * i, -1.0 * i) for i in range(10)]), T, -14))
@rec('dart.jackpot', '終局（最高級）：靶心炸開 —— 管弦大鼓＋定音鼓＋合成器低音直落，整台機器過載的嗡鳴，金幣洪流噴出來')
def _():
    D = 3.4; N = int(D * SR); t = np.arange(N) / SR
    drop = nrm(sweep_filter(_saw(36.7 + 36.7 * np.exp(-t * 5), D, top=2600) + _saw((36.7 + 36.7 * np.exp(-t * 5)) * 1.007, D, top=2600, seed=3), 2600, 170)) * np.exp(-t * 1.0)
    rush = join(S('fs:334969', 0.62, 2.3), S('fs:334969', 2.62, 4.3), xf=0.2)[:int(3.1 * SR)]
    ov = hum(D, 0.9) * np.interp(t, [0, 0.05, 1.2, D], [0, 1, 0.55, 0])
    return fit(mix((relay(0, 0.48, 2600), 0, -3), (_bdrum(2.6, 1.6), 0, 0), (lp(fit(S('fs:577408'), 1.0, 0.4), 4500), 0, -2), (body(70, 26, 1.5, k=3.4), 0, 0), (_timp(-3, 2.2), 0, -4), (_timp(-15, 2.4), 0, -5), (drop, 0.01, -2), (ov, 0, -9),
                   (tame(_gold(fade(fit(rush, 3.1, 1.4), 0.02), 9, 5200), 9), 0.12, 6), (gold('fs:395824', 0.45, 1.5, 7, 5000), 0.3, 1), (gold('fs:485776', 0.19, 0.75, 6, 4500), 0.18, 3), (gold('fs:485776', 0.19, 0.75, 6, 4000), 1.0, 0), (pulses([(0.12 + 0.07 * i, -0.8 * i) for i in range(18)]), 0, -15)), 3.6, 1.2)
@rec('dart.coins', '金幣洪流一直湧出來：厚、重、低沉的嘩啦嘩啦（循環）', loop=True)
def _():
    n = int(4.4 * SR); a = tile(join(S('fs:334969', 0.62, 2.3), S('fs:334969', 2.62, 4.3), xf=0.15), 2, 0.2)[:n]; b = spd(S('fs:361346', 0.02, 3.78), 0.8)[:n]; c = tile(spd(S('fs:485768', 1.35, 4.3), 0.7), 2, 0.2)[:n]
    low = nrm(lp(noise(4.4, 'brown', 6), 220)) * (0.7 + 0.3 * np.sin(2 * np.pi * np.arange(n) / SR / 2.0))
    return loopify(limit(nrm(mix(_gold(a, 8, 5000), (_gold(b, 6, 4800), 0, -4), (_gold(c, 7, 4500), 0, -5), (low[:n], 0, -10))[:n]), 0.6), 0.4)
@rec('dart.drum', '最後一鏢的鼓滾奏：真的小鼓滾奏悶一點，底下墊定音鼓（循環）', loop=True)
def _():
    n = int(4.6 * SR); a = S('fs:577613', 9.6, 14.3)[:n]; a = nrm(a) / (np.interp(np.arange(n) / SR, [0, 4.6], [0.72, 1.0]))
    return loopify(mix(lp(eq(a, 160, 600, 4), 3600), (spd(S('fs:373941', 1.5, 6.6), 37 / 44)[:n], 0, -5))[:n], 0.5)
@rec('dart.merge', '合計：所有數字被吸在一起，電流越湧越滿，最後一袋金幣重重落定（0.7 秒時落下）')
def _():
    n = int(0.72 * SR); t = np.arange(n) / SR; up = (0.12 + 0.88 * (t / 0.72) ** 2.2)
    sw = nrm(sweep_filter(_saw(73.4, 0.72) + _saw(73.8, 0.72, seed=3), 150, 1500)) * up; ar = nrm(sweep_filter(noise(0.72, 'pink', 14), 160, 1700)) * up
    return mix((sw, 0, -4), (ar, 0, -5), (hum(0.72, 0.9) * up, 0, -8), (relay(0, 0.52, 2800), 0.7, -3), (body(82, 32, 0.8, k=6), 0.7, 0), (bass(73.4, 1.0, 2200, 140, 3.4), 0.7, -2), (gold('fs:485776', 0.19, 0.75, 6, 5000), 0.7, 4), (gold('fs:334969', 2.65, 3.9, 8, 5000), 0.74, 4))
@rec('dart.board', '計分板從靶櫃升起：伺服馬達低低地轉、滑軌，到位「喀」一聲鎖住，螢幕通電')
def _():
    D = 0.95; n = int(D * SR); t = np.arange(n) / SR; f = 58 + 34 * np.clip(t / 0.25, 0, 1) - 16 * np.clip((t - 0.75) / 0.2, 0, 1)
    mot = nrm(lp(_saw(f, D, top=1600) + 0.7 * _saw(f * 2.02, D, top=1600, seed=6), 750)) * np.interp(t, [0, 0.06, 0.8, D], [0, 1, 0.9, 0])
    rail = lp(fit(S('fs:844329', 6.0, 6.95), D, 0.15), 1300)
    return mix((mot, 0, -3), (rail, 0, -7), (relay(3, 0.7, 3000), 0, -7), (relay(0, 0.58, 3000), 0.93, 0), (body(110, 50, 0.3, k=13), 0.93, 0), (bass(73.4, 0.7, 1500, 150, 4.6), 0.97, -3), (pulses([(1.0 + 0.045 * i, -1.5 * i) for i in range(7)]), 0, -14), (hum(0.8, 0.8) * np.exp(-np.arange(int(0.8 * SR)) / SR * 4), 0.95, -9))

# ====================================================================
# 建置、檢查
# ====================================================================
def bands(x):
    P = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR); T = P.sum() + 1e-20
    return [round(100 * float(P[(f >= a) & (f < b)].sum() / T)) for a, b in ((0, 150), (150, 600), (600, 1400), (1400, 4000), (4000, 24001))]
def seam(y):
    """循環接點：接起來那一格的跳動，跟平常相鄰兩格的跳動（99.9%）比；小於 1 = 聽不出來"""
    d = np.abs(np.diff(y)); return round(float(abs(y[0] - y[-1]) / (np.percentile(d, 99.9) + 1e-12)), 2)
# 手機、筆電的喇叭放不出 150 Hz 以下，那裡的能量只會吃掉響度的額度；太多就壓低，讓 200～1400 Hz 的份量出來。數字 = 150 Hz 以下最多佔幾成
LOWMAX = {'dart.thunk': 0.27, 'dart.wood': 0.36, 'dart.bull': 0.40, 'dart.win': 0.34, 'dart.plus': 0.40, 'dart.mul': 0.40, 'dart.jackpot': 0.45, 'dart.merge': 0.42, 'dart.reveal': 0.38, 'dart.revealend': 0.45, 'dart.board': 0.45,
          'dart.focus': 0.55, 'dart.inbag': 0.40, 'dart.fly': 0.36, 'clown.step': 0.42, 'clown.flop': 0.45, 'clown.boing': 0.48, 'clown.catch': 0.36, 'pub.lamp': 0.45, 'dart.bagclose': 0.5}
def lowmax(x, m, loop=False):
    if loop: n = len(x); return lowmax(np.tile(x, 3), m)[n:2 * n]                        # 循環：前後都接上自己再濾，接點才不會跳
    lo = signal.sosfiltfilt(B._sos('lowpass', 165, 2), x); r = x - lo; f = np.fft.rfftfreq(len(x), 1 / SR) < 150; A, C = np.fft.rfft(lo), np.fft.rfft(r)
    for k in np.arange(0, 24.5, 0.5):
        P = np.abs(A * 10 ** (-k / 20) + C) ** 2
        if P[f].sum() / (P.sum() + 1e-20) <= m: break
    return r + lo * 10 ** (-k / 20)
def make(name, f, loop, stem):
    B.USED.clear(); v = f(); v = v if isinstance(v, list) else [v]; items = []
    for i, x in enumerate(v):
        y = finish(x if name.startswith('pub.music') else lowmax(np.asarray(x, dtype=float), LOWMAX.get(name, 0.40), loop), loop); key = 'sfx/%s/%d' % (name, i); it = {'len': round(len(y) / SR, 3), 'band': bands(y), 'rms': round(20 * float(np.log10(np.sqrt((y ** 2).mean()) + 1e-12)), 1)}
        if loop:
            it['seam'] = seam(y); L = len(y) / SR; p = int(LOOP_PAD * SR); y = np.concatenate([y[-p:], y, y[:p]]); key += '@%.4f,%.4f' % (LOOP_PAD, LOOP_PAD + L)
        b = mp3(y); fn = '%s_%d.mp3' % (stem, i); open(os.path.join(OUTD, fn), 'wb').write(b)
        it.update(key=key, file=fn, dur=round(len(y) / SR, 3), bytes=len(b), mlufs=round(mlufs(y), 1), peak=round(20 * float(np.log10(peak(y) + 1e-12)), 1)); items.append(it)
    print('%-15s %s' % (name, '  '.join('%.2fs M%.1f pk%.1f %s%s %dK' % (q['dur'], q['mlufs'], q['peak'], '/'.join(map(str, q['band'])), ' 接點%.2f' % q['seam'] if loop else '', q['bytes'] // 1024) for q in items)), flush=True)
    return {'loop': loop, 'note': NOTE.get(name, ''), 'v': items, 'src': sorted(B.USED)}
def credit(ref):
    k, n = ref.split(':', 1)
    if k == 'fs': u, t = B.FS.get(n, ('?', '?'))[:2]; return {'ref': ref, 'by': u, 'title': t, 'url': 'https://freesound.org/s/%s/' % n, 'new': n in NEW}
    if k == 'og': return {'ref': ref, 'by': OGA[n][0], 'title': OGA[n][1], 'url': OGA[n][2], 'new': True}
    return {'ref': ref, 'by': {'ki': 'Kenney', 'kim': 'Kenney', 'kc': 'Kenney', 'kr': 'Kenney', 'ks': 'Kenney', 'ku': 'Kenney'}.get(k, 'rubberduck（OpenGameArt）'), 'title': n, 'url': {'kim': 'https://kenney.nl/assets/impact-sounds', 'kr': 'https://kenney.nl/assets/rpg-audio'}.get(k, 'https://opengameart.org/content/100-cc0-metal-and-wood-sfx'), 'new': False}

def build(only, alt=False):
    os.makedirs(OUTD, exist_ok=True); mp = os.path.join(OUTD, 'build.json'); old_ = json.load(open(mp, encoding='utf8')) if os.path.exists(mp) else {}
    meta = {}
    for name in R: meta[name] = old_['cues'][name] if only and name not in only and name in old_.get('cues', {}) else make(name, R[name], name in LOOPS, name)
    meta['pub.music']['note'] = '酒館的現場音樂（循環）：' + MUSIC[PICK][0]
    songs = old_.get('songs', {})
    if alt:
        for k, (t, n, f) in MUSIC.items(): NOTE['pub.music:' + k] = t; songs[k] = dict(make('pub.music:' + k, f, True, 'music_' + k), title=t, note=n)
    out = ['/* 自動產生（tools/sfx_clown.py）：胖小丑 BOSS「紅心豪賭」的音效，CC0。出處見 README「音效」 */', '(function (A) {']; total = 0
    for name in sorted(meta):
        for it in meta[name]['v']:
            b = open(os.path.join(OUTD, it['file']), 'rb').read(); total += len(b); out.append('A["%s"] = "data:audio/mpeg;base64,%s";' % (it['key'], base64.b64encode(b).decode()))
    out.append('})(window.ASSETS = window.ASSETS || {});'); s = '\n'.join(out) + '\n'
    os.makedirs(os.path.dirname(PACK), exist_ok=True); open(PACK, 'w', encoding='utf8', newline='\n').write(s)
    src = {r: credit(r) for m in list(meta.values()) + list(songs.values()) for r in m['src']}
    json.dump({'pick': PICK, 'cues': meta, 'songs': songs, 'src': src, 'packBytes': len(s.encode())}, open(mp, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    used = sorted({r for m in meta.values() for r in m['src']})
    json.dump([src[r] for r in used], open(os.path.join(OUTD, 'sources.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    print('\n%d 個事件、%d 個變體；mp3 共 %.0f KB，pack_sfx_clown.js %d 位元組（%.2f MB）' % (len(meta), sum(len(m['v']) for m in meta.values()), total / 1024, len(s.encode()), len(s.encode()) / 1048576))

if __name__ == '__main__':
    if hasattr(sys.stdout, 'reconfigure'): sys.stdout.reconfigure(encoding='utf-8')
    a = sys.argv[1:]
    if '--fetch' in a: fetch(); sys.exit(0)
    if '--music' in a: i = a.index('--music'); PICK = a[i + 1]; a = a[:i] + a[i + 2:] + ['pub.music']
    alt = '--songs' in a; a = [q for q in a if q != '--songs']
    build(set(a), alt)
