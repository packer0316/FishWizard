#!/bin/bash
# 樹精重雕：從 V3 的高面數原稿做出 assets/models/dryad/Treant_v7.glb。約 4 分鐘。
#
#   bash tools/dryad/make.sh <空的工作資料夾>        做完看 out.glb，滿意再自己換進 assets
#
# 要有 Blender 5.2（路徑不同就設 BLENDER）、python 的 numpy／scipy／Pillow、tools/node_modules。
# 骨架與動畫照用 V6（tools/original_assets），只有手臂的關節位置跟著新手臂走；js/creatures/dryad_motion.js 會自己量手臂長度。
# 換進 assets 之後：改 js/preload.js 的大小、重拍頭像（tools/bake_portraits.js）。不用跑 tools/matcap、cut_maps、shrink_textures。
#
# 要改什麼看哪裡：
#   手臂、手、手指的長短粗細   armdef.py（尺寸）、arm.py（形狀）
#   樹皮磨多平                 sculpt1.py（沿著紋路走向平滑，碎塊就是在這一步消掉的）
#   臉、肩膀接縫               face.py、sculpt2.py；枝頭與葉子 hubs.py
#   面數怎麼分                 下面的 FACES、WEIGHT（手, 手臂, 頭, 臉, 上身, 裙襬, 樹根）
#   貼圖                       SIZE、bake.py
# 改完只想看手臂：在工作資料夾跑 arm.py。看近照：blender -b --factory-startup -P shot.py -- out.glb 前綴 front,face,handL,handLp,hipb,root tex
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"
W="${1:?要給一個空的工作資料夾}"; mkdir -p "$W"; [ -z "$(ls -A "$W")" ] || { echo "工作資料夾要是空的"; exit 1; }
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"; export TOOLS="$(cd "$ROOT/tools" && (pwd -W 2>/dev/null || pwd))"
FACES=7500; WEIGHT=30,6,4,20,4,2,.7; SIZE=512
git -C "$ROOT" show f41c338:assets/models/dryad/Treant_v3.glb > "$W/v3.glb"; cp "$ROOT/tools/original_assets/models/dryad/Treant_v6.glb" "$W/v6.glb"; cp "$HERE"/*.py "$HERE"/*.js "$W/"; cd "$W"
bl() { "$B" -b --factory-startup -P "$@" 2>&1 | { grep -E "Error|Traceback|line [0-9]+, in" && exit 1 || true; }; }
echo "1 拆開原稿、雕手臂";      python body0.py > log.txt; python arm.py >> log.txt; bl prep.py -- .009
echo "2 沿紋路磨平";            python sculpt1.py >> log.txt; python prej.py; bl join.py
echo "3 肩膀與臉";              python sculpt2.py >> log.txt
echo "4 減面、綁骨架";          python lo.py $FACES $WEIGHT stage1 >> log.txt; python rig.py >> log.txt
echo "5 攤平貼圖座標";          python uv.py >> log.txt; python merge.py 78 1.2,4.5,1.6 >> log.txt; bl unwrap.py -- $SIZE 2
for k in 66 69 71 74; do python pack.py $SIZE 2 $k >> log.txt & done; wait                                   # 數字越大貼圖越清楚，排不下的不會寫檔，取排得下的最大一個
for k in 66 69 71 74; do [ -f uvf_${SIZE}_$k.npz ] && cp uvf_${SIZE}_$k.npz uvf.npz; done; [ -f uvf.npz ] || { echo "貼圖排不下，把 66 改小"; exit 1; }
echo "6 凹處陰影、烤貼圖";      for i in 0 1 2 3; do bl ao.py -- $i 4 & done; wait                              # mid.v 每次重做頂點順序都不同，ao.npy 一定要跟著重算
python -c "import numpy as np;o=[np.load(f'ao_{i}.npy') for i in range(4)];a=np.zeros(sum(map(len,o)));[a.__setitem__(slice(i,None,4),o[i]) for i in range(4)];np.save('ao.npy',a)"
python bake.py $SIZE >> log.txt; python build.py out.glb | tee -a log.txt
