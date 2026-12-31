/* 星盤宴會廳。模型含實體鑲紋與獨立的星盤指針，火焰、照明沿用遊戲的共用資源。 */
(function () {
  'use strict';
  const SG = window.SG, T = THREE, hall = SG.hall = {};
  // 吊燈、壁爐、講台燭火的光：烘進光格，不是真的燈（env.bakeLamps）。
  const lamps = [[-11, 6.8, -13, 62, 25], [11, 6.8, -13, 62, 25], [0, 2.5, -34.15, 86, 16],
    [0, 8, -6, 58, 16], [0, 4.9, 8, 24, 14, 0xff8a3a]];
  const candles = [], wicks = [];
  let needle;
  function chandelier(x, y, z, r) {
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * i / 4;
      const wick = [x+r*Math.sin(a), y+.43+.05*(i%2), z+r*Math.cos(a)];
      candles.push(wick);
      // 每圈六個獨立火舌，背面兩根用燭光補足，共用原本的火焰額度。
      if (i!==3 && i!==5) wicks.push(wick);
    }
  }
  for (const side of [-1,1]) {
    chandelier(side*8.12, 9.18, -32.6, 1.45);
    chandelier(side*10.65, 9.36, -27.6, 1.52);
    chandelier(side*13.06, 9.52, -22.6, 1.65);
    chandelier(side*16.02, 9.84, -17.6, 1.78);
  }
  // 燭光、窗光和石板的細小起伏都固定在世界座標，運鏡時保留光斑位置。
  function slate(m) {
    m.map.wrapS = m.map.wrapT = T.RepeatWrapping;
    m.map.anisotropy = 8;
    m.color.setRGB(.614, .68, .824);
    m.roughness = .54;
    m.envMapIntensity = .28;
    m.customProgramCacheKey = () => 'hall-slate';
    m.onBeforeCompile = s => {
      s.uniforms.uGrain = {value: SG.assets.tex.noise};
      s.vertexShader = 'varying vec3 hallPos;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n hallPos = (modelMatrix * vec4(position,1.)).xyz;');
      s.fragmentShader = 'varying vec3 hallPos;uniform sampler2D uGrain;\n' +
        s.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          vec2 hp = vec2(abs(hallPos.x),hallPos.z);
          float grit = texture2D(uGrain, hallPos.xz*.121).y;
          vec2 tile = floor((hallPos.xz*vec2(1./10.42,-1./11.8)+vec2(.125,.149))*vec2(6.,10.));
          float patina = texture2D(uGrain,(tile+.31)*.123).z;
          float relief = diffuseColor.g*2.5 + .045*grit;
          diffuseColor.rgb = max(vec3(.002),1.57*diffuseColor.rgb-vec3(.027,.019,.015))*(.815+.4*patina);
          float hearth = exp(-length(vec2(hp.x*.35,(hp.y+35.)*.106)));
          float dx = (hp.x-13.-.205*(hp.y+28.))*.61;
          float sideGlow = exp(-dx*dx-abs(hp.y+23.)*.079);
          float flick = texture2D(uGrain,hallPos.xz*vec2(.34,1.4)).x;
          float strip = abs(hp.x-10. + .195*(hp.y+17.) + grit-.5);
          float pool = exp(-.045*abs(hp.y+17.))*(exp(-.44*strip)+.73*exp(-1.96*strip));
          float moonlight = exp(-length((hp-vec2(8.,-5.))*vec2(.24,.15)));
          diffuseColor.rgb *= vec3(.97,.94,.95) + vec3(.23,.38,.64)*moonlight;
          diffuseColor.rgb += (1.22*hearth+sideGlow+1.12*pool)*vec3(.143,.071,.030)*(.12+grit*.48+flick*1.41)*(.53+patina*.81);
        `)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          normal = normalize(normal-vec3(clamp(vec2(dFdx(relief),dFdy(relief))*1.67,-.19,.19),0.));
        `);
    };
  }

  // 以一批朝鏡頭的透明光暈貼住實際燭芯，沿用深度測試，讓樑柱和角色可以擋光。
  function lampGlow(root) {
    const vertices = [], sizes = [], strength = [], uv = [];
    function glow(x,y,z,r,k) {
      for (const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
        vertices.push(x,y,z); sizes.push(r); strength.push(k); uv.push(a,b);
      }
    }
    for (const [x,y,z] of candles) glow(x,y+.09,z,1.08,.49);
    for (const x of [-1.56,1.56]) glow(x,3.95,8.96,.71,.21);
    for (const u of [728,950]) glow((u-841)*.02761,6.75,-36.37,1.44,.51);
    for (const side of [-1,1]) {
      for (const u of [2.42,8.63,13.47,19.68])
        glow(side*(22.9-.4254*u-1.43),2.42,-17.6-.905*u+.67,1.57,.27);
      glow(side*7.95,2.08,-36.52,1.4,.26);
    }
    glow(0,1.3,-36.05,4.65,.29);
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.setAttribute('radius',new T.Float32BufferAttribute(sizes,1));
    g.setAttribute('strength',new T.Float32BufferAttribute(strength,1));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    const mat = new T.ShaderMaterial({
      transparent:true, blending:T.AdditiveBlending, depthWrite:false,
      vertexShader:`attribute float radius, strength;
        varying vec2 v; varying float power;
        void main(){
          vec4 p = modelViewMatrix*vec4(position,1.);
          p.xy += radius*uv; p.z += radius*.29;
          v = uv; power = strength;
          gl_Position = projectionMatrix*p;
        }`,
      fragmentShader:`varying vec2 v; varying float power;
        void main() {
          float a = max(0.,1.-length(v));
          gl_FragColor=vec4(vec3(1.,.394,.098),power*a*a*a);
        }`
    });
    const mesh = new T.Mesh(g,mat);
    mesh.name = 'Candlelight';
    mesh.renderOrder = 6;
    root.add(mesh);
  }

  // 只在新木構材質上疊加吊燈向上的暖光，窗玻璃保留夜色。
  const timberCode = `
        vec3 at = vec3(abs(hallPosition.x),hallPosition.y,hallPosition.z);
        vec3 raw = diffuseColor.rgb;
        float lamp = exp(-length(vec2(at.x-8.1-(at.z+32.6)*.52,at.y-9.9))*.22) *
                     (1.-smoothstep(-18.,-10.,at.z));
        float altitude = smoothstep(10.,25.,at.y);
        vec3 wood = (raw + sqrt(raw)*vec3(.069,.064,.060))*
           (vec3(.78,.94,1.06) - altitude*vec3(.31,.26,.07) + lamp*vec3(1.16,.99,.71));
        float windowGlass = step(at.z,-36.8)*step(at.x,5.26)*step(12.4,at.y);
        vec3 moonlit = raw*vec3(1.32,1.46,1.74) + sqrt(raw)*vec3(.094,.082,.093);
        diffuseColor.rgb = mix(wood,moonlit,windowGlass);
      `;
  function timberLight(mat) {
    mat.customProgramCacheKey = () => 'hall-timber';
    mat.onBeforeCompile = s => {
      s.vertexShader = 'varying vec3 hallPosition;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n hallPosition = (modelMatrix * vec4(position,1.)).xyz;');
      s.fragmentShader = 'varying vec3 hallPosition;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + timberCode);
    };
  }
  const paintCode = `
                diffuseColor.rgb += sqrt(diffuseColor.rgb)*vec3(.061,.048,.039);
                float value = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722));
                diffuseColor.rgb = mix(diffuseColor.rgb,vec3(value),.06*(1.-smoothstep(.05,.32,value)));
              `;
  // 金屬的反光：只看鏡頭方向，不受燈光位置影響
  const gleam = on => s => {
            s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `
              #include <emissivemap_fragment>
              if (${on}) {
                vec3 gleam = reflect(-normalize(vViewPosition),normal);
                float light = pow(max(0.,1.-abs(gleam.x*.82+gleam.y*.39-.18)),9.);
                totalEmissiveRadiance += diffuseColor.rgb*vec3(1.,.76,.48)*(.07+.75*light);
              }
            `);
          };
  const shiny = {Pewter:1, Honey:1, Gilt:1, Bronze:1};

  hall.build = function (scene) {
    if (SG.lit.on) {
      const root = new T.Group();
      root.name = 'hall';
      needle = SG.lit.build('hall', root).parts.Meridian;
      lampGlow(root);
      scene.add(root);
      return root;
    }
    const root = SG.assets.models.hall.scene;
    root.name = 'hall';
    needle = root.getObjectByName('Meridian');
    needle.material = needle.material.clone();
    const painted = new Map();
    root.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material, key = m.name;
      o.receiveShadow = o.name.startsWith('Pavement') || key === 'Slate';
      // 這裡的月光會把所有餐具的影子投到桌面上，地板只需要桌椅的投影。
      o.castShadow = o.name === 'Banquet_Gallery';
      if (key === 'Slate' && SG.perf.on) o.renderOrder = 10;   // 石板的光照最貴：最後畫，被桌椅、柱子、扶手擋住的就不用算
      if (key === 'Gallery' || key === 'Hearth' || key === 'Timber' || key === 'Limewash') {
        // 壁爐、木飾與灰泥牆已有局部光影。灰泥保留月光，木飾只補少量燭光。
        if (!painted.has(key)) {
          m.map.anisotropy = 4;
          const flat = new T.MeshBasicMaterial({map:m.map, side:T.DoubleSide});
          flat.name = key;
          if (key === 'Limewash') flat.color.setRGB(.92, .94, .98);
          else if (key === 'Timber') {
            flat.color.setScalar(.92);
            timberLight(flat);
          }
          else {
            flat.color.setRGB(.9, 1.01, 1.13).multiplyScalar(key === 'Hearth' ? 1.16 : .92);
            flat.onBeforeCompile = s => {
              s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + paintCode);
            };
          }
          painted.set(key, flat);
        }
        o.material = painted.get(key);
      } else {
        m.side = T.DoubleSide;
        if (key === 'Slate' && !m.userData.paving) { slate(m); m.userData.paving=true; }
        if (key === 'Wax') m.emissiveIntensity=1.32;
        if (key === 'Inlay' || key === 'InlayShade') m.roughness = .46;
        if (shiny[key]) m.onBeforeCompile = gleam('true');
      }
    });
    lampGlow(root);
    // 銅、錫、蠟、鑲紋一種；手繪的木飾、壁爐、灰泥牆（不受光）一種。石板與會轉的指針各自一種
    SG.slotmat.scene(root, [{
      key: 'hall-metal', pick: o => o.material.name !== 'Slate' && o !== needle,
      tag: m => shiny[m.name] ? 1 : 0, hook: gleam('sTag > 0.5')
    }]);
    if (SG.slotmat.on) {
      const flat = [];
      root.traverse(o => { if (o.isMesh && o.material.isMeshBasicMaterial) flat.push(o); });
      flat.forEach(o => { if (o.castShadow) SG.perf.shadowOf(o); });
      SG.slotmat.flats(root, flat, { name: 'Painted', opaque: true, code: { Timber: 'vec3 hallPosition = vFlatPos;' + timberCode, Gallery: paintCode, Hearth: paintCode } });
    }
    SG.perf.mergeStatic(root);
    scene.add(root);
    return root;
  };

  hall.light = function (e, scene, nightMap) {
    e.moon.position.set(-12,36,-20);
    e.moon.color.setHex(0xb0bff4);
    e.moon.intensity = 1.06;
    e.hemi.color.setHex(0x8e97bf);
    e.hemi.groundColor.setHex(0x6a4f40);
    e.hemi.intensity = .73;
    e.bakeLamps(lamps, [0xf8c89e, .84], {key: [1,.95,.92,1.3], amb: [1,.86,.76,.72]});
    scene.environment = nightMap;
    scene.fog.color.setHex(0x252027);
    scene.fog.density = .0028;
    scene.background.setHex(0x130e0c);
  };

  hall.fire = function (t) {
    const e = SG.env;
    needle.rotation.z = -.35-t*.03;
    needle.updateMatrix();
    needle.updateMatrixWorld(true);
    for (let i = 0; i < wicks.length; i++) {
      const p = wicks[i];
      e.flame(p[0],p[1],p[2],.26,1.26,i*.73,.48);
    }
    for (let j = 0; j < 4; j++) {
      e.flame((j-1.5)*.53,.49,-36.22,j===0||j===3?1.04:1.61,1.05,j*1.63,.88);
      const u = (j<2?728:950)+(j%2?5:-5);
      e.flame((u-841)*.02761,6.626,-36.37,.31,1.12,j*1.1,.46);
    }
    e.flame(-1.56,3.77,8.96,.42,.83,4.6,.66,.12);
    e.flame(1.56,3.77,8.96,.42,.83,8.5,.66,.12);
  };
})();
