# 巫師戰紀1 — 魔法主題魚機（3D 寫實風格）

已上架金碟遊樂場：https://goldsaucer.ovan929.chatgpt.site/g/wizard-wars-1（見下方「金碟遊樂場」一節）。

月夜下的城堡中庭。玩家是站在露台上的巫師學生，用魔杖施放光彈，擊倒在中庭走動、飛行的魔法生物換取金幣。

**玩法就是魚機**：每發光彈扣一次押注，打中目標時以 `RTP ÷ 倍率` 的機率擊殺，擊殺得到 `押注 × 倍率`。

## 怎麼開

Windows 裝有 Node.js 時，雙擊 [開啟遊戲.cmd](開啟遊戲.cmd) 就會啟動本機伺服器並自動開啟遊戲網頁。遊戲期間請保留命令視窗，關閉該視窗就會停止這次啟動的伺服器。若重複雙擊，每個視窗會各自使用一個連接埠，從 8765 開始。
也可以在專案根目錄執行 `node tools/serve.js`，開啟終端機顯示的網址。
透過 HTTP 或 HTTPS 開啟遊戲會自動讀取十七個 GLB。若直接雙擊 `index.html`，Chrome 和 Edge 會限制網頁讀取本機檔案，請依畫面提示依序選取 `assets/worlds/Moonkeep_v3.glb`、`assets/worlds/Square_v2.glb`、`assets/worlds/Shrine_v3.glb`、`assets/worlds/AstrolabeHall_v2.glb`、`assets/worlds/Veilmoor_v3.glb`、`assets/worlds/RoyalLibrary_v1.glb`、`assets/models/miser/Miser_v13.glb`、`assets/models/wraith/Wraith_v5.glb`、`assets/models/treant/Treant_v5.glb`、`assets/models/dryad/Treant_v6.glb`、`assets/models/gargoyle/Gargoyle_v4.glb`、`assets/models/werewolf/Werewolf_v4.glb`、`assets/models/snowling/Snowling_v4.glb`、`assets/models/pumpkin/Pumpkin_v4.glb`、`assets/models/wizard/PlayerWizard_v6.glb`、`assets/models/brownie/Brownie_v5.glb`、`assets/models/cockatrice/Cockatrice_v4.glb`。

要直接看鐵鍊守財奴，請在網址後加上 `?demo=miser` 觸發抽牌表演，或加上 `?only=miser` 觀察場上動作。
要看黑袍幽魂 V2，請加上 `?demo=wraith` 觸發靈魂鎖鏈，或加上 `?only=wraith` 觀察場上動作。
要看古樹人 V2，請加上 `?demo=treant` 觸發根脈纏繞，或加上 `?only=treant` 觀察行走和一般砸地動作。

另有獨立角色「樹精」。用 `?demo=dryad` 看站姿念力版的根脈纏繞，`?only=dryad` 看樹根蠕行，或用 `?showcase=dryad&act=1` 近看施法。古樹人和樹精各佔一個一般出場名額，兩者分開召喚與鎖定。
石像鬼 V2 已預設啟用。加上 `?showcase=gargoyle&yaw=1.07&sway=0` 可近看雙翼與眼睛，或加上 `?only=gargoyle` 測試飛行、受擊及墜地。
布朗尼家精 V1 可用 `?showcase=brownie&act=1&sway=0` 檢視舉燈，或用 `?only=brownie` 檢視碎步與多隻同場的燈光。

月夜狼人 V1 可用 `?showcase=werewolf&yaw=.72&sway=0` 檢視毛色和步態，或用 `?demo=werewolf&T=60` 在場上看月下狂獵。

| 操作 | |
|---|---|
| 按住畫面 | 朝指標方向連續施法 |
| `LOCK` / `L` | 鎖定模式：點一隻怪物就鎖定牠並連續施法，直到牠死亡或離開畫面 |
| `AUTO` / `A` | 打開自動面板；自動進行中再按一次 = 停止 |
| 紫色圓鈕 / `S` | 切換武器：一般光彈 ⇄ 擴散彈（鈕下方的數字是擴散彈每發的費用） |
| 座位面板兩側的 `＋` `－` / `↑` `↓` | 調整押注 |
| 左側「說明」鈕 / `H` | BOSS 說明：每隻有開獎表演的 BOSS 一頁（開獎畫面、最高倍數、表演內容）；`←` `→` 翻頁，`Esc` 關閉 |
| 右上喇叭鈕 / `M` | 音效與背景音樂開關（會記住）。瀏覽器規定要先點過畫面才能出聲 |

## 鎖定與自動

規則參考公司的魚機專案 TMDC_Zombie（`ShootCtrl`、`BulletModel:LockFish`、`AIAutoShootModel`、`AIAutoSettingViewAdvance`）。

**鎖定（LOCK）**

- 點到怪物才會鎖定並開火，之後不用按住；點到重疊的怪物取倍率最高的那一隻。點空白處不會施法。
- 鎖定光彈會轉彎追蹤，而且只會命中目標（路上的其他怪物直接穿過）。
- 目標死亡、離開畫面、或被特殊表演定住時解除鎖定並停火，要再點下一隻。

**自動（AUTO）** —— 在面板勾選要打的種類與停止條件，按「確定」開始：

- 格子左上角的數字是點選的順序，也是優先順序：場上有 1 號就打 1 號，沒有才打 2 號……清單裡的種類都不在場就等待。
- 鎖定一隻之後會打到牠消失；但有更優先的種類走進畫面時會改打牠。
- 自動進行中手動點一隻怪物，會優先打那一隻（不在清單裡的也可以），打完再回到清單。
- 停止條件（勾選才生效）：光彈數量用完、單次贏得倍率大於指定值（特殊生物等表演演完才停）、
  金幣低於／高於指定值；另外金幣不夠押注時一定會停（還有大獎沒入帳時先等著，入帳後繼續）。
- 設定存在瀏覽器的 localStorage。金幣的兩個條件每次開啟面板都會重設成目前的金幣。

與參考專案不同的地方：新怪物是從畫面外走進來的，所以「有沒有更優先的種類」改成每 0.25 秒檢查一次，
而不是只在出怪的那一刻檢查；− ＋ 按住加速的級距依我們的金幣規模調整過。

## 空座位

一桌三個座位，玩家一開始坐中間；另外兩個還沒有人，顯示「等待加入」，用透明度慢慢呼吸（1.2 秒淡出、1.2 秒淡入，數值照 TMDC_Zombie）。
點空位就換過去：主角、座位面板、金幣飛回的位置、獎圈、露台的火光一起滑到那一邊，鏡頭不動；表演中點的話先記著，演完自動換過去。
目前是單機，所以空位一直是空的。程式在 [js/seats.js](js/seats.js)，三個座位的位置在 [js/config.js](js/config.js) 的 `CFG.seats`，樣式在 [css/style.css](css/style.css) 的 `.seat-wait`。

## 獎圈與入帳

每贏一筆獎，玩家座位上方就跳出一個獎圈：圓框裡是那隻怪物的頭像（跟自動面板同一張圖），底下是金額。
位置、節奏和動畫照公司的 DragonTycoon3：

- 六格排成「凸」字，先補空格，六格都滿了就從第一格開始輪流換掉；最後一個獎圈出來 1.5 秒內沒有新的，就整組一起收掉。
- 框分三級：未滿 ×10 銅框、×10 以上紫石框、×25 以上金框加金葉（跟 BIG WIN 橫幅的門檻一樣）。
- 位置、停留時間、分級都在 [js/wincircle.js](js/wincircle.js) 開頭。

**大獎不提前暴雷**：有特殊表演的怪物，總獎金在觸發時就決定了，但先保留著（`G.holdPrize`）。
演出中噴的金幣只是效果，金幣餘額不會動；等表演結束、BIG WIN 橫幅或總結面板開始退場時才一次入帳、跳獎圈（`G.settlePrize`）。
沒有橫幅的小獎在表演結束時入帳。演出中另外打死的一般怪物照常當下入帳。
送排行榜的積分在觸發時就先記下，演到一半離開也不會少。

## 擴散彈

第二種攻擊方式，規則與節奏參考 TMDC_Zombie 的「進化脈衝炮」（`BulletDefine.BT_AdvancedBullet`、`BulletManager:CreateLightningFishList`）。

- **先集氣再出手**：魔杖舉起來集氣 `charge` 秒，集滿才射出一顆紫色的能量球；開始集氣後放開也會射出這一發。
  兩發之間隔 `interval` 秒（0.4 秒，跟參考專案一樣；一般光彈是 0.16 秒）。集氣途中切換武器、或鎖定／自動的目標消失，這一發就收掉，不扣費。
- **會追蹤**：能量球飛得比一般光彈快（×1.2），會轉彎追向出手時指標壓到的那隻怪物（鎖定／自動模式追鎖定目標）。
- **連鎖擴散**：命中後電弧竄向主目標周圍 `range` 公尺內最近的 `count` 隻，越遠的越晚被電到。
- **費用與派彩**：每發扣 `押注 × cost`（12 倍），平分給主目標與被波及的每一隻，各自以 `RTP ÷ 倍率` 開獎、贏得 `分到的押注 × 倍率`
  —— 不論波及幾隻，期望報酬都跟一般光彈一樣。結果在命中當下就開好，被波及的怪物先保留（其他光彈打不到、表演不會抓走），
  等電弧抵達才演出；電到特殊生物一樣會觸發牠的表演。
- 可以跟鎖定、自動一起用。數值在 `CFG.spread`，特效在 [js/fx.js](js/fx.js) 的「擴散彈」段落。
- **特效的做法**（要的是「東西真的在場景裡」的立體感，所以不用光環、繞行的光點、旋轉的星芒這類貼在畫面上的圖示）：
  - 能量球是一顆**球體網格**（`orb()`），不是一張發光的貼圖：亮度由球心往輪廓遞減 —— 正中央一小顆白熱的核，球身只剩一層薄薄的紫
    （加色混合，看得到後面的地板與怪物），最外緣再亮一圈勾出輪廓；球面上兩層電漿絲有視差，球一移動就錯開。
    調亮度時注意著色器裡寫的是**線性值**：過了色調映射 0.45 就已經接近白，球身要壓在 0.1～0.3，不然整顆會被洗成一片白。
  - 閃電是程式算出來的**折線**（`fx.arc()`：中點位移、會分岔、沿同一條路徑反覆放電），用面向鏡頭的帶狀網格（`strip()`）畫，
    有遠近、會被前面的東西擋住；打到地面會貼著地面竄。被電到的怪物身上有電流爬（`fx.electrify()`）並整隻閃紫。
  - 能量球把命中特效那盞點光源帶在身上飛，地板的反光與路過的怪物都跟著亮；命中時像閃電一樣連閃幾下。
  - 實測（Intel 內顯、1920×1080、FXAA）連續開火時每幀耗時跟改之前沒有可分辨的差別。
- 音效是 `spread.charge`（集氣）、`spread.cast`（出手）、`spread.hit`（命中）、`zap`（電弧）四組：低頻厚實的能量爆破＋雷擊的爆裂聲，
  整組刻意不用帶音高的素材（鈴聲、合成器滑音），4 kHz 以上幾乎不留 —— 每 0.4 秒一發，高頻的音階一直響會很吵。

## 金碟遊樂場（GoldSaucer）

- **不用紅鑽**：遊戲用體驗金幣（`startBalance`，不夠時自動補 `refill`），`goldsaucer.json` 沒有宣告 `currency`。
- **積分**：擊殺得分 ＝ 押注 × 倍率 × `CFG.scoreK`（目前 10），特殊表演波及的也算。積分一路累加，存在平台雲端存檔（key `score`），
  並送到排行榜（平台每人保留最高分；總分只增不減，所以榜上就是累積總分）。有新分數時每 15 秒送一次、切到背景與離開前也會送。遊戲畫面上不顯示積分。
- 沒登入（試玩）時積分只存在這台裝置，不能上榜；直接開 `index.html`（沒有平台）時存在本機 localStorage。
- 程式：[js/platform.js](js/platform.js)（SDK、存檔、送分）、[js/rankpanel.js](js/rankpanel.js)（排行榜面板，前 10 名＋自己的名次；目前遊戲裡沒有入口，`index.html` 也沒有載入）。
- **上傳包**需保留 `assets/worlds/Moonkeep_v3.glb`、`assets/worlds/Square_v2.glb`、`assets/worlds/Shrine_v3.glb`、`assets/worlds/AstrolabeHall_v2.glb`、`assets/worlds/Veilmoor_v3.glb`、`assets/worlds/RoyalLibrary_v1.glb`、`assets/models/miser/Miser_v13.glb`、`assets/models/wraith/Wraith_v5.glb`、`assets/models/treant/Treant_v5.glb`、`assets/models/dryad/Treant_v6.glb`、`assets/models/gargoyle/Gargoyle_v4.glb`、`assets/models/werewolf/Werewolf_v4.glb`、`assets/models/snowling/Snowling_v4.glb`、`assets/models/pumpkin/Pumpkin_v4.glb`、`assets/models/wizard/PlayerWizard_v6.glb`、`assets/models/brownie/Brownie_v5.glb` 和 `assets/models/cockatrice/Cockatrice_v4.glb` 的相對路徑，少一個就會載入失敗。略過開發用的 `tools/`、`開啟遊戲.cmd` 與 `README.md`。封面是根目錄的 `cover.jpg`（1600×1000），
  設定在 [goldsaucer.json](goldsaucer.json)（橫向、16:9）。
- **更新平台上的版本**：點兩下「上傳平台.bat」。選版本（目前的資料夾或 main）→ 打包試開 → 確認 → 輸入平台密碼 → 上傳並核對線上版本。平台不用審核，傳完立刻上線。
  密碼不會寫進專案；選擇記住的話由 Windows 加密存在 `%LOCALAPPDATA%\ChineseFish`，執行 `上傳平台.bat --forget` 清除。平台一個帳號只能登入一處，上傳後瀏覽器要重新登入。
- **要自己手動上傳時也一律先打包**：`node tools/pack_upload.js <輸出資料夾>`（後面加 commit 或 `main` 就打包那個版本），再上傳輸出資料夾的內容，不要直接傳專案資料夾。
  它會挑出要上傳的檔案、把 GLB 壓縮（平台會自動壓 `.js`，但不壓 `.glb`），然後實際開一次確認能玩、網格與頭像沒有過期。
  壓縮後檔名與路徑不變，遊戲下載後由 [js/gunzip.js](js/gunzip.js) 自動解開；專案裡的 GLB 維持原檔。

## 生物與倍率

| 生物 | 倍率 | 說明 |
|---|---|---|
| 咒語飛書 | ×2 | 成群飛行、拍動書頁的魔法書 |
| 林地妖精 | ×3 | 發著磷光的小妖精 |
| 灰林鴞 | ×5 | 抓著信卷的貓頭鷹信使 |
| 南瓜小怪 | ×5 | 平時側滾，偶爾轉身向前翻滾或躍起，擊倒時整顆炸開：瓜殼、碎瓜肉、汁液和火星往外噴，落地消融 |
| 布朗尼家精 | ×8 | 提著燈的家事小精靈（蘇格蘭民間傳說） |
| 小雪怪 | ×8 | 四隻一隊走過場地，隊尾偶爾停下來嗅聞，再用碎步追上 |
| 石像鬼 | ×12 | 從城牆上活過來的石雕，在空中盤旋（哥德建築的滴水嘴獸） |
| 黑袍幽魂 | 平均 ×15 | 擊殺觸發「靈魂鎖鏈」 |
| 貪婪寶箱 | 平均 ×15 | 長了腳與利齒的寶箱。擊殺觸發「貪婪開箱」：鏡頭推到箱子正前方後定住，箱子集氣（抖動、光往縫裡吸）→ 噴出光柱，金幣、寶石、金屑狂噴一地，一輪比一輪憋得久、噴得兇，共 3～7 輪；最後一輪集氣接不上、噴光失敗冒煙收場。鏡頭回到平常視角後跳出總結面板滾分。表演與滾分期間暫停玩家施法 |
| 雞蛇 | 平均 ×20 | 雞首蛇尾（歐洲中世紀傳說）。擊殺觸發「石化凝視」：全場怪物變成石像、定住數秒 |
| 古樹人 | 平均 ×25 | 擊殺觸發「根脈纏繞」 |
| 樹精 | 平均 ×25 | 站姿伸手施法，擊殺觸發「根脈纏繞」 |
| 月夜狼人 | 平均 ×30 | 擊殺觸發「月下狂獵」：長嚎之後一隻接一隻撲殺 |
| 山丘巨人 | 平均 ×40 | 擊殺觸發「巨石骰寶」：砸出兩顆點數骰與一顆倍數骰，點數合計 × 倍數 = 總倍率；全程電影運鏡，期間暫停玩家施法 |
| 鐵鍊守財奴 | 平均 ×60 | 駝背的老守財奴，揹著比自己還大的錢袋、手銬拖著鐵鍊。擊殺觸發「斷頭抽牌」：錢袋裡藏著五張牌，抽到數字牌拿走獎金的倍數，抽到鬼牌斷頭刀落下 |
| 古龍 | 平均 ×100 | 四足有翼的西方龍。擊殺觸發全場表演「龍焰拉霸」：升空飛到中庭上空朝地面噴火（燒到的怪物當場派彩）→ 盤旋 → 俯衝重擊地面，四周城牆崩落的石塊與建材被魔力托起、一塊一塊拼成一座石造拉霸機 → 古龍落在機台頂上，每朝爐口噴一次火轉一次（預設三次，3×1 牌面），牠剩下的倍率全部從拉霸派出來；全程電影運鏡、暫停玩家施法 |
| 九頭蛇 | 平均 ×200 | 希臘神話的多頭蛇。擊殺觸發全場表演「九首輪噬」：九顆頭輪流出擊、逐一被落雷斬落，每顆頭石化、重鑄成一塊石板，嵌進露台前升起的石輪；九格嵌滿後轉大獎轉盤「星輝命輪」（預設轉三次）。全程電影運鏡，期間暫停玩家施法 |

標「平均」的是**特殊生物**：擊殺的那一刻抽出這場表演的總倍率（分佈的平均值剛好等於表列倍率），
表演中被波及的生物各自拿走自己的倍率，剩下的算在主角身上 —— 不論波及幾隻，總派彩都是 `押注 × 總倍率`，期望報酬不變。

- **石化（定身）**：雞蛇的凝視會讓場上所有怪物變成石像、停在原地約 6.5 秒（`STONE_T`，在 [js/shows.js](js/shows.js)）。
  石像照樣打得到，擊殺機率不變 —— 只是這幾秒牠們不會跑掉，是玩家集中火力的機會。
  定身期間畫面最上方會顯示**技能提示與倒數讀條**（「石化凝視・全場定身」＋剩餘秒數，最後 1.5 秒轉紅閃爍），
  石像身上也會飄石粉 —— 讓玩家一眼看出這是技能效果，不是卡頓。之後若新增其他全場性的狀態，設定 `SG.shows.field` 就會沿用同一條讀條。
- **貪婪寶箱**沒有波及其他生物，整場的倍率都是牠自己的，只是拆成每次噴光派一份（總倍率越高噴越多次，越後面越多）；最後那次失敗的集氣不派彩。
- **九頭蛇**自己的那一份也是分次派的：前八顆頭每斬落一顆派一小份（2%～4.8%，越後面越多，合計約 27%），
  剩下的七成多全部交給大獎轉盤**「星輝命輪」**（[js/wheel.js](js/wheel.js)）：
  - 石輪一開始只有**鏤空的框架**（九格連底板都沒有）。每斬落一顆頭：頭被拋向石輪上空、一路石化 →
    懸在格子前上方碎裂、燒成綠色的餘燼，從餘燼裡凝出一塊扇形石板 → 猛地撞進其中一格（哪一格是亂數），獎項的字當場烙上去。
    開場不急：鏡頭先緩緩滑到露台側邊，看著石輪升到定位、停一拍，才轉向九頭蛇；
    只有第一顆頭慢慢來，鏡頭長焦跟拍它變成石頭、重鑄成石板的整個過程；剩下八顆一顆接一顆快速帶過（約兩秒半斬完）。
    斬落之後脖子不會馬上倒：先往後一仰、抽打翻捲，沒了力氣才癱下去，旁邊的頭會嚇一跳（[js/creatures/hydra.js](js/creatures/hydra.js) 的 `hkDur`）。
    最後一顆頭落地後身體分段倒下：踉蹌、前膝跪地 → 胸口 → 臀部 → 尾巴（同檔的 `fallPose`、`def.fallAt`），脖子整條躺平，鏡頭看完才轉去石輪。
  - 九格 = 五格金幣、兩格乘倍（×2、×3，乘的是轉盤上已經拿到的金幣）、兩格「再轉 +1」。預設轉三次，
    轉到哪一格是先排好的劇本，總和一定等於剩下的倍率（`planWheel`，在 [js/shows.js](js/shows.js)）。
  - 刻字是鎏金的貼花，平常不發光；轉動時只有指針底下那一格亮，停下來時中獎的那一格大亮、其他格暗下去。
  - 指針是一顆切過的星藍水晶：鎏金的鷹爪鑲座扣著它，背後一彎新月，吊在鍛鐵尖拱（拱頂一枚八芒星、兩側卷飾）底下。
    水晶裡有一道往尖端流動的光芯，切面偶爾閃星芒，光會映在底下的石環上；停下來時它染上中獎那一格的顏色（金／紫晶／翠玉），下一轉開始才變回星藍。
  - 轉動時石輪兩側的銅煞車塊與指針會噴出火花、石粉與碎石，轉得越快噴得越兇；
    石輪順時針轉，火花逆著轉動的方向往後甩（指針那裡往左、左側往下、右側往上）。
  - 從石輪升起到轉完，玩家都不能施法（`G.noFire`）。剩下的倍率太少（低於 ×6）就不升石輪，剩下的在九頭蛇倒下時一次派完。

## 數值在哪裡改

全部在 [js/config.js](js/config.js)：`rtp`、押注級距、每種生物的倍率／速度／場上數量／大小、擴散彈（`spread`）。
特殊表演的倍率分佈在 [js/shows.js](js/shows.js) 開頭的 `TABLE`。

## 程式結構

```
index.html          頁面與 HUD
開啟遊戲.cmd        在 Windows 啟動 tools/serve.js 並開啟本機遊戲
css/                HUD 樣式
assets/worlds/Moonkeep_v3.glb  暗夜古堡的風化石牆、迴廊、露台與兩尊月鑰守門人
assets/worlds/Square_v2.glb  老城廣場的場景模型
assets/worlds/Shrine_v3.glb  月桂祭壇的場景模型
assets/worlds/AstrolabeHall_v2.glb  星盤宴會廳的場景模型
assets/worlds/Veilmoor_v3.glb  紫霧墓園的場景模型
assets/worlds/RoyalLibrary_v1.glb  皇家魔法圖書館、懸浮魔法書與 PBR 貼圖
assets/pack_veilmoor.js  墓園天空、月面、遠山、地表與風場貼圖
assets/pack_library.js   皇家魔法圖書館的四幅手稿合併貼圖
assets/models/miser/Miser_v13.glb  鐵鍊守財奴 V13 模型、骨架、動畫與 PBR 貼圖
assets/models/wraith/Wraith_v5.glb  黑袍幽魂 V5 模型、骨架、動畫與 PBR 貼圖
assets/models/treant/Treant_v5.glb  古樹人 V5 模型、骨架、動畫與 PBR 貼圖
assets/models/dryad/Treant_v6.glb   樹精 V6 模型、骨架、動畫與 PBR 貼圖
assets/models/gargoyle/Gargoyle_v4.glb  石像鬼 V4 模型、骨架、動畫與 PBR 貼圖
assets/models/werewolf/Werewolf_v4.glb  月夜狼人 V4 模型、骨架、動畫與 PBR 貼圖
assets/models/snowling/Snowling_v4.glb  小雪怪 V4 模型、骨架、動畫與 PBR 貼圖
assets/models/pumpkin/Pumpkin_v4.glb    南瓜小怪 V4 模型、動畫、PBR 貼圖與逐幀滾動距離
assets/models/wizard/PlayerWizard_v6.glb  玩家巫師 V6 模型、骨架、動畫與 PBR 貼圖
assets/models/brownie/Brownie_v5.glb  布朗尼家精 V5 模型、骨架、動畫與 PBR 貼圖
assets/models/cockatrice/Cockatrice_v4.glb  雞蛇 V4 模型、骨架、動畫與 PBR 貼圖
js/gargoyle_light.js  石像鬼翼膜裂紋及雙眼的藍光控制
assets/ui/          HUD 與自動面板的圖、點陣數字（由 tools/ui_sprites.js 產生）
js/gunzip.js        解開壓縮過的 GLB（內建解壓；舊瀏覽器用自己寫的，`?gunzip=js` 可強制使用）
js/preload.js       載入畫面（魔法陣、進度條）與資源包的背景下載：頁面一打開就顯示，下載進度是真實的
js/config.js        全域設定、生物數值、相機
js/assets.js        解析 GLB 與資料包內的貼圖和模型
js/gfx.js           渲染管線（HDR、MSAA、泛光、色調映射）
js/sdf.js           SDF 雕塑系統：用數學形狀「捏」出生物，轉成帶骨架的網格（平常讀預先烤好的 assets/pack_sculpt.js）
js/cmat.js          生物材質（細節貼圖、受擊閃光、死亡時化成灰燼、只打在怪物身上的角色光）
js/kit.js           生物共用工具
js/creatures/*.js   每種生物的外形與動畫
js/wizard.js        玩家巫師的場景背光、即時瞄準、揮杖與衣料擺動
js/warp.js          換場的轉場：兩種共用的時間軸與切換，以及黑洞（全螢幕 shader；只在換場那 4.1 秒執行）
js/rift.js          換場的第二種轉場：裂縫（把舊場景變成書頁撕開；只在換場那 3.2 秒執行）
js/env.js           場景：城堡中庭、遠景、天空、火盆、燈光
js/castle.js        古堡的模型材質與火盆位置
js/hall.js          星盤宴會廳的石板、燭火、星盤指針與室內照明
js/veilmoor.js      紫霧墓園的動態雲影、滿月、低霧、草地與燭火
js/library.js       皇家魔法圖書館：緞面大理石地板（光影載入時烘一次）、木作與黃銅的 PBR 材質、窗光、懸浮書與燈光
js/worlds.js        場景輪替、老城廣場與月桂祭壇的環境光及地面材質
js/shrine.js        月桂祭壇的藍調暮色、火盆光暈、拱廊、石階、地坪鑲花、薄霧與櫻花
js/fx.js            粒子、光束、金幣、擴散彈的電漿球與閃電
js/shows.js         特殊生物的表演
js/dice.js          巨石骰寶的骰子（模型、發光貼花、翻滾的劇本）
js/wheel.js         九頭蛇的大獎轉盤「星輝命輪」（石輪模型、鎏金刻字、頭變成石板的過程、轉動與摩擦特效）
js/uikit.js         點陣數字的排字、介面圖片快取
js/wincircle.js     獎圈：座位上方的六宮格
js/overlay.js       2D 疊加層（鎖定準星、贏分飄字、表演標題）
js/game.js          遊戲邏輯（出怪、瞄準、光彈、命中、派彩、鎖定與自動）
js/portraits.js     怪物頭像：用 3D 模型各拍一張去背的圖（平常讀預先拍好的 assets/pack_portraits.js）
js/autopanel.js     自動面板
js/platform.js      金碟遊樂場 SDK：積分、雲端存檔、送排行榜
js/rankpanel.js     排行榜面板（目前沒有載入）
js/helppanel.js     BOSS 說明頁（開獎畫面在 assets/help/，由 tools/help_shots.js 從遊戲裡拍）
js/devpanel.js      開發人員面板（右上角的「開發」鈕：出獎模式、召喚怪物）
js/sfx.js           音效引擎（Web Audio：混音表、分組與閃避、左右聲道、持續音；怪物動作與腳步在這裡看狀態自動配音）
js/bgm.js           背景音樂（assets/audio/bgm.mp3 無縫循環、跟著音效開關）
js/main.js          啟動、輸入、主迴圈
goldsaucer.json     平台設定（入口、封面、橫向）
cover.jpg           平台封面（遊戲場景直接拍的）
tools/              資源下載與打包（開發用，遊戲本身不需要 node）
```

開發用網址參數：`?showcase=all`（所有生物排排站）、`?showcase=giant`（單看一種）、`?demo=dragon`（開場直接觸發表演，可加 `&T=300` 指定總倍率）、
`?only=hydra`（場上只出這一種）、
`?lod=1`（生物用原始雕塑精度）、`?low=0`（九頭蛇、山丘巨人、古龍、林地妖精、咒語飛書、灰林鴞、貪婪寶箱，以及骰子、星輝命輪、龍焰石機、處刑台用回原本的面數；預設是低面數版：前三隻不到 1 萬面、妖精、飛書、灰林鴞不到 4 千面、寶箱不到 7 千面，三顆骰子合計與處刑台各不到 7 千面、命輪不到 1 萬面、石機約 3.3 萬面，由 `node tools/bake_slim.js` 產生，改了形體要重做；黑袍幽魂與布朗尼家精的減面版直接就是 GLB，由 `node tools/slim_glb.js` 產生；古樹人、樹精技能的魔藤和金幣也一起用回原本的，金幣現在一枚 80 面、原本 504 面）、`?blood=1`（打開 3D 血珠，見下面古樹人那一段）、`?scale=1`（固定解析度）、`?level=0..3`（固定畫質階梯）、`?gpu=high|low|mobile`（強制獨顯／內顯／手機設定）、`?despeckle=0`（關掉去孤立亮點濾鏡，用來對照）、`?merge=0`（怪物、主角、場景的材質都不合併，用來對照）、`?sharp=0`（手機的銳利化強度，0 = 關掉）、`?warp=rift`（換場用裂縫，`hole` = 黑洞）、
`?char=0`（關掉怪物的角色光，對照用）。

**角色光**（`SG.CFG.charLight`，[js/config.js](js/config.js)）：場景照月光與火光，怪物另外補一盞鏡頭左上前方的主光和一點中性補光，
只加在怪物的材質上（[js/cmat.js](js/cmat.js)），所以牆、地板、天空的夜景明暗完全不變，怪物原本的顏色看得出來。
巫師、拉霸機、石輪、骰子這些道具不吃角色光（材質選項 `charLight: false`）。黑袍幽魂 V2 使用 0.78 倍角色光，提燈的冷光只照亮持燈的幽魂。

**開發人員面板**（[js/devpanel.js](js/devpanel.js)）：畫面右上角的「開發」鈕，按一下展開、再按一下或 Esc 收起來，開著照樣可以施法。

- **出獎模式**：開關。開著的時候每一發光彈打到誰就擊殺誰（擴散彈波及的也是），用來看擊殺與特殊表演；
  「開發」鈕會亮橘光提醒。積分照常算、照常上排行榜。開遊戲時**預設開啟**（[js/config.js](js/config.js) 的 `forceWin`；網址 `?win=0` 可以關掉）。
- **禁生怪物**：開關。開著就不再自動出怪、場上也清空，用來量場景本身的繪製次數（看右上角資訊列的 draws）。表演中先記著，演完才清；關掉馬上補滿。
  「召喚」照樣可以放，場景先清空再召喚一隻，多出來的就是牠的份量。不會記住，重新整理就恢復出怪。
- **禁生特定怪物**：按「選擇」打開勾選清單（格子跟自動面板一樣，每隻一個勾選框），有勾的才會生。取消勾選，那一種就不再出現、場上的也馬上清掉（表演中等演完才清），其他照常；勾回來馬上補滿。
  用來量某一種怪物的效能：看右上角資訊列在勾與不勾之間差多少，或按「全不選」再勾一種，就只出那一種。清單會記住（重新整理還在），目前禁了幾種標在「開發」鈕的角落。
- **關閉陰影**：開關。開著時場景與怪物都不投影子，用來比較陰影吃多少效能（看右上角資訊列的 FPS、draws 與 tris）。切換當下不會卡；不會記住，重新整理就恢復有陰影。
- **召喚怪物**：下拉選單挑種類（會記得上次選的），按「召喚」立刻在場中央放一隻，可以連按。
- **切換場景**：「古堡／廣場／祭壇／宴廳／墓園／圖書館」六顆按鈕，按了就開始轉場、切過去，亮的是目前的場景。表演進行中先記著，演完才切；切過去之後自動輪替重新計時。
  換過去之前再按目前的場景 = 取消，轉場會倒著收回去。
- **轉場效果**：「黑洞／裂縫」二選一，亮的是目前選的。這裡只是選擇，按上面的場景按鈕就看得到，自動輪替也用同一種；正在播的那一次照原來的播完。
  選擇會記住，但只在開著開發工具時套用。正式的預設在 [js/config.js](js/config.js) 的 `warp`（`'hole'` 或 `'rift'`），網址加 `?warp=rift` 可以臨時指定。
- 要對玩家隱藏：把 [js/config.js](js/config.js) 的 `devTools` 改成 `false`（之後網址加 `?dev=1` 仍可叫出來；`?dev=0` 則是暫時隱藏）。

## 音效

一首背景音樂，加上音效：介面、施法與命中、13 種怪物的叫聲與倒地、大傢伙的腳步、金幣與贏分、8 段特殊表演與大獎轉盤的每一個動作、換場的黑洞與裂縫，約 190 種、303 個變體。

- **引擎**：[js/sfx.js](js/sfx.js)。開頭的混音表（`cue(...)`）就是每個聲音的音量、分組、同時幾個、最短間隔、音高隨機幅度；要調大小聲改這裡。
  分組是介面／施法／怪物／表演／贏分，最後經過限制器，疊再多也不會破音。大獎與表演的高潮會把施法、命中聲暫時壓低（閃避），重點才聽得清楚。
  聲音依畫面上的位置分左右、依距離衰減；同一種聲音有好幾個變體輪流挑、音高也會小幅隨機，連續施法不會像機關槍一樣單調。
- **素材**：`assets/pack_sfx.js`（約 4 MB，單聲道 mp3 以 base64 內嵌，雙擊 `index.html` 也能用），由 [tools/sfx_build.py](tools/sfx_build.py) 產生：
  從網路上的 CC0 素材取段落、修剪、變速、濾波、加殘響、多層疊合（例如龍吼是三段吼聲移調疊起來，再加合成的低頻），
  再把每個變體的響度對齊（最大瞬時響度 −14 LUFS、峰值 −1.5 dBFS）。持續音（龍焰、收鍊、石輪轉動、全場定身…）都做成無縫循環。
- **滾分**：`SG.sfx.roll(id, dt, 進度, 級數)` 每幀呼叫，金額停下時呼叫 `SG.sfx.rollEnd(id)`。底是老虎機掉硬幣的循環（`roll.loop`），上面一枚一枚落下大金幣（`roll.tick`，越滾越密），
  升級後疊上金幣瀑布（`coin.rain`），落定時一整袋倒下來（`roll.dump`）。份量來自 200～1400 Hz 與每一枚的低頻悶響；音高幾乎不動，往上爬會變成音階。
- **試聽**：建置後每個素材的 mp3 放在 `tools/raw/sfx_out/<名稱>_<變體>.mp3`；遊戲中可在主控台 `SG.sfx.play('dragon.roar')`。
- **重做**：`python tools/sfx_build.py --fetch`（下載原始素材到 `tools/raw/sfx/`），再 `python tools/sfx_build.py`；
  只重做某幾個：`python tools/sfx_build.py ui.click hit`。需要 Python 3、numpy、scipy、ffmpeg。
- **背景音樂**：`assets/audio/bgm.mp3`（AI 生成的配樂，約 2 分 28 秒），由 [js/bgm.js](js/bgm.js) 循環播放。
  檔案是從原始的 BGM.mp4 轉的：裁掉頭尾的靜音、左右混成單聲道、加大到約 −18 LUFS（原檔只有 −33），約 1.1 MB：
  `ffmpeg -ss 0.63 -t 147.72 -i BGM.mp4 -vn -af "pan=mono|c0=0.5*c0+0.5*c1,volume=16.5dB,afade=t=in:d=0.015,afade=t=out:st=147.42:d=0.3" -c:a libmp3lame -q:a 5 -map_metadata -1 bgm.mp3`。
  快播完、結尾還在自然淡出時就從頭接上，循環聽不到空白。跟音效共用喇叭鈕／`M` 鍵；音量是 `js/bgm.js` 開頭的 `vol`（主控台改 `SG.bgm.vol` 可以即時試聽，
  `SG.bgm.seek(140)` 跳到結尾前聽接縫）。換曲子：覆蓋 `assets/audio/bgm.mp3` 即可，長度不限。

## 效能

啟動時會偵測顯示卡：獨立顯卡用四倍多重取樣與柔邊陰影；整合式顯示卡（內顯）自動改用 FXAA 與較便宜的陰影取樣。
手機與平板看裝置判斷（iPhone 只回報「Apple GPU」，認不出型號），一樣走輕量設定，合成時再做一點銳利化（`CFG.mobileSharp`）。
手機的解析度固定 1600×900（`CFG.mobileW`），不看幀數：掉幀、直拿、畫面框變小都不降。
電腦執行中若持續掉幀，會沿著「畫質階梯」自動調降（先換抗鋸齒方式，再降渲染解析度，最低 80%），順了再升回來：特效高峰過後最多等 10 秒就升一級，不會玩久了卡在低解析度。
右上角的資訊列會顯示目前的 FPS、繪製次數、三角面數、實際渲染解析度，以及程式每幀花的毫秒數（毫秒數很小卻掉幀，就是顯示卡來不及）。手機多一項：這半秒內最慢的一幀。

載入與繪製的加速都在 [js/perf.js](js/perf.js)：

- **雕塑網格預先烤好**（在 [js/sdf.js](js/sdf.js)，不在 perf.js）：飛書、妖精、貓頭鷹、寶箱、巨人、古龍、九頭蛇，以及骰子與轉盤的石件，共 31 塊，存在 `assets/pack_sculpt.js`（6.5 MB，gzip 傳輸約 2.5 MB）。
  讀檔時用形體的指紋比對，改了形體忘了重烤也不會顯示舊外形，那幾塊會退回現場雕，只是載入變慢，主控台會提醒。`?bake=0` 可以全部現場雕，用來對照。
- **怪物頭像預先拍好**（在 [js/portraits.js](js/portraits.js)）：16 張存在 `assets/pack_portraits.js`（約 0.6 MB）。再次開啟約快 0.4 秒；第一次開啟幾乎沒差（貼圖上傳顯示卡的工作移到後面的「準備各個場景」）。
  取景、模型檔或雕塑外形改過的，那幾隻會退回載入時現場拍，主控台會提醒；只改材質、貼圖內容（檔案大小沒變）或姿勢時遊戲看不出來，要自己重拍。`?portraits=live` 可以全部現場拍，用來對照。
- **每隻怪物只有一張貼圖**：十隻 GLB 怪物與貪婪寶箱的木箱，由 `node tools/cut_maps.js` 把顏色圖拼成一張，凹凸畫進顏色，粗糙與金屬改成每種材質一個值，材質只留看起來真的不同的（共 68 → 31 種、貼圖 69 → 11 張、約 33 → 17 MB）。配方在 [cut_maps.json](tools/cut_maps.json)；重做時會自動先跑減面工具。
- **怪物材質合併**（[js/slotmat.js](js/slotmat.js)）：一隻怪物身上的好幾種材質用同一支著色器一次畫完，每隻只要 2 次繪製（畫面、影子）。貼圖維持原尺寸，不放大。`?merge=0` 可以關掉對照。省到的主要是程式送資料的時間，顯示卡的時間跟不合併差不多。
- **主角與場景也合併**（同一支 [js/slotmat.js](js/slotmat.js)，`S.scene`、`S.tint`、`S.flats`）：主角 2 種材質併成 1 種。每個場景把不透明的部位併成一種、鏤空的植物併成一種，只差顏色的石材把顏色寫進頂點。
  沒有怪物時的繪製次數（1080p，含影子與 13 次後製）：古堡 51 → 26、廣場 49 → 25、祭壇 39 → 29、宴會廳 38 → 23、墓園 54 → 26。
  - 鏤空的植物要排在建築前面畫，被葉子擋住的牆才不用算。
  - 祭壇的櫻花與矮灌木分開繪製。櫻花使用 `tools/slim_worlds/sakura.png`，重建時嵌入場景模型，執行遊戲時不必另載。樹冠、薄霧與落花跟隨場景時間，轉場時隨祭壇一起隱藏。
  - 祭壇的圓拱由 `tools/slim_worlds/shrine_arch.js` 建立，接在直達橫樑的柱身內側。兩座石門各以柱底中點為中心等比縮至 92%。階梯和神壇包邊共用一個網格，火盆光暈另畫一次。兩側地坪的弧形石板由材質繪製，保留怪物通行的平面。可用 `?world=shrine&cycle=0` 檢視完整效果。
  - 遠山、高塔與浮島使用 `tools/slim_worlds/shrine_vale.webp`，重建時會嵌入場景的 Horizon 材質。天空依視線方向取樣，遠處的山谷依相機位置投影。前方三層山坡由 `js/shrine.js` 的 `foothills` 建立，依距離混入流霧並合併為一次繪製。
  - 重建祭壇時，`tools/slim_worlds/shrine_statue.js` 讀取同目錄的 `MourningWizard.glb`，將巫師像、尖拱和底座放入中央石台，再依遊戲鏡位精簡幾何。底色、法線與粗糙度金屬度貼圖都嵌入場景模型。
- **著色器不要用 `flat varying`**：Windows 的 Chrome（Direct3D）會替每個三角形多跑一段幾何著色器，怪物的顯示卡時間變成 1.6 倍。
- **場景裡不要有透光材質**（`transmission` 大於 0）：只要一個，three.js 就把整個場景多畫一遍。匯入新的 GLB 場景時要檢查，玻璃改用半透明（見 [js/castle.js](js/castle.js) 的提燈）。
- **著色器同時編譯**：`perf.programs` 先空跑一幀，把全部著色器交給瀏覽器同時編譯再等結果。這需要改 three.js，所以 `lib/three.min.js` 有兩處修改（寫在檔頭），換版本時要重新套用。
- **骨架資料先送完再畫**：這一幀所有骨架排進同一張貼圖，開始畫之前一次送完（原本每幀要改四、五十張），三張輪流用，避免手機為了改一張還在用的貼圖而停下來等。
- **手機照著色器排序**：電腦把怪物由近到遠畫，省下被擋住的光照計算；手機的顯示卡自己會處理遮擋，改成同一支著色器的排在一起，少換著色器、少重送燈光參數。
- **分批預畫**：`perf.warm` 把六個場景、所有怪物與表演道具分批畫過一次，遊戲中不會再臨時編譯。

## 版權與素材來源

- **所有名稱、角色、校名、校徽、配色皆為原創**，或取自公有領域的民間傳說與神話
  （布朗尼、樹人、巨人、妖精、幽魂、龍、石像鬼、雞蛇、狼人、九頭蛇、會咬人的寶箱）。
  石輪上的符文是古日耳曼的如尼字母與鍊金術記號（皆為公有領域），排列沒有意義、純裝飾。
  不使用任何既有影視／小說作品的名稱、角色、建築或設計。
- **鐵鍊守財奴 V13** 使用獨立的 [Miser_v13.glb](assets/models/miser/Miser_v13.glb)。檔內有 14,999 個三角面、21 段動畫、4 種材質與 1 張內嵌貼圖，無須額外的角色貼圖目錄。
  [config.js](js/config.js) 的 MISER_SCALE 為 1.30。角色基準倍率由 1.75 調為 2.275，處刑台和牌組同步放大。錢袋的受壓凹陷、袋尾隆起與拖曳動作已烘焙到模型，麻布的法線和環境遮蔽、粗糙度、金屬度合併貼圖也在 GLB 內。第 07 至 10 段由念力拖行，雙鏈自由擺動。第 11 段開始拽上台時才甩鏈，左、右鏈尾分別在第 8、14 幀扣住。
  [MiserGrip7.js](js/creatures/MiserGrip7.js) 在第 13 至 17 段依剩餘張數調整握姿與指腹陰影。抽到鬼牌時，所選牌的位置決定哪隻手主拉，兩次拉回後才鬆手。部署 V12 模型時請保留此腳本。
  第 19 段落刀命中時（從 0 起算第 11 幀），雙臂開始卸力，手腕與手指順勢下垂，手銬和鏈節一起擺動。頭部落入籃中時，下側耳朵受壓彎折，上側耳朵延遲下垂。第 20 段保留落籃姿勢，獨立眼球與頭部同步消融。
  [miser.js](js/creatures/miser.js) 控制骨架動畫和消融，[cmat.js](js/cmat.js) 為原有 PBR 材質加上角色光、受擊閃光和石化，[env.js](js/env.js) 產生共用環境反射。卡牌與處刑台由 [cards.js](js/cards.js) 和 [scaffold.js](js/scaffold.js) 建立。
- **黑袍幽魂 V5** 使用獨立的 [Wraith_v5.glb](assets/models/wraith/Wraith_v5.glb)。由 V3 的 14,584 面減到 7,901 個三角面（斗篷的貼圖重新攤平、細節烤進同樣大小的貼圖），檔內有 154 根骨骼、9 段動畫、4 種材質與 1 張貼圖。袖口和下襬的分片擺動已烘焙在動畫內。
  兜帽、袖口和下襬的深藍灰色已經乘進貼圖（原本是 `CinderWool` 材質的倍率）。改顏色直接改貼圖。
  [wraith.js](js/creatures/wraith.js) 為每隻幽魂建立獨立骨架和動畫播放器。靈魂鎖鏈從提燈掛點出發，依 [shows.js](js/shows.js) 的出鏈、收鏈和引爆時間播放動作。
- **古樹人 V5** 使用獨立的 [Treant_v5.glb](assets/models/treant/Treant_v5.glb)。由 V3 的 14,662 面減到 7,960 個三角面，檔內有 59 根骨骼、10 段動畫、4 種材質與 1 張貼圖。眼部由 `Watchfire` 材質直接發光，沒有眼球或瞳孔。
  [treant.js](js/creatures/treant.js) 用第 04 段播放巡場砸地。擊殺時切到第 05 段，在 0.95 秒張開雙掌貼地，接第 06 段持續施法。[shows.js](js/shows.js) 從兩掌中心放出魔藤，處理牽引與派彩。
  魔藤一根短的 116 面、高的 142 面（原本 1,036／1,328 面），發光的紋路由著色器直接畫在藤身上。3D 血珠（[blood.js](js/blood.js)）最多 1,224 顆、約 7.8 萬面，預設關掉（`config.js` 的 `bloodDrops`）；藤上裹的血照樣有。
- **樹精 V6** 使用 [Treant_v6.glb](assets/models/dryad/Treant_v6.glb)，由 V4 的 14,978 面減到 7,708 個三角面（遊戲裡畫 7,982 面），含 107 個骨架節點、10 段動畫、3 種材質與 1 張貼圖。02 由十條根交替蠕行，04 與 05 站直、右手前伸半握，雙手分指施力。眼睛與笑口分開發光。
  樹精和古樹人共用「根脈纏繞」的倍率表與演出。樹精在巡場 1.32 秒取 `groundCast`、擊殺 0.95 秒取 `groundShow` 的地面座標，手掌位置獨立。吸收完成才從 06 轉入 09 或 10 倒地。
- **石像鬼 V4** 使用 [Gargoyle_v4.glb](assets/models/gargoyle/Gargoyle_v4.glb)，內含 11,046 個三角面、31 根骨骼、6 段動畫、2 種材質與 1 張貼圖。裂紋與眼睛的藍光藏在這張圖的透明度裡。
  [gargoyle.js](js/creatures/gargoyle.js) 混合振翼、滑翔、咆哮、受擊與墜地動作。遊戲依鏡頭位置即時計算回首角度，預錄的 03_Gaze 留給模型檢視器。
  [gargoyle_light.js](js/gargoyle_light.js) 讓翼膜裂紋以 3.2 秒為週期明暗交替，每隻各有相位。雙眼維持藍光，與裂紋一起在墜地時熄滅。
- **雞蛇 V4** 使用 [Cockatrice_v4.glb](assets/models/cockatrice/Cockatrice_v4.glb)，由 V2 的 11,366 面減到 5,966 個三角面，含 36 根動作骨、4 個掛點、8 段動畫、2 種材質與 1 張貼圖。
  用 `?showcase=cockatrice&act=1&sway=0` 查看展翼啼叫，或用 `?only=cockatrice` 查看行走。石化凝視在第 1 秒從 `gazeSocket` 發射，動作由 `06_Gaze` 銜接左右倒地。目標選擇、定身時間與派彩仍由 [shows.js](js/shows.js) 控制。
- **小雪怪 V4** 使用 [Snowling_v4.glb](assets/models/snowling/Snowling_v4.glb)，由 V2 的 7,498 面減到 3,668 個三角面（遊戲裡畫 3,960 面），含 28 根骨骼、6 段動畫、3 種材質與 1 張內嵌貼圖。
- **南瓜小怪 V4** 使用 [Pumpkin_v4.glb](assets/models/pumpkin/Pumpkin_v4.glb)，含 2,992 個三角面、23 根骨骼、6 段動畫、2 種材質與 1 張內嵌貼圖。
  [pumpkin.js](js/creatures/pumpkin.js) 按模型內的 `rollingDistance` 逐幀計算位移。往左側滾時反向播放，讓笑臉朝向玩家。擊倒時從當下的姿勢銜接 `06_Burst`，沿用 GLB 的 fragments 資料與骨架動畫。14 塊帶切面的瓜皮和 6 顆瓜籽先散開彈跳（比 GLB 烘好的飛得更快、更遠、更高：`blast`、`FAR`、`HIGH`），同時用粒子噴出汁霧、汁液、碎瓜肉和火星（`spray`，一次約 260 顆，被石化的改噴石屑），0.95 秒後由材質消融，1.6 秒後回收。
- **布朗尼家精 V5** 使用 [Brownie_v5.glb](assets/models/brownie/Brownie_v5.glb)，由 V2 的 14,826 面減到 3,953 個三角面，含 34 根骨骼、6 段動畫、3 種材質與 1 張內嵌貼圖。頭、含脖子與四肢的身體、衣服、燈籠各自獨立。
  [brownie.js](js/creatures/brownie.js) 依行程取樣碎步，在步態上疊加張望與受擊。提燈暖光跟隨火焰骨骼，跪倒時與燈芯一起熄滅。

- **月夜狼人 V4** 使用 [Werewolf_v4.glb](assets/models/werewolf/Werewolf_v4.glb)，由 V2 的 7,966 面減到 5,417 個三角面（遊戲裡畫 5,989 面），含 35 根骨骼、11 段動畫、3 種材質與 1 張內嵌貼圖。尾巴是獨立網格，由六節骨骼帶動。
  [werewolf.js](js/creatures/werewolf.js) 依移動距離控制潛行，在步態上疊加嗅探與受擊。模型在遊戲中等比放大 6%，使壓低肩背後的高度接近原版。
  月下狂獵沿用 [shows.js](js/shows.js) 的選敵和派彩，取 11_Hunt 的開場及收尾，在中間依每個目標身高銜接撲擊、跳躍與左右揮爪。08_Leap 的預覽跳高曲線會在載入時扣掉，實際高度由場上目標決定。
- **玩家巫師 V6** 使用 [PlayerWizard_v6.glb](assets/models/wizard/PlayerWizard_v6.glb)，由 V5 的 14,918 面減到 3,911 個三角面，細節烤進同樣大小的貼圖，含 41 根骨骼與 512 PBR 貼圖。
  [wizard.js](js/wizard.js) 以 `01_Idle` 為底，按目標、連發和集氣狀態即時計算持杖姿勢及圍巾、兜帽和袖擺的慣性。光彈和光痕使用 `wandTip` 的世界座標。玩家沿用場景背光及紫灰輪廓光，角色補光 `uCharK` 設為 0。
- **其他生物**主要由程式雕塑（SDF）。貪婪寶箱的木箱本體使用下方 Poly Haven 的 `treasure_chest`（CC0），嘴、牙、舌頭、眼睛與四條腿由程式雕塑。
  貪婪寶箱的腿先決定腳掌踩在哪裡，再反推髖、膝、踝的角度（[chest.js](js/creatures/chest.js) 的 `legs`），箱身怎麼搖都不會把腳壓進地面。調步伐改 `stride`（一個週期前進幾公尺）、`DUTY`（著地的比例）、`STEP`（抬腳高度）；`stride` 太大腿會搆不到地。
- **場景模型與貼圖**：[Poly Haven](https://polyhaven.com)，授權 **CC0**（可商用、可修改、不需標示）。
  - 模型：`modular_fort_01`（城牆、城門、塔樓）、`large_castle_door`、`stone_fire_pit`、`treasure_chest`、`Lantern_01`、`rock_moss_set_01`
  - 貼圖：`monastery_stone_floor`、`stone_brick_wall_001`、`roof_slates_02`、
    `bark_willow`、`hessian_230`、`rough_linen`、`brown_leather`、`rock_face`
- **古堡的月亮**：NASA 科學視覺化工作室的 [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720)（月球軌道器實拍的展開圖），投影成朝向地球的那一面，256×256 灰階、9 KB，直接寫在 [env.js](js/env.js)。
  NASA 的素材一般不受著作權保護、可以商用，但不能讓人以為 NASA 替產品背書。
- **介面（HUD、自動面板）**：按鈕（含擴散彈鈕與啟用時的電環）、底板、金幣圖示、鎖定準星、點陣數字取自公司內部專案 **TMDC_Zombie**
  （`assets/ui/`，清單見 [tools/ui_sprites.js](tools/ui_sprites.js)）。這些是公司內部素材，**對外發佈前需確認授權範圍**。
  獎圈的框、金葉與背光（`ring_*.png`）取自公司內部專案 **DragonTycoon3**，同樣需要確認。
  TMDC_Zombie 的怪物圖與中文字型（DFT_Y7，商用授權）沒有使用：面板上的怪物頭像是用我們的 3D 模型拍的，中文用系統字型。
  排行榜按鈕的圖示（`assets/ui/icon_rank.png`）那邊沒有，是照 LOCK／AUTO 的樣式自己畫的（`node tools/rank_icon.js`）。
- **背景音樂**：用 AI 音樂生成服務製作（prompt 不提任何既有作品、要求原創）。授權依該服務的條款（例如有些服務的免費方案不能商用），**對外發佈前需確認**。
- **音效**：全部是 **CC0**（公眾領域，可商用、可修改、不需標示），經過剪輯混音（見上方「音效」一節）。逐一確認過授權：
  - [Kenney](https://kenney.nl)：Interface Sounds、Impact Sounds、Casino Audio、RPG Audio、Sci-fi Sounds、UI Audio
  - [OpenGameArt](https://opengameart.org)：rubberduck 的 100 CC0 SFX、80 CC0 RPG SFX、80 CC0 creature SFX、75 CC0 breaking/falling/hit SFX；artisticdude 的 RPG Sound Pack
  - [Freesound](https://freesound.org)（只用授權為 Creative Commons 0 的，編號即 `freesound.org/s/<編號>`）：
    1bob（831929）、999999990（320345）、_bliind（524584, 524589）、adamgryu（336023）、ani_music（167916）、Anthousai（336567–336571）、AslakHostaker（395038）、Assetsmith（876167）、BaggoNotes（785380）、Bertsz（500904, 500905, 500908）、
    bevibeldesign（366096）、bone666138（274121）、boynet（877909, 877910）、Breviceps（447941, 457531, 465697）、bspiller5（157616）、C_Sander（733608）、CHallSmith（870838）、choomaque-crispydinner（577408）、Comradar（797993）、craigsmith（481863, 486285）、
    Dasgoat（361704）、dominictreis（334969）、doudar41（535952–535954）、DustyWind（715784）、ecfike（132874）、Elandre01（594401）、Elenalostale（545479）、Fenodyrie（565928）、florianreichelt（683096, 683101）、fotoshop（90801）、Greg_Surr（590154, 590155, 590157）、Hano_van_Dalen（767310）、
    IBarona（621103）、Imp_sounds（840566）、ironcross32（582631）、jack126guy（361346，剪自 DisasterServices 的 320006）、jameswrowles（207397）、jawbutch（344415, 344416）、JoelAudio（85568）、Jorgemaca（669293, 669294）、Kastenfrosch（521956）、ketamineface（242195）、keweldog（181772）、Khrinx（565024）、kinglseyzissou（435780）、Kinoton（760212）、kovrov（105302, 105303, 105307）、kyles（450381, 453769, 454381, 637910）、LampEight（402465）、ldezem（386174）、loganzsound（840628）、Logicogonist（264532, 545748）、
    LookIMadeAThing（260555）、magnuswaker（522169, 563315）、MickBoere（276577）、miguelab1998（408613）、minituffy（385966）、MissloonerVoiceOver255（577613）、
    modusmogulus（787866, 791469）、Mr._Fritz_（545238）、Mrthenoronha（405417）、NahuelMartinez（844329）、NearTheAtmoshphere（683182, 683183）、NeoSpica（512243）、
    newagesoup（351408）、NicknameLarry（514578）、Norman_Hittle（395824）、Oddworld（75329）、patchytherat（530988）、QuantumFellow（734841）、
    qubodup（60011, 60025, 211624, 442816, 442964, 739487, 743243, 743244, 743246, 814044）、
    Qvantor（877978, 877981, 877983, 878619, 879797, 879801, 880767, 880768, 880769, 880771, 880778, 881263）、
    ralph.whitehead（565699, 565700）、Reitanna（217657）、Roxis_Boy（401621）、Rudmer_Rotteveel（591527）、Sadiquecat（724074, 801386）、Selector（385011）、sgossner（373267, 373936, 373941, 374000, 374032, 374248, 374271）、shatterstars（572216）、SignatureSoundsOrg（873019）、SirBedlam（329519）、
    slamaxu（509880）、SnowFightStudios（643741）、SoundEffectsForAll（840719）、soundmast123（532155）、SpaceJoe（485768, 485773, 485776）、Splashdust（84322）、steprock（771164）、SuddenDice（558600, 643892）、superEGsonic（784596）、SyntaxSeed（244230）、
    The_Elementus（873741–873744, 873746, 873747）、TheEndOfACycle（674291）、TheWoodlandNomad（363089）、Tmd17（411753）、tony_bear（274007）、uagadugu（222521）、Vrymaa（770116）、WalliumVA（790713）、xkeril（685680）、xoiziox（553374）、YvesSch（143565）、
    zombieallen（725210）、zouzmusic（414671）
  - 低頻衝擊、噪音上升音、夜風、轉盤的風切聲、心跳、斷頭台升起時的低沉魔法湧起、翻牌的魔法沙沙聲是程式合成的。
- **渲染引擎**：[three.js](https://threejs.org) r147（MIT），`lib/three.min.js` 有兩處本專案的修改，見檔頭。
- **字型**：Cinzel（SIL Open Font License）。

重新產生素材包：`cd tools && npm install && node fetch_assets.js`（下載的原始檔會快取在 `tools/raw/`）。
重新拆介面圖：`node tools/ui_sprites.js [ZombieResource 的路徑] [DragonTycoon3Resource 的路徑]`。
重做音效：`python tools/sfx_build.py --fetch && python tools/sfx_build.py`（見「音效」一節）。
重烤雕塑網格（改了怪物、骰子、轉盤的形體之後）：`node tools/bake_sculpts.js`；上傳平台前用 `node tools/bake_sculpts.js --check` 確認沒有過期（見「效能」一節）。
重拍怪物頭像（換了怪物模型、材質、姿勢，或改了 `portraits.js` 的 `VIEW` 之後；外形也改了就先重烤網格）：`node tools/bake_portraits.js`；上傳平台前用 `node tools/bake_portraits.js --check` 確認沒有過期。
重拍說明頁的開獎畫面（表演改了之後）：`node tools/help_shots.js [種類 ...]`（秒數與裁切框在檔案開頭的 `SHOTS`）。

## 五地輪替

以「開啟遊戲.cmd」啟動。預設從皇家魔法圖書館開始（js/worlds.js 的 `HOME`），每 180 秒遊戲時間輪換至古堡、老城廣場、月桂祭壇、星盤宴會廳、紫霧墓園，再回圖書館。遇到演出、強制鏡頭或全場石化，等鏡頭交還後才轉場；轉場剛開始就遇到的話，先倒著收回去，演完再重來。暫停不計時。可在網址加上以下參數檢視環境。

- ?world=square、?world=shrine、?world=hall、?world=veilmoor 或 ?world=library 從指定場景開場。
- ?world=castle&cycle=0 固定場景，適合對照。
- ?world=square&cycle=12 每 12 秒切換，僅用於快速檢查。

轉場有兩種，預設是黑洞；怎麼選見上面「開發人員面板」的「轉場效果」。要再加一種，照 [js/warp.js](js/warp.js) 開頭的說明呼叫 `warp.add`。兩種播放時 HUD、施法、結算都照常。

**黑洞「虛空之門」**（[js/warp.js](js/warp.js)，共 4.1 秒）：

| 秒 | 階段 | 畫面 |
| --- | --- | --- |
| 0～0.95 | 蓄力 | 場景中央裂開一個黑洞，魔杖牽出一道能量，周圍的光線被彎曲、往裡拉 |
| 0.95～2.0 | 吞噬 | 畫面從邊緣撕開燃燒，沿著螺旋拉長、吸進去 |
| 2.0～2.7 | 虛空 | 只剩黑洞、夾著符文的吸積盤與巫師的剪影；第 2.14 秒真正換場景，最後往內塌成一點 |
| 2.7～4.1 | 爆發 | 新場景從那一點噴出來、反方向解開，光色跟著新場景（古堡藍紫、廣場金、祭壇霧藍、宴廳琥珀、墓園銀紫、圖書館香檳金） |

- 黑洞是每個像素照史瓦西黑洞的公式彎曲光線算出來的，扭曲在泛光之前做，所以光暈跟著一起變形。
- 要調整：節奏改 `BURST`、`SWAP`、`DUR` 與 `pose(t)`，位置改 `CX`、`CY`，光色改 `TINT`。音效是 `warp.in`、`warp.out`。
- 成本：1080p、Intel 內顯上每幀多約 2～3 毫秒，虛空那一段不畫 3D 場景，反而比平常輕。平常完全不執行，暫存的緩衝在演完時釋放。

**裂縫「撕開的書頁」**（[js/rift.js](js/rift.js)，共 3.2 秒）：

| 秒 | 階段 | 畫面 |
| --- | --- | --- |
| 0～0.14 | 施法 | 巫師一揮杖，光從杖尖射到畫面中央 |
| 0.14～0.84 | 裂開 | 分三下裂開一道光縫、岔出細縫；光照到的地方，世界變回羊皮紙上的一張插畫（怪物在畫裡照樣會動） |
| 0.84～1.24 | 屏息、撐開 | 光暗一下，第 0.88 秒真正換場景；接著紙邊被掀起來，縫裡看得到新場景 |
| 1.24～2.0 | 撕開 | 整頁從中間往上下撕成兩半、翻捲著飛走；背面是手寫的符文筆記，邊緣燒著 |
| 2.0～3.2 | 落定 | 碎紙片摺成紙鳥飛走，畫面收斂到跟平常一模一樣 |

- 裂縫每次都用亂數重新長一條，兩片紙照著它裁，所以邊緣對得起來。光色跟黑洞共用 `TINT`（跟著新場景）。
- 一次只畫一個 3D 場景：換場前那一幀把舊場景存成一張貼圖，之後貼在兩片紙的網格上。
- 要調整：節奏改 `HITS`、`SNAP`、`SWAP`、`RIP`、`DUR` 與 `pose(t)`，位置改 `CX`、`CY`；`PAGE` 改成 0 就不變成插畫，直接把原本的畫面撕開。
  音效是 `rift.crack`、`rift.open`、`rift.tear`。
- 成本：1080p、Intel 內顯上每幀多約 1～3 毫秒，跟黑洞差不多（黑洞有一段不畫 3D 場景，裂縫沒有）。平常完全不執行，暫存的緩衝在演完時釋放。

六份場景模型在 assets/worlds。

用 `?world=library&cycle=0` 固定在皇家魔法圖書館。Tripo 魔法書和書座已拆成獨立節點。用 `node tools/library/build.js assets/worlds/RoyalLibrary_v1.glb` 重建遊戲版，會依運鏡範圍剔除看不到的背面。加上 `--full` 可保留這些面，供編輯或新增鏡位時檢查。遊戲版模型有 14,432 個三角面，三張可動紙頁增加 768 面，加上燈暈與浮塵共 15,360 面。紙頁由 `js/library.js` 的 `loosePages` 在遊戲內建立，與書脊一起浮動。左右兩頁各自捲曲，中間頁來回翻動。四幅插畫共用一張 512 × 640 的 WebP，三頁合併繪製一次。建置時會檢查合計不超過 18,000 面。後牆立柱的木條與黃銅嵌線是著色器畫的（room.js 的 post、library.js 的 cover），因為那個距離 3 公分才 1 個像素，做成模型會斷成一段一段的亮點。兩盞吊燈自成一批（lamps.js、library.js 的 lantern）：古銅殼、拋光黃銅飾圈、乳白玻璃燈泡，法線是平滑的；燈的光暈移到燈的前面，不然面片會切過燈身，留下一條硬邊。

圖書館的地板是緞面拋光的淺色大理石，光影是烘焙的：載入時 js/main.js 呼叫一次 js/library.js 的 `library.bake`，把房間從地板下方映一次、上下拉長再糊開，連同柱腳與石階邊的陰影、窗光、燈光合成一張 512×341 的小貼圖（內顯約 0.05 秒），之後每幀地板只查一次圖。所以地板只有柔和的反光，看不出清楚的倒影，怪物也不會映在地上，只留影子與法術的反光。怪物的影子取陰影貼圖緊鄰的 5×5 格平均，邊緣是連續的漸層。1080p、Intel 內顯、39 隻怪物時，每幀比即時鏡面倒影省約 1.4 毫秒。改了房間、燈光或開場鏡位後不用另外處理，下次載入會重烘。石材與木紋是 ambientCG 的 CC0 材質（Marble014、Wood026），縮小後放在 tools/library。

其餘五個場景在平常視角各畫 2,500～5,000 個三角面。這些 GLB 是 `node tools/slim_worlds` 從原始模型（在 git 688c955）減面產生的，任何鏡頭都看不到的面已經刪掉；換模型、改細節，或新增會飛到別處的運鏡，都要用它重做，用法寫在 [index.js](tools/slim_worlds/index.js) 開頭。每一面的用途（畫出來、投影子、平常視角看得到）存在 primitive.extras.passes，由 js/perf.js 讀取，手動改模型時須重算或移除這個欄位。墓園的天空、霧、短草與燭焰由 js/veilmoor.js 在遊戲內繪製。古堡的石牆與道具已在 Blender 組裝，城門兩側的月鑰守門人由原創三視圖經 Tripo 產模、Blender 整合，兩尊共用一份網格與 2K 青銅材質。古堡 V5 的牆磚、灰縫和磨損用 GLB 內的切線空間法線貼圖配合 fortDetail 呈現。門窗、迴廊和城垛保留實際深度。城門的兩個小窗格例外：鐵條在平常視角不到兩個像素，做成立體會一直閃，所以由 [castle_door.js](tools/slim_worlds/castle_door.js) 畫進門板貼圖。古堡使用 js/env.js 和 js/castle.js 套用夜景光照、火焰與地面法陣。寶箱怪物使用 assets/pack_chest.js，遊戲不再預載舊版 pack_fort.js 和 pack_models.js。換景只改環境顯示及光照，沿用角色、碰撞、攝影機、HUD 和結算。
