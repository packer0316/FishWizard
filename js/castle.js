/* 風化中庭。Blender 內已對齊木門、火盆、石座和砌體，遊戲沿用原版的照明與石材投影。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE;

  // 青銅磨亮處取自面具、羽肩和月鑰的原貼圖，保留凹紋的暗色氧化層。
  // 沿用場景的火盆、月光與天空反射，兩座守門人共用一次繪製。
  function moonKeyBronze(shader, on) {
    const maps = '#include <normal_fragment_maps>';
    shader.fragmentShader = shader.fragmentShader.replace(maps, maps + `
    if (${on || 'true'}) {
      float wear = smoothstep(0.065, 0.265, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));
      vec3 bronze = vec3(0.72, 0.435, 0.195);
      diffuseColor.rgb = mix(diffuseColor.rgb, bronze, 0.35 * wear);
      metalnessFactor = mix(metalnessFactor, 0.88, wear);
      roughnessFactor = clamp(roughnessFactor + 0.09 - 0.28 * wear, 0.28, 0.75);
      // 遠景縮小時抑制法線細節引起的高光閃爍。
      vec3 nx = dFdx(normal), ny = dFdy(normal);
      float variance = min(0.16, 0.55 * (dot(nx, nx) + dot(ny, ny)));
      roughnessFactor = sqrt(roughnessFactor * roughnessFactor + variance);
    }
    `);
  }

  SG.buildCastle = function (court, stone, fortDetail) {
    const e = SG.env;
    e.balconyFires = []; e.gateFires = [];
    for (const side of [-1,1]) {
      e.gateFires.push(new T.Vector3(3.3*side,.5,-23.4));
      e.balconyFires.push(new T.Vector3(1.56*side,SG.CFG.wizard.y+1.19*e.balconyScale,8.96));
      for (const z of [2.84,-4.44,-11.72]) e.torches.push(new T.Vector3(side*15.18,3.62,z));
    }
    if (SG.lit.on) { SG.lit.build('castle', court); return; }
    const root = SG.assets.models.castle.scene, masonry = {
      CoursedStone:stone([1,.95,.88]),
      OldWard:stone([.62,.61,.64])
    };
    for (const name in masonry) masonry[name].side = T.DoubleSide;     // 看不到的背面已經從模型刪掉，影子要靠剩下的那一面
    root.traverse(o => {
      if (!o.isMesh) return;
      const m=o.material, name=m.name;
      o.castShadow=o.receiveShadow=name!=='OldWard' && name!=='WeatherSlate';
      if (masonry[name]) o.material=masonry[name];
      else if (name.startsWith('modular_fort_01_')) {
        m.color.setRGB(.80,.80,.84);
        m.envMapIntensity=.5;
        m.onBeforeCompile=sh=>fortDetail(sh);
      } else if (name==='WeatherSlate') {
        const tex=SG.assets.tex;
        m.map=tex.tex_roof_col; m.roughness=.85;
        m.color.setRGB(.55,.60,.72);
        m.side=T.DoubleSide;
      } else if (name==='MoonKeyBronze') {
        m.envMapIntensity=1.35;
        m.onBeforeCompile=sh=>moonKeyBronze(sh);
      } else if (name==='Lantern_01_glass') {
        m.transmission=0;m.transparent=true;m.opacity=.25;m.depthWrite=false;m.userData.onePass=true;
        o.castShadow=false;
      } else if (name==='Lantern_01_brass') {
        m.transmission=0;      // 模型檔把黃銅標成會透光。場景裡只要有一個透光材質，three.js 就把整個場景多畫一遍（1080p 每幀多約 7 ms）
      }
    });
    court.add(root);
    // 磚石、屋瓦、青銅、木門、火盆、寶箱、苔石、提燈、城外的地面：同一支著色器一次畫完。三平面投影的石材貼圖跟別的場景共用，另外一次
    SG.slotmat.scene(court, [{
      key: 'moonkeep',
      pick: o => o.material !== masonry.CoursedStone && o.material !== masonry.OldWard && o !== e.floor,
      tag: m => m.name.startsWith('modular_fort_01_') ? 1 : m.name === 'MoonKeyBronze' ? 2 : 0,
      hook: function (sh) { fortDetail(sh, 'sTag == 1.0'); moonKeyBronze(sh, 'sTag == 2.0'); }
    }]);
    const stones = [];
    root.traverse(o => { if (o.isMesh && (o.material === masonry.CoursedStone || o.material === masonry.OldWard)) stones.push(o); });
    const rock = stone(); rock.side = T.DoubleSide;
    SG.slotmat.tint(stones, rock);
  };
})();
