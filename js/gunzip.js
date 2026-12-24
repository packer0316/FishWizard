/* 解開 gzip 壓過的檔案（上傳平台的 GLB 是壓過的，tools/pack_upload.js 負責壓；本機開發用的是原檔）。
 *   SG_GUNZIP(ArrayBuffer) → Promise<ArrayBuffer>。看開頭兩個位元組判斷，沒壓過的原樣傳回，所以兩種檔案都能用同一個路徑。
 * 優先用瀏覽器內建的 DecompressionStream（在背景解，不卡畫面）；太舊的瀏覽器（iOS 16.4 以前）沒有，改用下面自己寫的。
 * 網址加 ?gunzip=js = 強制用自己寫的（測試用）。檔案不完整或損壞時會丟出錯誤，不會拿壞的資料去用。 */
(function () {
  'use strict';
  var LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LENX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DIST = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  function bad() { return new Error('壓縮檔不完整或已損壞'); }

  /* 每個符號的碼長 → 查表：用接下來 max 個位元直接查到「符號 << 4 | 碼長」 */
  function table(lens) {
    var count = new Uint16Array(16), next = new Uint16Array(16), max = 1, code = 0, i, l;
    for (i = 0; i < lens.length; i++) { count[lens[i]]++; if (lens[i] > max) max = lens[i]; }
    count[0] = 0;
    for (l = 1; l < 16; l++) { code = (code + count[l - 1]) << 1; next[l] = code; }
    var t = new Uint16Array(1 << max);
    for (i = 0; i < lens.length; i++) if ((l = lens[i])) {
      var c = next[l]++, r = 0, b;
      for (b = 0; b < l; b++) r |= ((c >> b) & 1) << (l - 1 - b);          // 碼是從高位元讀起，資料流是低位元先來
      for (; r < t.length; r += 1 << l) t[r] = i << 4 | l;
    }
    return { t: t, max: max, mask: (1 << max) - 1 };
  }
  var fixL, fixD, CRC;
  function crc32(u) {
    var c, n, k;
    if (!CRC) { CRC = new Int32Array(256); for (n = 0; n < 256; n++) { for (c = n, k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; CRC[n] = c; } }
    for (c = -1, n = 0; n < u.length; n++) c = c >>> 8 ^ CRC[(c ^ u[n]) & 255];
    return ~c >>> 0;
  }

  function inflate(u) {
    var n = u.length, p = 10, flags = u[3], bits = 0, cnt = 0, w = 0, i;
    var u32 = function (o) { return (u[o] | u[o + 1] << 8 | u[o + 2] << 16 | u[o + 3] << 24) >>> 0; };
    if (n < 18 || u[2] !== 8) throw bad();
    if (flags & 4) p += 2 + (u[p] | u[p + 1] << 8);
    if (flags & 8) while (p < n && u[p++]);
    if (flags & 16) while (p < n && u[p++]);
    if (flags & 2) p += 2;
    var size = u32(n - 4);
    if (size > n * 1040) throw bad();                      // gzip 最多壓到約 1/1032，超過就是檔尾壞了，不要配置那麼大的記憶體
    var out = new Uint8Array(size);
    function take(k) {
      while (cnt < k) { bits |= u[p++] << cnt; cnt += 8; }
      var v = bits & (1 << k) - 1; bits >>>= k; cnt -= k;
      return v;
    }
    function sym(T) {
      while (cnt < T.max) { bits |= u[p++] << cnt; cnt += 8; }
      var e = T.t[bits & T.mask], l = e & 15;
      if (!l) throw bad();
      bits >>>= l; cnt -= l;
      return e >> 4;
    }
    for (var last = 0; !last;) {
      if (p > n) throw bad();
      last = take(1);
      var type = take(2), L, D;
      if (type === 0) {                                    // 沒壓縮的一段：對齊到位元組，直接複製
        p -= cnt >> 3; bits = cnt = 0;
        var len = u[p] | u[p + 1] << 8; p += 4;
        if (p + len > n || w + len > size) throw bad();
        out.set(u.subarray(p, p + len), w); p += len; w += len;
        continue;
      }
      if (type === 3) throw bad();
      if (type === 1) {
        if (!fixL) {
          var f = new Uint8Array(288).fill(8); f.fill(9, 144, 256); f.fill(7, 256, 280);
          fixL = table(f); fixD = table(new Uint8Array(30).fill(5));
        }
        L = fixL; D = fixD;
      } else {
        var nl = take(5) + 257, nd = take(5) + 1, nc = take(4) + 4, cl = new Uint8Array(19), lens = new Uint8Array(nl + nd);
        for (i = 0; i < nc; i++) cl[ORDER[i]] = take(3);
        var C = table(cl);
        for (i = 0; i < nl + nd;) {
          var s = sym(C), v = 0, rep = 1;
          if (s < 16) v = s;
          else if (s === 16) { if (!i) throw bad(); v = lens[i - 1]; rep = 3 + take(2); }
          else rep = s === 17 ? 3 + take(3) : 11 + take(7);
          if (i + rep > nl + nd) throw bad();
          while (rep--) lens[i++] = v;
        }
        L = table(lens.subarray(0, nl)); D = table(lens.subarray(nl));
      }
      for (;;) {
        var a = sym(L);
        if (a < 256) { if (w >= size) throw bad(); out[w++] = a; continue; }
        if (a === 256) break;
        if ((a -= 257) > 28) throw bad();
        var run = LEN[a] + take(LENX[a]), d = sym(D);
        if (d > 29) throw bad();
        var from = w - DIST[d] - take(d < 4 ? 0 : (d >> 1) - 1);
        if (from < 0 || w + run > size) throw bad();
        while (run--) out[w++] = out[from++];
      }
    }
    if (w !== size || crc32(out) !== u32(n - 8)) throw bad();
    return out.buffer;
  }

  var native = !!window.DecompressionStream && !/[?&]gunzip=js/.test(window.location ? location.search : '');
  window.SG_GUNZIP = function (buf) {
    var u = new Uint8Array(buf);
    if (u[0] !== 0x1f || u[1] !== 0x8b) return Promise.resolve(buf);
    if (native) return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().catch(function () { throw bad(); });
    return new Promise(function (resolve) { resolve(inflate(u)); });
  };
})();
