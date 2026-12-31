/* 在遊戲頁面裡跑（tools/fbx/index.js 送進去，要先載入 tools/matcap/page.js）：畫貼圖、逐幀錄動作 */
window.__fbx = (function () {
  const SG = window.SG, T = THREE, mc = window.__mc, X = {}, TAU = Math.PI * 2, b64 = mc.b64;
  const lin2s = x => x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055, u8 = x => Math.max(0, Math.min(255, Math.round(x * 255)));

  /* ---------- 模型：原本的頂點（沒有因為貼圖接縫切開）、骨架 ---------- */
  X.model = function (key) {
    const M = SG.CREATURES[key].model, A = M.geometry.attributes;
    return { bones: M.bones.map(b => ({ name: b.name, parent: b.parent, pos: Array.from(b.pos) })), pos: b64(new Float32Array(A.position.array)), nor: b64(new Float32Array(A.normal.array)), skin: b64(new Uint16Array(A.skinIndex.array)), weight: b64(new Float32Array(A.skinWeight.array)) };
  };

  /* ---------- 貼圖：一次畫一種，畫完就縮小，不讓好幾張 4096 的圖同時佔記憶體。圖檔第一列在上面 ---------- */
  const keep = {};
  X.paint = function (key, size, pass, o) {
    const S = size * 2, src = (mc.inst = mc.inst || {}, mc.inst[key] = mc.inst[key] || SG.CREATURES[key].spawn()).mats[0];
    if (o.strip && !src.__strip) {      // 拿掉跟視角有關的部分（眼睛的反光點）：烘死在貼圖上，轉頭時就會黏在眼球上
      src.__strip = true; const old = src.onBeforeCompile;
      src.onBeforeCompile = function (sh, r) { old.call(src, sh, r); const a = sh.fragmentShader.indexOf(o.strip), b = sh.fragmentShader.indexOf('\n', a); if (a < 0) throw Error('找不到要拿掉的那一行：' + o.strip); sh.fragmentShader = sh.fragmentShader.slice(0, a) + sh.fragmentShader.slice(b); };
    }
    const B = mc.bake(key, S, { passes: [pass], relief: 0, set: u => { for (const k in o.set) u[k].value.set(...o.set[k]); } }), P = B[pass];
    if (pass === 0) { keep.cut = new Uint8Array(S * S); for (let i = 0; i < S * S; i++) keep.cut[i] = P[i * 4 + 3] <= 0.001 ? 1 : 0; const c = mc.shrink(P, B.hit, S, 2, 4); mc.grow(c.d, c.n, size, 4); keep.cover = new Float32Array(size * size); for (let i = 0; i < size * size; i++) keep.cover[i] = c.d[i * 4 + 3]; }
    const q = mc.shrink(P, B.hit, S, 2, 4, i => !keep.cut[i]), d = q.d, ch = pass === 0 ? 4 : 3, out = new Uint8Array(size * size * ch); mc.grow(d, q.n, size, 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4, j = ((size - 1 - y) * size + x) * ch;
      if (pass === 1) { const l = Math.hypot(d[i], d[i + 1], d[i + 2]) || 1; for (let c = 0; c < 3; c++) out[j + c] = u8(d[i + c] / l * 0.5 + 0.5); }
      else if (pass === 2) for (let c = 0; c < 3; c++) out[j + c] = u8(d[i + c]);
      else for (let c = 0; c < 3; c++) out[j + c] = u8(lin2s(Math.max(0, d[i + c])));
      if (pass === 0) out[j + 3] = u8(keep.cover[i / 4]);
    }
    return b64(out);
  };

  /* ---------- 動作：照遊戲的方式每秒算 60 次，每 2 次記一幀（一秒 30 幀）。原地播放：位移不寫進骨架，由引擎移動整隻 ---------- */
  const Q = new T.Quaternion(), Q2 = new T.Quaternion();
  function sim(key, seed) {
    const def = SG.CREATURES[key], inst = def.spawn(), m = { x: 0, y: 0, z: 0, yaw: 0, t: 0, seed: seed, size: 1, data: {}, kick: 0, dieK: 0, act: 0, moveK: 1, ph: 0 }, D = m.data.duel = { clip: '', t: 0, ph: 0, mix: 0, look: new T.Vector3(0, 2, 1e4), lookK: 0 };
    return {
      inst, D, start(name, mix) { D.clip = name; D.t = 0; D.ph = 0; D.mix = mix; },
      step(dt, c, first) {      // c = 這個動作在遊戲裡的前進速度（公尺／秒）與高度；尾巴、流蘇會跟著風走
        if (!first) { D.t += dt; if (def.clips[D.clip].loop) D.ph = D.t / def.clips[D.clip].dur * TAU; m.z += (c.v || 0) * dt; } m.t += dt; m.y = c.y || 0; D.look.z = m.z + 1e4;
        inst.group.position.set(m.x, m.y, m.z); inst.group.updateMatrixWorld(true); def.animate(inst, m, dt);
      },
      pose() { return inst.list.map(b => [b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w, b.scale.x, b.scale.y, b.scale.z]); }
    };
  }
  const mix = (a, b, w) => a.map((p, i) => { const r = b[i], o = p.map((x, k) => x + (r[k] - x) * w); Q.fromArray(p, 3); Q2.fromArray(r, 3); Q.slerp(Q2, w).toArray(o, 3); return o; });
  X.record = function (key, clips, seed) {
    const def = SG.CREATURES[key], out = {};
    for (const name in def.clips) {
      const C = clips[name] || {}, k = def.clips[name], n = Math.max(2, Math.round(k.dur * 30)), dt = k.dur / n / 2, s = sim(key, seed), rec = [];
      const run = (frames, c, take) => { for (let f = 0; f < frames; f++) { s.step(dt, c); s.step(dt, c); if (take) rec.push(s.pose()); } };
      if (k.loop) {
        // 循環：先跑到穩定，再錄兩輪；第二輪漸漸換成第一輪，頭尾就會接在一起（呼吸、尾巴的週期跟動作不一樣長）
        s.start(name, 0); run(n * Math.max(2, Math.ceil(4 / k.dur)), C); rec.push(s.pose()); run(n * 2, C, true);
        out[name] = { loop: true, frames: Array.from({ length: n + 1 }, (_, i) => { const x = i / n; return mix(rec[n + i], rec[i], x * x * (3 - 2 * x)); }) };
      } else {
        const p = C.from || 'stance', pc = clips[p] || {}; s.start(p, 0); run(Math.round(4 / dt / 2), pc);      // 從遊戲裡接在前面的那個動作開始
        s.start(name, C.mix === undefined ? 0.15 : C.mix); s.step(dt, C, true); rec.push(s.pose()); run(n, C, true); out[name] = { loop: false, frames: rec };
      }
      out[name].at = k.at;
      // 貼圖上的眼睛看哪裡、瞳孔多大：照站著的樣子。左右對稱的面共用貼圖，兩眼要一模一樣，不然瞳孔會拼成兩半
      if (name === 'stance') { const u = s.inst.mats[0].userData.u; X.eyes = { uEyeL: [u.uEyeL.value.x, u.uEyeL.value.y, 0, 0], uEyeR: [u.uEyeL.value.x, u.uEyeL.value.y, 0, 0], uEyeS: [u.uEyeS.value.x, u.uEyeS.value.y, u.uEyeS.value.z, 0], uEyeT: u.uEyeT.value.toArray(), uFx: [0, 0, 0, 0] }; }
    }
    X.tracks = out;
    return { eyes: X.eyes, info: Object.keys(out).map(k => [k, out[k].frames.length, out[k].loop]) };
  };
  X.track = name => { const t = X.tracks[name], f = t.frames; return { loop: t.loop, at: t.at, n: f.length, data: b64(new Float32Array(f.flat(2))) }; };

  /* 對答案用：把錄好的姿勢放回遊戲的骨架，用 three.js 算出頂點真正的位置 */
  X.truth = function (key, name, frame) {
    const inst = X.ti = X.ti || SG.CREATURES[key].spawn(), f = X.tracks[name].frames[frame], g = inst.mesh.geometry, n = g.attributes.position.count, out = new Float32Array(n * 3), v = new T.Vector3();
    inst.list.forEach((b, i) => { b.position.fromArray(f[i], 0); b.quaternion.fromArray(f[i], 3); b.scale.fromArray(f[i], 7); });
    inst.group.position.set(0, 0, 0); inst.group.updateMatrixWorld(true); inst.skeleton.update();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.attributes.position, i); inst.mesh.boneTransform(i, v); v.toArray(out, i * 3); }
    return b64(out);
  };
  return X;
})();
1;
