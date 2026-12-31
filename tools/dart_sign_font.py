# 紅心豪賭兩側看板的字：字型 → 距離場圖集 → assets/pack_sign.js（遊戲不需要字型檔，每台裝置看到的都一樣）
#   python tools/dart_sign_font.py <Oxanium[wght].ttf> <NotoSansTC[wght].ttf> [輸出檔]
# 兩套字型都是 SIL Open Font License 1.1（可商用、可內嵌），從 github.com/google/fonts 的 ofl/oxanium、ofl/notosanstc 下載。中文用最粗的字重，再把角切成 45 度，跟數字的切角是同一種樣子。
# 要多一個字：加進 HAN，重跑。
import sys, io, base64, json
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt as edt, distance_transform_cdt as cdt

NUM, HAN = '0123456789,.×+', '分數乘倍紅心外中獎加鏢總贏萬'
CELL, BODY, RANGE, SS, COLS = 128, 92, 18, 8, 8            # 一格幾像素、字高、距離場往內外延伸多少、放大幾倍算、一排幾格
DENSE = '數獎鏢總贏'                                         # 筆畫多的字用細一點的字重，免得黏在一起

def main():
    ox, wd = sys.argv[1], sys.argv[2]; out = sys.argv[3] if len(sys.argv) > 3 else 'assets/pack_sign.js'
    big = BODY * SS; fn = ImageFont.truetype(ox, 1000); fn.set_variation_by_axes([800]); b = fn.getbbox('0'); fn = ImageFont.truetype(ox, round(1000 * big / (b[3] - b[1]))); fn.set_variation_by_axes([800])
    zero = fn.getbbox('0', anchor='ls'); HF = {}
    for w in (900, 760): fh = ImageFont.truetype(wd, 1000); fh.set_variation_by_axes([w]); b = fh.getbbox('國', anchor='ls'); fh = ImageFont.truetype(wd, round(1000 * big / (b[3] - b[1]))); fh.set_variation_by_axes([w]); HF[w] = (fh, fh.getbbox('國', anchor='ls'))
    chars = NUM + HAN; rows = -(-len(chars) // COLS); atlas = np.zeros((rows * CELL, COLS * CELL), np.uint8); wid = []
    for i, c in enumerate(chars):
        W = CELL * SS; im = Image.new('L', (W, W), 0); d = ImageDraw.Draw(im); han = c in HAN; f, ref = HF[760 if c in DENSE else 900] if han else (fn, zero); b = f.getbbox(c, anchor='ls')
        cy = W / 2 + (ref[3] - ref[1]) / 2 - (ref[3] if han else 0)                                                    # 基線
        if c in '×+': cy = W / 2 - (b[1] + b[3]) / 2                                                                    # 符號對齊數字的正中間
        d.text((W / 2 - (b[0] + b[2]) / 2, cy), c, font=f, fill=255, anchor='ls'); a = np.asarray(im) > 127
        k = .86 if han else .90; a = np.asarray(Image.fromarray(a.astype(np.uint8) * 255).transform((W, W), Image.AFFINE, (1 / k, 0, W / 2 * (1 - 1 / k), 0, 1, 0), Image.BILINEAR)) > 127      # 壓窄一點：看板是直的
        if han: r = (2.2 if c in DENSE else 3.4) * SS; core = cdt(a, 'taxicab') > r; a = cdt(~core, 'taxicab') <= r                    # 菱形的開運算：凸角切成 45 度
        if c == ',': a = np.asarray(Image.fromarray(a.astype(np.uint8) * 255).transform((W, W), Image.AFFINE, (1, 0, 0, 0, 1 / .74, (W / 2 + big / 2) * (1 - 1 / .74) + big * .04 / .74), Image.BILINEAR)) > 127      # 逗號縮短，留一點光暈的空間
        s = edt(a) - edt(~a); s = s.reshape(CELL, SS, CELL, SS).mean((1, 3)) / SS
        xs = np.where((s > 0).any(0))[0]; wid.append(round(float(xs[-1] - xs[0] + 1) / BODY, 3)); y, x = divmod(i, COLS); atlas[y * CELL:(y + 1) * CELL, x * CELL:(x + 1) * CELL] = np.clip(np.round(128 + s / RANGE * 127), 0, 255)
    buf = io.BytesIO(); Image.fromarray(atlas).save(buf, 'PNG', optimize=True)
    with open(out, 'w', encoding='utf-8', newline='\n') as h:
        h.write('/* 紅心豪賭兩側看板的字（距離場圖集）。由 tools/dart_sign_font.py 產生，不要手改。\n * 數字：Oxanium（Copyright 2019 The Oxanium Project Authors）；中文：Noto Sans TC（Copyright 2014-2021 Adobe）；都是 SIL Open Font License 1.1 */\n')
        h.write('(window.ASSETS = window.ASSETS || {}).sign = ' + json.dumps({'chars': chars, 'w': wid, 'cell': CELL, 'body': BODY, 'range': RANGE, 'cols': COLS, 'rows': rows, 'png': 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()}, ensure_ascii=False) + ';\n')
    print(len(chars), '字', atlas.shape, 'PNG', len(buf.getvalue()), '寬', dict(zip(chars, wid)))
    return atlas

if __name__ == '__main__': main()
