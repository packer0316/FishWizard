/* 石像鬼 V2 • 同一份 UV 發光貼圖，翼縫與眼窩有不同的亮度曲線。
 * 每個實例先複製材質再綁定，幾何與貼圖共用。呼吸相位使用遊戲時間，暫停不會跳幀。 */
(function (global) {
  'use strict';
  const period = 3.2, tau = Math.PI * 2;
  function bind(group) {
    const eyes = new Set(), stone = new Set();
    group.traverse(node => {
      if (!node.isMesh) return;
      for (const m of [].concat(node.material)) {
        if (!m || !m.emissiveMap) continue;
        if (m.name === 'AzureEyes') eyes.add(m);
        else if (m.name === 'WeatheredSlate') stone.add(m);
      }
    });
    const lids = [...eyes], veins = [...stone];
    return function update(seconds, visibility = 1, phase = 0, mode = 'live') {
      const v = Math.max(0, Math.min(1, visibility));
      const a = seconds * tau / period + phase;
      const wave = mode === 'high' ? 1 : mode === 'low' ? 0 : .5 + .5 * Math.sin(a);
      const intensity = (.16 + 2.04 * wave * (.68 + .32 * wave)) * v;
      const gaze = (1.91 + .37 * wave) * v;
      for (let i = 0; i < veins.length; i++) veins[i].emissiveIntensity = intensity;
      for (let i = 0; i < lids.length; i++) lids[i].emissiveIntensity = gaze;
    };
  }
  global.GargoyleLight = { bind, period };
})(window);
