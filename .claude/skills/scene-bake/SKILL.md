---
name: scene-bake
description: 巫師戰紀（chineseFish）的場景光影是預先烘在貼圖裡的。製作過程用 ?lit=0 看，不要每改一次就烘；使用者說定版、要 commit push 或上傳平台之前才烘一次。只要動到場景（古堡、廣場、祭壇、宴會廳、墓園、圖書館、街道，以及鷹嘴獸大獎「雲巔鬥法」的石臺）的模型、材質、貼圖、燈光、霧、平常鏡位，新增或修改開獎運鏡，新增場景，或遇到「改了場景但畫面沒變」「運鏡時場景破洞、出現色塊、很糊、發灰」「怪物沒有影子」「場景在手機上很慢」，先讀這份再動手。場景改過而使用者要 commit push 時，也要先讀這份。
---

# 場景光影烘焙

遊戲讀的是 `assets/worlds/*.glb`：光照、陰影、反光、環境光都已經算好畫在貼圖裡，每個像素只查一張圖（地面另外查影子圖）。
所以改了場景的模型、材質或燈光之後，不重烘，平常開的遊戲畫面不會有任何變化。

這樣做是因為低階手機連沒有怪物的空場景都只有約 10 FPS，原因是場景每個像素即時算完整光照（查 12～31 次貼圖）。
不要為了省一步，把即時光照的材質加回場景。

指令都在專案根目錄執行。場景代號：`castle` 古堡、`square` 廣場、`shrine` 祭壇、`hall` 宴會廳、`veilmoor` 墓園、`library` 圖書館、`street` 街道、`duel` 雲巔石臺（鷹嘴獸大獎「雲巔鬥法」的場景，做法跟前七個不同，看[雲巔石臺](#雲巔石臺duel)）。

## 什麼時候烘：定版才烘，製作過程不烘

使用者的規定（2026-12-30）：**製作過程不用每次都烘焙，最終定版、要 commit push 出去之前才烘。**

| 階段 | 做什麼 | 不要做什麼 |
|---|---|---|
| **製作中**：調模型、材質、燈光、運鏡，來回給使用者看 | 用 `?lit=0` 看即時算光照的原始場景，改完重新整理就有。截圖、驗收都用這個模式 | 不要跑 `node tools/lit_worlds`，不要動 `assets/worlds` 和 `js/preload.js` 的檔案大小 |
| **定版**：使用者說定版，或要 commit push、上傳平台 | 先烘有改到的場景，做完[收尾](#收尾每次重烘之後都要做)，再提交 | 不要沒烘就提交。程式是新的、場景是舊的，推出去的遊戲看不到改動 |

製作中要注意：

- **給使用者看的時候，要附上 `?lit=0` 的網址**，例如 `http://127.0.0.1:8765/?lit=0&world=castle&cycle=0`，並說明「還沒烘，平常開的遊戲還是舊場景」。使用者用「開啟遊戲.cmd」打開的是烘好的舊版，不說會以為沒改到。
- 改模型仍然要重建原始模型（`tools/slim_worlds`、`tools/library/build.js`、`tools/street/build.js`），`?lit=0` 才看得到。這一步很快，跟烘焙是兩回事。
- `?lit=0` 比較慢，**不要拿它量效能**。FPS 和毫秒數要等烘完再量。
- 烘完會有一點不一樣：反光固定成平常視角、運鏡近看比較糊。對這兩點要求高的畫面，定版前可以先用 `LIT_OUT` 烘到別的資料夾看一次（見[檢查工具](#檢查工具)），不動遊戲檔案。

**使用者說 commit push 時，先檢查場景有沒有改過還沒烘：**

```bash
L=$(git log -1 --format=%h -- assets/worlds)      # 上次提交烘焙結果的版本
git diff --stat $L -- js/env.js js/worlds.js js/castle.js js/hall.js js/shrine.js js/veilmoor.js js/library.js js/street.js js/duel.js js/config.js js/shows.js js/hippo_show.js js/lit.js tools/lit_worlds tools/library tools/slim_worlds tools/street
```

有列出檔案，就看改的是不是場景的模型、材質、燈光、鏡位或運鏡。是的話先烘再提交；只改到怪物、介面或註解就不用。烘好的 `assets/worlds` 和 `js/preload.js` 要跟程式放在同一個提交。

## 檔案在哪

| 檔案 | 用途 | 能不能手動改 |
|---|---|---|
| `assets/worlds/*.glb` | 遊戲用的，光影已烘好 | 不行，會被工具蓋掉 |
| `tools/lit_worlds/source/*.glb` | 原始模型，還沒烘。**不能刪**，刪了就不能重烘 | 五個場景由 `tools/slim_worlds`、圖書館由 `tools/library/build.js`、街道由 `tools/street/build.js` 產生，也不要手動改 |
| `tools/lit_worlds/source/pack_*.js` | 只有烘焙與 `?lit=0` 用的東西：`pack_stone.js` 城牆屋瓦、`pack_covers.js` 浮書書皮、`pack_meadow.js` 墓園地表遮罩、`pack_duel.js` 雲巔石臺的石頭雕塑。不會上傳，也**不能刪** | `pack_stone.js`、`pack_covers.js`、`pack_duel.js` 由 `tools/fetch_assets.js`、`tools/library/covers.js`、`tools/lit_worlds/stones.js` 產生 |
| `tools/lit_worlds/` | 烘焙工具。`worlds.js` 是每個場景的設定與輸入、輸出檔名 | 可以 |
| `js/lit.js` | 遊戲裡畫烘好的場景 | 可以 |
| `tools/library/cams.json`、`tools/lit_worlds/duel_cams.json`、`tools/slim_worlds/data.json` | 錄下來的運鏡鏡位，工具靠它決定哪些面要留、貼圖給多細 | 前兩個由 `record.js` 一次錄好；第三個的 `cams` 手動加 |

## 看改了什麼，決定要跑什麼

下面 A～E 裡寫的「重烘」與「收尾」，都是**定版時**才做的。前面的步驟在製作中做。

| 改了什麼 | 要做的事 |
|---|---|
| 怪物、主角、特效、開獎的燈、介面、後製 | 定版時也不用重烘 |
| 只改霧的顏色或濃度（`scene.fog`） | 定版時也不用重烘，霧是遊戲執行時補的。改霧的「公式」見下方 |
| 場景的材質、貼圖、燈光（`js/env.js`、`worlds.js`、`castle.js`、`hall.js`、`shrine.js`、`veilmoor.js`、`library.js`、`street.js`） | [A](#a-只改材質或燈光) |
| 場景的模型 | [B](#b-改模型) |
| 新增或修改開獎運鏡 | [C](#c-新增或修改開獎運鏡) |
| 雲巔石臺的地面、石頭、夕陽、火盆（`js/duel.js`） | [雲巔石臺](#雲巔石臺duel) |
| 平常的鏡位 | [D](#d-改平常鏡位) |
| 新增一個場景 | [E](#e-新增場景) |

`js/env.js` 的月光、天光同時也照著怪物與主角：改了它，怪物會立刻變，場景要等重烘才變。製作中用 `?lit=0` 看，兩邊才是一致的。

### A. 只改材質或燈光

1. 開 `?lit=0&world=<場景>&cycle=0` 看即時算光照的原始場景，在這裡調到滿意。這個模式只有本機的 `tools/serve.js` 能用，上傳平台後沒有。開發面板的月光、天光拉桿也只有在這個模式下對場景有作用。
2. 定版時重烘：`node tools/lit_worlds <場景>`。
3. 做[收尾](#收尾每次重烘之後都要做)。

### B. 改模型

1. 重建原始模型：
   - 古堡、廣場、祭壇、宴會廳、墓園：改 `tools/slim_worlds/recipe.js` 或 `index.js` 的 `SOURCE`，再跑 `node tools/slim_worlds <場景> tools/lit_worlds/source/<原始檔名>`。第一次要先在 `tools/slim_worlds` 執行 `npm install`。
   - 圖書館：`node tools/library/build.js tools/lit_worlds/source/RoyalLibrary_v2.glb`。
   - 街道：`node tools/street/build.js`，約 7 秒。看不到的面會自動刪掉；`--full` 全部留著供檢查形狀，`--list` 列出每個物件剩幾面，找哪裡還能減。
   - 原始檔名看 `tools/lit_worlds/worlds.js` 的 `source`。
2. 開 `?lit=0` 確認原始模型沒有破洞。
3. 定版時重烘：`node tools/lit_worlds <場景>`，再做收尾。

### C. 新增或修改開獎運鏡

烘焙只照顧「錄過的鏡位」。沒錄到的角度，那一面可能已經被刪掉（破洞），或只分到很少的貼圖（糊、色塊）。
調運鏡的過程用 `?lit=0` 看就好；運鏡定下來之後，才依序做下面四步。

1. 重錄鏡位：`node tools/library/record.js`，不到一分鐘。它把每一種開獎各演 24 場（演 16 場會漏掉古龍、守財奴、鷹嘴獸偶爾出現的低角度開場），寫進 `tools/library/cams.json`；雲巔鬥法在石臺上的那一段另外寫進 `tools/lit_worlds/duel_cams.json`。
2. 圖書館和街道要重建，把新鏡位看得到的面補回來：`node tools/library/build.js tools/lit_worlds/source/RoyalLibrary_v2.glb`、`node tools/street/build.js`。
3. 其他五個場景：先用 `?lit=0` 把新的開獎看一遍。
   - 沒有破洞：不用重建。
   - 有破洞：把那個鏡位加進 `tools/slim_worlds/data.json` 的 `cams`，格式 `{"fov":40,"p":[x,y,z],"q":[x,y,z,w]}`，再照 B 重建那個場景。
4. 定版時重烘。運鏡在每個場景都會出現，所以全部重烘：`node tools/lit_worlds`，兩分多鐘。只改到石臺上的運鏡時，跑 `node tools/lit_worlds duel` 就好。再做收尾。

### D. 改平常鏡位

平常視角是整套做法的基準：這個角度一個畫面像素對一格貼圖，反光也固定成這個角度的樣子。鏡位寫死在好幾處，要一起改：

- `js/config.js` 的 `cam.home`
- `js/perf.js` 的 `perf.segments`（用位置和角度判斷現在是不是平常視角，漏改會一直多畫看不到的面，或少畫該畫的面）
- `tools/slim_worlds/glb.js` 的 `HOME`
- `js/street.js` 裡路面反光、陰影、燈暈的位置
- `tools/library/slim.js` 的 `MIRROR`，`js/library.js`、`js/shrine.js` 裡出現 `6.9`、`15.8` 的地方

接著七個場景都照 B 重建、全部重烘、做收尾。

### E. 新增場景

1. 先減面再烘：所有鏡頭都看不到的面先刪掉，貼圖才不會浪費在看不到的地方。直接照 `tools/street/slim.js` 做，它吃「名稱 → 頂點與索引」，回傳留下的面。平常視角看得到一個像素就留；減面前後拍圖相減，差超過 16 階的像素要在 0.1% 以內。
   即時算光照的版本照現有場景的寫法：根節點的名字要等於場景代號，最後呼叫 `SG.perf.mergeStatic`。烘焙工具靠這兩件事找到網格、影子和分段。
2. 登記：`tools/lit_worlds/worlds.js`（輸入、輸出檔名，其他選項看[場景設定](#場景設定worldsjs)）、`js/preload.js`（正式檔與 `?lit=0` 那一行兩處，雲巔石臺要維持在最後）、`tools/serve.js` 的允許清單、`js/worlds.js` 的 `keys`（輪替順序）、`js/devpanel.js` 的 `SCENES`。
3. 場景的程式開頭加上分支，寫法參考 `js/hall.js`、`js/worlds.js` 的 `litWorld`：
   ```js
   if (SG.lit.on) { const root = new T.Group(); root.name = key; SG.lit.build(key, root); scene.add(root); return root; }
   ```
   天空、粒子、火光、霧氣這些會動的，在這個分支裡另外加。
4. 會動的東西要告訴工具，都在 `tools/lit_worlds/page.js`：自己會轉、會飄的物件把名字加進 `MOVER`；隨風擺動的植物在 `wind()` 加上材質名稱與幅度。漏了就會變成不動的。
5. 定版時重烘、收尾，再確認手機貼圖總量（每個場景的兩張圖共 15 MB，兩張都用 1536×1536 是 18 MB）。
6. 掃過每一個運鏡鏡位，確認沒有缺角、色塊：`node <腳本>/scanall.js <場景>`（見[檢查工具](#檢查工具)）。只看幾個角度會漏掉。

### 場景設定（worlds.js）

先用預設值烘，有問題才加。

| 選項 | 什麼時候加 | 例子 |
|---|---|---|
| `keep` | 天空、遠景要在遊戲裡即時畫，不烘進圖 | `['Horizon']` |
| `fixed` | 會反光、又有一部分在平常畫面外的東西。不加的話，運鏡時在平常畫面的邊界會有一條明暗接縫 | 街道的露台 `['Balcony']` |
| `wide` | 運鏡掃過去的中途，畫面邊緣有缺角或暗塊。把可見範圍放寬幾度 | 街道 `6` |
| `pages` | 兩張圖的大小，預設 1536×1536、1536×1024。地面有細線、貼地運鏡變成鋸齒時才加大。會多吃手機記憶體 | 廣場、祭壇 `[[1536,1536],[1536,1536]]` |
| `good` | 平常視角一個像素至少幾格，達到後把剩下的分給運鏡。預設 `[.85,.8]`，調高會讓運鏡更糊 | 雲巔石臺 `[1,.98]` |
| `recv` | 哪些面要接怪物與主角的影子。這些面會排在地面那張圖，所以怪物走不到的地方不要算進去 | 街道的人行道不接 |

### 紅心酒館（不走這一套）

胖小丑大獎的酒館由 `node tools/pub` 用 Blender 從無到有做出 `assets/worlds/DartPub_v1.glb`（說明在 `tools/pub/index.js` 開頭），`node tools/lit_worlds` 不會動到它，`?lit=0` 也沒有它的原始版。燈光組的亮度、霓虹、hush 都在 `js/pub.js` 的 `weights()` 與 `level()` 調，不用重烘；改模型、材質、燈的位置才要重烘。

### 雲巔石臺（duel）

鷹嘴獸大獎「雲巔鬥法」的場景。程式在 `js/duel.js`，烘焙設定在 `tools/lit_worlds/duel.js`，輸出 `assets/worlds/CloudTerrace_v1.glb`。
烘進去的只有**地面石板和石頭**。天空、雲海、草、卷軸、羽毛、鷹嘴獸不在裡面，改這些不用重烘。手與魔杖另外烘（`node tools/props hand`）。

跟其他場景不同的地方：

- **沒有原始 GLB**。石頭、地面是 `js/duel.js` 用程式做出來的，`?lit=0` 會照原本的方式現做。
- **基準是玩家的眼睛，不是一個固定畫面**。對決時鏡頭有 88% 的時間站在同一點、只轉頭，反光只跟站的位置有關，所以烘出來跟即時算的幾乎一樣。每塊石頭各自從眼睛的方向攤平。
- **會變的部分另外疊**：暴風變暗、閃電、符文與刻文發光、炭火、施法光、對撞光、火盆閃爍、怪物影子。烘的時候這些都關掉。

| 改了什麼 | 要做的事（重烘、收尾都是定版時才做） |
|---|---|
| 石頭或地面的著色器、夕陽方向與顏色、火盆位置（`js/duel.js`） | `node tools/lit_worlds duel`，再做收尾 |
| 石頭的形狀（`buildRocks`、`sculpt`） | 先跑 `node tools/lit_worlds/stones.js`，再 `node tools/lit_worlds duel`，再做收尾 |
| 石臺上的運鏡（`js/hippo_show.js`） | `node tools/library/record.js`，再 `node tools/lit_worlds duel`，再做收尾 |
| 玩家眼睛的位置（`SG.duel.eye`） | `tools/lit_worlds/duel.js` 的 `EYE` 也要改成一樣，再照上一列做 |
| 暴風、閃電時整體明暗的程度 | 不用重烘，改 `js/duel.js` 的 `AMB`、`TINT`。改完跟 `?lit=0` 比，兩邊要一樣亮 |
| 魔杖與手的形狀（`duel.hand`） | 石臺不用重烘。跑 `node tools/bake_sculpts.js`、`node tools/bake_slim.js`，再 `node tools/props hand` |

看畫面：`?lit=0` 與平常模式各開一次，擊殺鷹嘴獸就會進去。`node tools/lit_worlds/stones.js --check` 檢查石頭雕塑有沒有過期。

2026-12-30 的正常範圍（Intel 內顯、手機模式 1600×900）：

| | 烘焙前 | 烘焙後 |
|---|---|---|
| 只畫場景 | 2.7～3.2 ms | 1.1～1.7 ms |
| 整幀，不含影子 | 3.0～3.5 ms | 1.4～2.0 ms |
| 第一人稱，差超過 16 階的像素 | | 4%～11% |
| 場外鏡頭（開場飛越、結尾鞠躬），差超過 16 階的像素 | | 9%～24%，地面近看較糊，是已知的代價 |

剩下最重的是天空雲海（約 0.4 ms）與鷹嘴獸本身的著色器。怪物的著色器要動之前先問使用者。

### 改霧的公式

公式有兩份，要一起改再重烘：`js/lit.js` 的 `lit.FOG`（遊戲用，烘焙工具也用同一份把霧扣掉），以及原始場景自己的霧。墓園的在 `js/veilmoor.js` 的 `fogToSurface`，祭壇地面的在 `js/worlds.js`，其他場景是 three.js 內建的 FogExp2。兩邊不一樣，遠處的顏色就會錯。

## 收尾：每次重烘之後都要做

1. **填檔案大小**：把 `assets/worlds` 裡重做過的檔案大小（位元組）填回 `js/preload.js` 的 `size`。不填，載入進度條會不準。
   ```bash
   stat -c '%n %s' assets/worlds/*.glb
   ```
2. **有改檔名時**：`tools/lit_worlds/worlds.js` 的 `out`、`js/preload.js`、`tools/serve.js` 的允許清單、`README.md` 全部要改，再刪掉舊檔。漏了 `serve.js` 會 404，而且已經開著的本機伺服器要重開。
3. **看工具印出來的訊息**：
   - 「平常視角 1 像素 N 格」：正常是 0.8～0.95（2026-12-30 縮圖之後；使用者說以手機為主，稍微變糊可以）。明顯低於這個範圍，平常畫面就會變糊。
   - 「運鏡 N 格」：正常是 0.09～0.32。變小代表東西太多、貼圖不夠分，運鏡近看會更糊。
   - 「沒畫到的塊」：正常是 0～17。突然變多，代表有網格沒被工具找到。
   - 雲巔石臺的正常值不同：建築 1 格、運鏡 1 格；地面 0.66 格、運鏡 0.21 格。
   - 出現「畫面出錯」或「第 N 張排不下」就是失敗，沒有寫檔。
4. **確認沒有夾帶舊東西**：`node <腳本>/waste.js assets/worlds`，「沒用到」要全部是 0。烘好的檔案曾經夾帶原始場景的舊貼圖與舊網格，15.6 MB 裡有 5 MB 是沒用的。
5. **比畫面**（見下方工具）：平常視角加兩個運鏡角度，打開 `*_sbs.jpg` 用眼睛看，不要只看數字。
6. **實際看一次**：開遊戲看平常視角、怪物的影子、至少一場開獎。改了運鏡就看那一場。
7. 有要上傳時，先跑 `node tools/pack_upload.js <空資料夾>` 打包試開。

不要自己提交或上傳，等使用者說。

## 檢查工具

腳本在知識庫 `D:/GIT_TMD/Git_LLM_Wiki/JR-3D_MODEL_SKILL_WIKI/raw/chinesefish-lit-worlds/scripts/`，只有 `scanall.js` 在旁邊的 `raw/chinesefish-street-bake/scripts/`。在暫存資料夾裡執行，圖會存到那裡的 `out/`。

```bash
node <腳本>/cmp.js castle,hall 1,9     # 烘焙前後逐像素比，1,9 是運鏡鏡位編號
node <腳本>/scanall.js library         # 每一個運鏡鏡位都比即時與烘焙，列出缺角、色塊在哪個鏡位的哪裡
node <腳本>/waste.js assets/worlds     # 檔案裡有沒有用不到的東西；加第二個資料夾就比對內容
node <腳本>/ms.js raw castle,hall      # 顯示卡時間：即時算光照
node <腳本>/ms.js lit castle,hall      # 顯示卡時間：烘焙
```

2026-12-30 的正常範圍（Intel 內顯、手機模式 1600×900、沒有怪物）：

| | 七個場景的正常值 |
|---|---|
| 平常視角，差超過 16 階的像素 | 0.9%～6.4% |
| 只畫場景 | 0.6～0.9 ms（即時算是 1.5～2.8 ms；街道 1.8 → 0.7） |
| 整幀，不含影子 | 1.0～1.3 ms |
| 手機貼圖總量 | 296 MB（陰影圖、畫面緩衝、環境反射全部算進去）。同一種量法，iPhone 確定能玩的舊版是 433 MB。只算貼圖的量法會少約 45 MB，不能拿來跟 433 比 |
| 場景檔合計 | 6.8 MB（含街道 0.5 MB、雲巔石臺 1.2 MB） |
| 錯誤訊息、gl error | 0 |

墓園與祭壇的運鏡近看，差超過 16 階的像素有 27%～51%，是已知的代價（地面反光固定、比較糊），不是烘壞了。

量時間一次只跑一個，也不要跟其他會用顯示卡的測試同時跑。比畫面可以平行。

同一份來源重烘，內容會一樣，但面的排列順序與少數面在貼圖上的位置每次可能不同。所以沒改東西也重烘時，`git status` 會顯示檔案有變，這是正常的，不必提交。

想先試不想動到遊戲檔案：設 `LIT_OUT=<資料夾>` 就輸出到別處；設 `LIT_RAW=<資料夾>` 會另外存下烘好的圖（`<場景>_page0.png` 建築、`_page1.png` 地面），可以直接打開看哪裡糊、哪裡空著。把試做的檔案放成 `<資料夾>/overlay/assets/worlds/<檔名>`，再設 `OVERLAY=<資料夾>` 跑 `cmp.js`，就能在遊戲裡看。

## 出問題時

| 看到什麼 | 原因 | 怎麼修 |
|---|---|---|
| 改了場景，遊戲沒變 | 還沒烘（製作中是正常的），或瀏覽器還留著舊檔 | 製作中改用 `?lit=0` 看。已經烘過的話，強制重新整理 |
| 運鏡時有破洞 | 那個鏡位沒錄，面被刪了 | 照 C 補鏡位、重建、重烘 |
| 運鏡時有單色色塊，或近處特別糊 | 那個鏡位沒錄，貼圖分得太少 | 重錄鏡位再重烘 |
| 運鏡時地面或牆的邊緣缺一角、有亮塊或暗塊 | 那一面只有少數鏡位看得到，或平常被露台擋住、運鏡時露台藏起來才露出來 | 工具會另外掃一次「沒有露台」的樣子，先重烘。還有就用 `scanall.js` 找出鏡位，加 `wide` |
| 平常畫面的邊界有一條明暗接縫 | 同一個會反光的東西，一半照平常視角、一半照運鏡算反光 | 在 `worlds.js` 的 `fixed` 加上它的名稱 |
| 近處的樹、柱子蒙一層灰 | 霧被烘進圖裡，或霧的公式兩邊不一樣 | 對照 `lit.FOG` 與場景的霧 |
| 遠處地面出現一條地平線 | 地面的霧沒有跟著場地盡頭遞減（祭壇發生過） | 檢查 `lit.FOG` 的 `ground` 那一段 |
| 怪物在某一面沒有影子 | 那一面沒有標成要接影子 | 改 `tools/lit_worlds/worlds.js` 的 `recv` |
| 開獎的燈照不到場景 | `js/lit.js` 的 `stage` 沒收到那盞燈 | 它只收法術光、命中光、三盞火光和正面補光，新的燈要加進去 |
| 貼圖沿遠近方向被拉扯 | 貼圖座標沒有乘、除深度 | 頂點存 `[u·d, v·d, d]`，著色器用 `vLit.xy / vLit.z` |
| 面與面之間有細縫、滲色 | 開了縮小圖或邊界沒補滿 | 烘好的圖不能開 mipmap；補邊在 `write.js` 的 `finish` |
| 會動的書、星盤轉過來有一面是空的 | 只畫了靜止時看得到的面 | 確認它在 `page.js` 的 `MOVER` 裡，這樣每一面都會畫 |
| 牆面整片變白 | 只投影子的網格被畫出來 | 看 `js/env.js` 合併 `Backdrop` 時有沒有排除 `castShadow` 的物件 |
| 工具說「第 N 張排不下」 | 面太多或鏡位太近 | 在 `worlds.js` 給那個場景較低的 `show` 或 `cap`。不要先加大貼圖，手機記憶體有上限 |

## 清理舊檔時

場景的東西分兩邊放，不要混：

- `assets/`：玩家會下載的。只放遊戲真的會讀的。
- `tools/lit_worlds/source/`：只有烘焙要用的。原始模型與貼圖都在這裡。

有新版模型就刪掉舊版，git 歷史找得回來。新增只給原始場景用的貼圖時，放到 `tools/lit_worlds/source/`，並加進 `js/preload.js` 的 `?lit=0` 那一段，不要放進 `assets/pack_*.js`。

## 不會烘進去、維持即時的

- 怪物與主角落在地面的影子
- 隨距離變濃的霧
- 開獎的表演燈，亮著時才算
- 樹葉與短草隨風擺動、飄浮的書、星盤（顏色是烘好的，只有位置會動）
- 天空、花瓣、霧氣、火光

## 已知的代價

使用者已經同意光影全部烘焙。以下不用當成錯誤去修，除非使用者提出：

- 反光固定成平常視角的樣子，運鏡時不會跟著變。
- 運鏡靠近牆面、地面時比原本糊。
- 墓園的雲影不再飄過地面。
- 開發面板的月光、天光拉桿對場景無效（`?lit=0` 除外）。

使用者否決過的另一種做法是「把背景存成一張圖」。現在這個仍然是 3D 場景，鏡頭可以動，兩者不要混淆。

原理、數字和怎麼套到別的專案，在知識庫的 `wiki/concepts/baked-scene-lighting.md` 與 `wiki/workflows/scene-light-baking.md`。
