/* Paraways · Le Petit Trianon — PW.architecture (v5 · la casa del lote 1 según el plano de la Arquitecta Lolia Lima y las
   fotos y videos tomados en el lugar en diciembre de 2026)
   Edificaciones y mobiliario en escala real, apoyados en PW.terrain.elevation():
   casa de una planta (huella y aberturas de PW_DATA.house): frente beige con techo de chapa clara de una sola agua que baja
   hacia la pileta y cenefa pizarra; bloque alto del dormitorio; puerta doble de madera entre dos faroles bajo una pérgola
   pizarra; galería abierta con postes blancos, vidrio sin marcos y parrilla; depósito blanco; pérgola de la enredadera;
   cochera de listones; explanada de piedra y pileta con el jacuzzi redondo, borde claro y cantos rodados. driveway de
   adoquines con cordón; portón de pilares de piedra, hojas de reja, linternas, casilla, rejilla y cartel bordó con
   letras doradas; cerco perimetral (piedra + varas + postes); faroles, bancos y tótems. Todo se funde por material en
   pocos meshes ('arch-<bucket>') más las placas de lote, los cantos rodados (instancias) y los halos; hasta 6 PointLight de noche.
   Texturas: PW.textures.canvas(name) (CanvasTexture) con UV en metros por cara; reflejos con un mapa equirectangular
   de cielo dibujado en canvas (three lo convierte a PMREM). Sin Math.random, sin fetch, sin imágenes externas. */
(function () {
  'use strict';
  window.PW = window.PW || {};

  PW.architecture = {
    build: function (ctx) {
      const THREE = ctx.THREE, D = ctx.data, T = ctx.terrain;
      const elevation = ctx.elevation || T.elevation;
      const makeRng = ctx.rng || PW.rng;
      const shadows = ctx.shadows !== false;
      const low = ctx.quality === 'low';
      const group = new THREE.Group(); group.name = 'architecture';
      const disposables = [];           /* geometrías, materiales y texturas propias */
      const keep = o => { disposables.push(o); return o; };
      const maxAniso = ctx.renderer && ctx.renderer.capabilities ? Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy() || 1) : 4;
      const rnd = makeRng(1618);

      /* ------------------------------------------------------------------ utilidades geométricas */
      function mat4(tx, ty, tz, ry, sx, sy, sz, rx, rz) {
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0));
        m.compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(sx || 1, sy || 1, sz || 1));
        return m;
      }
      /* Une geometrías (posición + normal + uv) en una sola no indexada. */
      function merge(parts) {
        const list = []; let count = 0;
        for (const p of parts) {
          let g = p.g; if (g.index) { const ni = g.toNonIndexed(); g.dispose(); g = ni; }
          if (p.m) g.applyMatrix4(p.m);
          if (!g.attributes.normal) g.computeVertexNormals();
          list.push(g); count += g.attributes.position.count;
        }
        const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2); let o = 0;
        for (const g of list) {
          pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
          if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
          o += g.attributes.position.count; g.dispose();
        }
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        return out;
      }
      /* Acumuladores por material: cada entrada termina en UN mesh. */
      const buckets = {};
      function add(bucket, g, m) { (buckets[bucket] = buckets[bucket] || []).push({ g, m }); }
      /* UV de una BoxGeometry en metros por cara (u a lo ancho, v a lo alto). grain: el eje largo de cada cara pasa a u
         (la veta de la madera corre a lo largo de la pieza). off: corrimiento para que piezas vecinas no repitan el mismo tile. */
      function boxUV(g, w, h, d, grain, off) {
        const a = g.attributes.uv, ou = off ? off[0] : 0, ov = off ? off[1] : 0;
        for (let i = 0; i < a.count; i++) {
          const f = i >> 2; let fw, fh;
          if (f < 2) { fw = d; fh = h; } else if (f < 4) { fw = w; fh = d; } else { fw = w; fh = h; }
          let u = a.getX(i) * fw, v = a.getY(i) * fh;
          if (grain && fh > fw * 1.5) { const t = u; u = v; v = t; }
          a.setXY(i, u + ou, v + ov);
        }
      }
      /* Caja en coordenadas de plano: centro (cx, cy) en metros, base a altura absoluta yBase (mundo), giro ry en el plano.
         o: { grain:true (madera), off:[u,v], rx, rz } */
      function box(bucket, cx, cy, yBase, w, h, d, ry, o) {
        const g = new THREE.BoxGeometry(w, h, d); o = o || {};
        boxUV(g, w, h, d, o.grain, o.off);
        add(bucket, g, mat4(cx, yBase + h / 2, -cy, ry || 0, 1, 1, 1, o.rx, o.rz));
      }
      /* Plano vertical de (ax,ay) a (bx,by), base yBase, alto h, cara hacia la derecha del recorrido (exterior si el polígono gira antihorario). UV en metros. */
      function wallPlane(bucket, ax, ay, bx, by, yBase, h, offset, uvOff) {
        const len = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax);
        const g = new THREE.PlaneGeometry(len, h);
        const a = g.attributes.uv, ou = uvOff ? uvOff[0] : 0, ov = uvOff ? uvOff[1] : 0;
        for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * len + ou, a.getY(i) * h + ov);
        const nx = Math.sin(ang), ny = -Math.cos(ang), off = offset || 0;
        add(bucket, g, mat4((ax + bx) / 2 + nx * off, yBase + h / 2, -((ay + by) / 2 + ny * off), ang));
      }
      /* Plano horizontal mirando arriba, centro (cx, cy), altura y absoluta, w × d metros (UV en metros). */
      function flatPlane(bucket, cx, cy, y, w, d, ry) {
        const g = new THREE.PlaneGeometry(w, d); const a = g.attributes.uv;
        for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * w + cx, a.getY(i) * d + cy);
        add(bucket, g, mat4(cx, y, -cy, ry || 0, 1, 1, 1, -Math.PI / 2));
      }
      /* UV de cilindros/conos en metros (perímetro × alto). */
      function cylUV(g, circ, h) { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * circ, a.getY(i) * h); return g; }
      /* (lx, ly) locales girados ry alrededor de (ox, oy) → coordenadas de plano */
      const rot = (ox, oy, ry, lx, ly) => [ox + lx * Math.cos(ry) - ly * Math.sin(ry), oy + lx * Math.sin(ry) + ly * Math.cos(ry)];

      /* ------------------------------------------------------------------ texturas */
      function canvasTex(wpx, hpx, draw, repeat) {
        const c = document.createElement('canvas'); c.width = wpx; c.height = hpx;
        draw(c.getContext('2d'), wpx, hpx);
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = repeat === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        t.anisotropy = maxAniso; t.needsUpdate = true; return keep(t);
      }
      /* Texturas procedurales de PW.textures (map sRGB + bump/normal lineales) con repeat = 1 / metros por tile, memoizadas. */
      const TX = window.PW.textures && typeof PW.textures.canvas === 'function' ? PW.textures : null;
      const texCache = new Map();
      function tex(name, fallback) {
        if (texCache.has(name)) return texCache.get(name);
        let r = null, tile = null;
        if (TX) {
          try { r = TX.canvas(name, !low); tile = TX.tile && TX.tile[name]; } catch (e) { r = null; }
          if (!r && fallback) { try { r = TX.canvas(fallback, !low); tile = TX.tile && TX.tile[fallback]; } catch (e) { r = null; } }
        }
        const m = (tile && tile.m) || 1;
        const mk = (cv, linear) => {
          const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = maxAniso;
          t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.repeat.set(1 / m, 1 / m); t.needsUpdate = true; return keep(t);
        };
        const e = { map: r && r.map ? mk(r.map, false) : null, bump: r && r.bump ? mk(r.bump, true) : null, normal: r && r.normal ? mk(r.normal, true) : null, m, tile: tile || {} };
        texCache.set(name, e); return e;
      }
      /* cielo equirectangular dibujado en canvas: el renderer lo convierte a PMREM; lo usan vidrios, agua y metales */
      const envTex = (function () {
        const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
        const sky = x.createLinearGradient(0, 0, 0, 64); sky.addColorStop(0, '#3C5FA3'); sky.addColorStop(0.5, '#8DB0D9'); sky.addColorStop(0.9, '#EFD5B0'); sky.addColorStop(1, '#F6E2C2');
        x.fillStyle = sky; x.fillRect(0, 0, 256, 64);
        const gnd = x.createLinearGradient(0, 64, 0, 128); gnd.addColorStop(0, '#C9C2A2'); gnd.addColorStop(0.12, '#88A35A'); gnd.addColorStop(1, '#4A6632');
        x.fillStyle = gnd; x.fillRect(0, 64, 256, 64);
        const sun = x.createRadialGradient(70, 44, 0, 70, 44, 34); sun.addColorStop(0, 'rgba(255,250,238,1)'); sun.addColorStop(0.14, 'rgba(255,232,190,0.85)'); sun.addColorStop(1, 'rgba(255,214,160,0)');
        x.fillStyle = sun; x.fillRect(0, 0, 256, 64);
        const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return keep(t);
      })();
      /* rejilla metálica del piso del portón */
      const texRejilla = canvasTex(64, 64, (x, w, h) => {
        x.fillStyle = '#2B2A28'; x.fillRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) { x.fillStyle = '#6E6A63'; x.fillRect(0, i * 8, w, 3); x.fillStyle = '#8C877E'; x.fillRect(0, i * 8, w, 1); }
      });
      /* cartel "LE PETIT TRIANON": placa bordó, filete oro y letras doradas nítidas (2048 px de ancho) */
      const texCartel = canvasTex(2048, 768, (x, w, h) => {
        x.fillStyle = '#6B1018'; x.fillRect(0, 0, w, h);
        const vg = x.createLinearGradient(0, 0, 0, h); vg.addColorStop(0, 'rgba(255,255,255,0.08)'); vg.addColorStop(1, 'rgba(0,0,0,0.18)'); x.fillStyle = vg; x.fillRect(0, 0, w, h);
        x.strokeStyle = '#D9B877'; x.lineWidth = 10; x.strokeRect(52, 52, w - 104, h - 104);
        x.strokeStyle = '#B8935A'; x.lineWidth = 3; x.strokeRect(84, 84, w - 168, h - 168);
        x.textAlign = 'center'; x.textBaseline = 'middle';
        const family = 'Newsreader, Georgia, "Times New Roman", serif';
        const spaced = (txt, size, weight, y, sp, fill, shadow) => {
          x.font = weight + ' ' + size + 'px ' + family; let tw = 0;
          for (const ch of txt) tw += x.measureText(ch).width + sp;
          let cx = w / 2 - (tw - sp) / 2;
          for (const ch of txt) {
            const cw = x.measureText(ch).width;
            if (shadow) { x.fillStyle = 'rgba(40,6,10,0.9)'; x.fillText(ch, cx + cw / 2 + 4, y + 5); }
            x.fillStyle = fill; x.fillText(ch, cx + cw / 2, y); cx += cw + sp;
          }
        };
        spaced('LE PETIT TRIANON', 168, '500', h / 2 - 48, 16, '#E3C27E', true);
        x.fillStyle = '#CFAD74'; x.fillRect(w / 2 - 130, h / 2 + 86, 260, 3);
        spaced('SAN BERNARDINO', 58, '400', h / 2 + 156, 10, '#D9B877', false);
      }, false);
      /* atlas de números de lote (8 celdas de 256 px): placa marfil con número bordó en serif y filete oro */
      const texNumeros = canvasTex(2048, 256, (x, w, h) => {
        for (let i = 0; i < 8; i++) {
          const ox = i * 256;
          x.fillStyle = '#F4EFE2'; x.fillRect(ox, 0, 256, 256);
          x.strokeStyle = '#B8935A'; x.lineWidth = 8; x.strokeRect(ox + 16, 16, 224, 224);
          x.strokeStyle = '#D9B877'; x.lineWidth = 2; x.strokeRect(ox + 30, 30, 196, 196);
          x.fillStyle = '#6B1018'; x.textAlign = 'center'; x.textBaseline = 'middle';
          x.font = '600 150px Newsreader, Georgia, "Times New Roman", serif';
          if (i > 0) x.fillText(String(i), ox + 128, 132);
        }
      }, false);

      /* ------------------------------------------------------------------ materiales (uno por bucket) */
      const std = o => keep(new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, o)));
      /* material con textura de PW.textures: o = { tint, plain (color sin textura), roughness, bumpScale, normalScale, extra } */
      function texMat(name, o) {
        o = o || {}; const t = tex(name, o.fallback);
        const m = std(Object.assign({ color: (t.map || t.normal) ? (o.tint !== undefined ? o.tint : 0xffffff) : (o.plain !== undefined ? o.plain : 0xC9C2B4), roughness: o.roughness !== undefined ? o.roughness : (t.tile.rough || 0.9) }, o.extra || {}));
        if (t.map) m.map = t.map;
        if (t.bump && o.bump !== false) { m.bumpMap = t.bump; m.bumpScale = o.bumpScale !== undefined ? o.bumpScale : (t.tile.bump || 0.02); }
        if (t.normal) { m.normalMap = t.normal; const s = o.normalScale !== undefined ? o.normalScale : (t.tile.normal || 0.4); m.normalScale = new THREE.Vector2(s, s); }
        return m;
      }
      const M = {
        /* revoque beige del frente (el de las fotos, a la luz) con el relieve del 'plaster'; blanco cálido en la galería y el
           depósito; plinto: base de la casilla y del cartel */
        revoque: texMat('plaster', { tint: 0xC9B69C, plain: 0xC2AF95, roughness: 0.88, bumpScale: 0.007 }),
        claro: texMat('plaster', { tint: 0xEDEAE3, plain: 0xE6E2DA, roughness: 0.9, bumpScale: 0.004 }),
        plinto: texMat('plaster', { tint: 0xADA69A, plain: 0xA79F93, roughness: 0.92, bumpScale: 0.006 }),
        /* interior a la vista por el vidrio de la galería; de noche queda encendido */
        interior: std({ color: 0xC3B6A1, roughness: 0.8, emissive: 0x000000 }),
        /* cielo raso del alero (neutro: compensa el rebote verde del césped), piedra continua de la explanada y el borde, y piso pulido */
        sofito: std({ color: 0xAC9FD2, roughness: 0.95 }),
        travertino: texMat('plaster', { tint: 0xCBBD9F, plain: 0xC6B899, roughness: 0.8, bumpScale: 0.002 }),
        piso: std({ color: 0xBFB8AB, roughness: 0.24, metalness: 0, envMap: envTex, envMapIntensity: 0.55 }),
        /* losa de techo (membrana clara) — también el techo cónico de la casilla */
        losa: texMat('plaster', { tint: 0xDDDAD2, plain: 0xD6D2C9, roughness: 0.9, bumpScale: 0.003 }),
        /* cortina de lino con pliegues suaves, detrás del vidrio (de noche emite con su propio mapa: se ven los pliegues) */
        cortina: texMat('curtain', { tint: 0xA3AAAE, plain: 0x9CA4A9, roughness: 1, bumpScale: 0.004 }),
        planta: std({ color: 0x5B7748, roughness: 0.62, side: THREE.DoubleSide }),
        pastoNegro: std({ color: 0x3B5135, roughness: 0.8, side: THREE.DoubleSide }),
        piedra: texMat('stone', { tint: 0xFFFFFF, plain: 0x9A8E7A, roughness: 0.95, bumpScale: 0.06 }),
        piedraClara: texMat('paver', { tint: 0xE6DECF, plain: 0xD8D0BC, roughness: 0.82, bumpScale: 0.012 }),
        adoquin: texMat('paver', { tint: 0xC4BAA4, plain: 0xB9AE98, roughness: 0.95, bumpScale: 0.02 }),
        madera: texMat('wood', { fallback: 'deck', plain: 0xA47A46, roughness: 0.72 }),
        puerta: texMat('wood', { fallback: 'deck', tint: 0x9A5A3C, plain: 0x6E3F28, roughness: 0.6 }),
        canto: texMat('gravel', { tint: 0x9A7660, plain: 0x8E6C58, roughness: 0.95, bumpScale: 0.05 }),
        varas: texMat('slatsAlpha', { plain: 0xA98E66, roughness: 0.9, extra: { alphaTest: 0.5, side: THREE.DoubleSide, transparent: false } }),
        /* antracita oscura (#383C40) pintada: marcos y parantes de ventanas, puerta, macetas, remates de la casilla */
        carpinteria: std({ color: 0x383C40, roughness: 0.55, metalness: 0.2, envMap: envTex, envMapIntensity: 0.4 }),
        /* pizarra con algo de reflejo: cenefa del techo, pérgola de entrada, cochera y conducto de la parrilla */
        alero: std({ color: 0x596271, roughness: 0.55, metalness: 0.06, envMap: envTex, envMapIntensity: 0.55 }),
        /* vidrio de ventanas: oscuro, reflectante y semitransparente (la cortina se ve detrás, apagada); de noche apenas emisivo */
        ventana: std({ color: 0x2F3A41, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.58, depthWrite: false, envMap: envTex, envMapIntensity: 1.1, emissive: 0x000000 }),   /* vidrio oscuro reflectante; la cortina asoma apagada detrás */
        /* vidrio oscuro de la puerta (sobre la hoja antracita), con reflejo: un punto más claro y azulado que la hoja
           (0x2E373B se confundía con la hoja a la sombra del alero) */
        vidrioPuerta: std({ color: 0x2A3237, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.7, depthWrite: false, envMap: envTex, envMapIntensity: 0.45, emissive: 0x000000 }),
        /* vidrio sin marcos de la galería: casi transparente, con reflejo */
        cristal: std({ color: 0x9FB4BC, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, envMap: envTex, envMapIntensity: 1.3 }),
        agua: texMat('water', { tint: 0x3E9EC3, plain: 0x4FA3C7, roughness: 0.1, normalScale: 0.55, extra: { transparent: true, opacity: 0.76, depthWrite: false, envMap: envTex, envMapIntensity: 1.0 } }),
        poolTile: texMat('poolTile', { plain: 0x7CC4DC, roughness: 0.4 }),
        hierro: std({ color: 0x1F1B1A, roughness: 0.5, metalness: 0.7, envMap: envTex, envMapIntensity: 0.5 }),
        cabezal: std({ color: 0xF3E8D0, roughness: 0.3, metalness: 0, emissive: 0x000000 }),
        rejilla: std({ color: 0xFFFFFF, map: texRejilla, roughness: 0.5, metalness: 0.5 }),
        cartel: std({ color: 0xFFFFFF, map: texCartel, roughness: 0.55, emissive: 0xFFFFFF, emissiveMap: texCartel, emissiveIntensity: 0 }),
        numeros: std({ color: 0xFFFFFF, map: texNumeros, roughness: 0.7 }),
        tela: std({ color: 0xF4ECD9, roughness: 1, side: THREE.DoubleSide }),
      };
      /* el agua lleva su propio mapa de normales animado */
      const aguaNormal = M.agua.normalMap;
      /* el sol en el agua brilla sin quemarse: por debajo del umbral del resplandor (2,4), que si no lo vuelve una mancha blanca */
      M.agua.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = outgoingLight / max( 1.0, max( outgoingLight.r, max( outgoingLight.g, outgoingLight.b ) ) / 1.5 );\n#include <opaque_fragment>'); };
      /* de noche la cortina emite con su propio mapa (los pliegues modulan la luz; sin esto la ventana es un rectángulo plano) */
      if (M.cortina.map) M.cortina.emissiveMap = M.cortina.map;
      /* en móvil (quality 'low') solo proyectan sombra los volúmenes que la definen: cada bucket que proyecta cuesta un draw call más */
      const castList = low
        ? { revoque: true, claro: true, plinto: true, madera: true, piedra: true, hierro: true, piedraClara: true, varas: true, carpinteria: true, alero: true, travertino: true }
        : { revoque: true, claro: true, plinto: true, losa: true, madera: true, piedra: true, hierro: true, piedraClara: true, varas: true, tela: true, carpinteria: true, alero: true, planta: true, pastoNegro: true, travertino: true };
      const receiveList = { travertino: true, piso: true, sofito: true, adoquin: true, piedraClara: true, madera: true, puerta: true, canto: true, interior: true, tela: true, claro: true, revoque: true, plinto: true, losa: true, piedra: true, rejilla: true, poolTile: true, carpinteria: true, alero: true, cortina: true };

      /* ================================================================== (1) LA CASA DEL LOTE 1 (una sola planta) */
      /* Planta de la Arquitecta Lolia Lima (PW_DATA.house) y alturas medidas sobre las fotos del lugar (12-2026): frente beige
         con techo de chapa de una sola agua que baja hacia la pileta, bloque alto del dormitorio, galería abierta con vidrio
         sin marcos, depósito blanco, explanada de piedra, pileta con el jacuzzi redondo y cantos rodados. */
      const H = D.house, vols = H.volumes || [], PL = H.pool, EX = H.explanada;
      const byName = n => vols.find(v => v.name.indexOf(n) === 0);
      const cesped = (x, y) => elevation(x, y) + 0.2;                    /* cara superior del prisma de césped del lote (núcleo, lift 0,2) */
      /* niveles: la explanada (hd) queda 3 cm sobre el césped en su punto más alto; el piso de la casa (hb), dos escalones arriba */
      const hd = cesped(EX.x1, PL.y1 + 1.5) + 0.03, hb = hd + 0.30;
      let gmin = 1e9; vols.forEach(v => { gmin = Math.min(gmin, elevation(v.x0, v.y0)); }); gmin -= 0.35;
      /* caja por su huella en el plano */
      const caja = (b, x0, y0, x1, y1, z0, z1, o) => box(b, (x0 + x1) / 2, (y0 + y1) / 2, z0, x1 - x0, z1 - z0, y1 - y0, 0, o);
      /* superficie de contorno libre (con huecos) a altura z, constante o función de (x, y); boca abajo si abajo = true. UV en metros */
      function plano(b, poly, huecos, z, abajo) {
        const v2 = P => P.map(p => new THREE.Vector2(p[0], p[1]));
        const pts = v2(poly), hs = (huecos || []).map(h => v2(h)); if (THREE.ShapeUtils.area(pts) < 0) pts.reverse(); hs.forEach(h => { if (THREE.ShapeUtils.area(h) > 0) h.reverse(); });
        const all = pts.concat(...hs), pos = [], uv = [], f = typeof z === 'function' ? z : () => z;
        THREE.ShapeUtils.triangulateShape(pts, hs).forEach(t => (abajo ? [t[0], t[2], t[1]] : t).forEach(i => { const p = all[i]; pos.push(p.x, f(p.x, p.y), -p.y); uv.push(p.x, p.y); }));
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); add(b, g, null);
      }
      /* faja vertical a lo largo de un contorno (cara hacia la derecha del recorrido: afuera si gira antihorario); z0 y z1 constantes o función de (x, y) */
      function faja(b, poly, z0, z1, abierta) {
        const f0 = typeof z0 === 'function' ? z0 : () => z0, f1 = typeof z1 === 'function' ? z1 : () => z1, pos = [], uv = []; let u = 0;
        for (let i = 0; i < poly.length - (abierta ? 1 : 0); i++) {
          const p = poly[i], q = poly[(i + 1) % poly.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
          const a = [p[0], f0(p[0], p[1]), -p[1]], c = [q[0], f0(q[0], q[1]), -q[1]], d = [q[0], f1(q[0], q[1]), -q[1]], e = [p[0], f1(p[0], p[1]), -p[1]];
          [[a, u], [c, u + L], [d, u + L], [a, u], [d, u + L], [e, u]].forEach(k => { pos.push(k[0][0], k[0][1], k[0][2]); uv.push(k[1], k[0][1]); }); u += L;
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); add(b, g, null);
      }
      /* contorno antihorario corrido d metros hacia afuera (negativo: hacia adentro) */
      function corre(poly, d) {
        const n = poly.length;
        return poly.map((p, i) => {
          const a = poly[(i + n - 1) % n], c = poly[(i + 1) % n], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]), l2 = Math.hypot(c[0] - p[0], c[1] - p[1]);
          const n1 = [(p[1] - a[1]) / l1, -(p[0] - a[0]) / l1], n2 = [(c[1] - p[1]) / l2, -(c[0] - p[0]) / l2], k = d / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
          return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
        });
      }
      /* cuerpo de techo plano: muros, canto del parapeto y losa clara retranqueada */
      function cuerpo(b, poly, z1, par) {
        const dentro = corre(poly, -0.18);
        faja(b, poly, gmin, z1); plano(b, poly, [dentro], z1); faja(b, dentro.slice().reverse(), z1 - par, z1); plano('losa', dentro, null, z1 - par);
      }
      /* ventana sobre el tramo a → b (normal exterior a la derecha del recorrido): vidrio, cortina detrás, marco claro y parantes */
      function ventana(ax, ay, bx, by, yBase, h, o) {
        o = o || {};
        const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, nx = uy, ny = -ux, ang = Math.atan2(uy, ux), fr = 0.055, dp = 0.07;
        const at = (s, off) => [ax + ux * s + nx * off, ay + uy * s + ny * off];
        wallPlane('ventana', ax, ay, bx, by, yBase, h, 0.04); wallPlane('cortina', ax, ay, bx, by, yBase, h, 0.012, [o.u || 0, 0]);
        const mid = at(L / 2, dp / 2), l = at(-fr / 2, dp / 2), r = at(L + fr / 2, dp / 2);
        box('losa', mid[0], mid[1], yBase - fr, L + 2 * fr, fr, dp, ang); box('losa', mid[0], mid[1], yBase + h, L + 2 * fr, fr, dp, ang);
        box('losa', l[0], l[1], yBase, fr, h, dp, ang); box('losa', r[0], r[1], yBase, fr, h, dp, ang);
        const n = o.panes || 2; for (let i = 1; i < n; i++) { const p = at(L * i / n, dp / 2); box('losa', p[0], p[1], yBase, 0.045, h, dp, ang); }
      }
      const sconces = [];  /* faroles de pared: [x, y, yCentroDelVidrio] (halo de noche) */
      /* farol de pared de cuatro caras: el mismo diseño que las linternas del portón a escala 0,6; y = altura del centro; ang = normal de la fachada */
      function sconce(px, py, y, ang) {
        const nx = Math.sin(ang), ny = -Math.cos(ang), ox = px + nx * 0.15, oy = py + ny * 0.15;
        box('hierro', px + nx * 0.01, py + ny * 0.01, y - 0.06, 0.08, 0.12, 0.02, ang);
        box('hierro', px + nx * 0.08, py + ny * 0.08, y - 0.015, 0.03, 0.03, 0.16, ang);
        sconces.push([ox, oy, lanternHead(ox, oy, y - 0.19, 0.6)]);
      }
      const OESTE = -Math.PI / 2, ESTE = Math.PI / 2;

      if (vols.length) {
        /* --- techo de chapa clara: una sola agua (5,7 %) del frente hacia la pileta, con cenefa pizarra en todo el borde --- */
        const xf = 44.05, xr = 54.95, zt = x => hb + 3.6 - 0.057 * (x - xf), gr = 0.3;
        const techo = [[xf, 15.72], [50.45, 15.72], [50.45, 14.3], [xr, 14.3], [xr, 22], [50.6, 22], [50.6, 24.85], [45.02, 24.85], [45.02, 22.95], [xf, 22.95]];
        plano('losa', techo, null, zt); faja('alero', techo, x => zt(x) - gr, zt); plano('sofito', techo, null, x => zt(x) - gr, true);
        caja('alero', xr - 0.08, 14.3, xr + 0.12, 22, hb + 2.5, hb + 2.78);                                   /* canaleta sobre la galería */
        if (!low) {   /* nervios de la chapa, en el sentido de la caída */
          const rz = -Math.atan(0.057);
          for (let y = 14.6; y < 24.8; y += 0.48) { const a = y < 15.72 ? 50.45 : y < 22.95 ? xf : 45.02, b = y < 22 ? xr : 50.6, m = (a + b) / 2; box('losa', m, y, zt(m) - 0.005, b - a - 0.04, 0.045, 0.04, 0, { rz }); }
        }
        /* --- estar, comedor y cocina: muros de 20 cm y el interior a la vista por el vidrio de la galería --- */
        const alto = hb + 3.24;
        faja('revoque', [[45.4, 24.62], [45.4, 22.69], [44.46, 22.69], [44.46, 15.7]], gmin, alto, true);     /* frente, con el quiebre junto a la cochera */
        faja('revoque', [[50.6, 24.62], [45.4, 24.62]], gmin, alto, true); faja('revoque', [[44.46, 15.7], [50.6, 15.7]], hb + 2.5, alto, true);
        plano('piso', [[44.66, 15.72], [50.5, 15.72], [50.5, 24.42], [45.6, 24.42], [45.6, 22.49], [44.66, 22.49]], null, hb + 0.004);
        faja('interior', [[50.5, 15.74], [44.66, 15.74], [44.66, 22.49], [45.6, 22.49], [45.6, 24.42], [50.5, 24.42]], hb, hb + 2.95, true);
        caja('carpinteria', 46.2, 16.6, 47.1, 18.9, hb, hb + 0.72); caja('puerta', 47.6, 20, 48.6, 21.7, hb, hb + 0.76); caja('carpinteria', 46.6, 22.9, 49.2, 23.5, hb, hb + 0.92);
        caja('puerta', 44.66, 16.72, 44.71, 18.18, hb, hb + 2.08); wallPlane('cortina', 44.68, 19.98, 44.68, 21.85, hb + 0.96, 0.98, 0);       /* la puerta y la ventana del frente, vistas desde adentro */
        caja('hierro', 47.2, 15.75, 48.2, 15.8, hb + 0.3, hb + 0.95); caja('hierro', 47.15, 15.75, 48.3, 15.84, hb + 1.5, hb + 2.12);          /* hogar y televisor */
        /* --- frente: ventana, puerta doble de madera entre dos faroles y pérgola de entrada sobre un solo poste --- */
        const X = 44.46;
        ventana(X, 21.85, X, 19.98, hb + 0.96, 0.98);
        {
          const y0 = 16.72, y1 = 18.18, h = 2.08, m = (y0 + y1) / 2, w = (y1 - y0) / 2;
          caja('puerta', X - 0.07, y0 - 0.09, X + 0.02, y1 + 0.09, hb - 0.02, hb + h + 0.09);
          for (const k of [-1, 1]) {
            const c = m + k * w / 2, a = c - w / 2 + 0.13, b = c + w / 2 - 0.13;
            caja('puerta', X - 0.12, c - w / 2 + 0.012, X - 0.05, c + w / 2 - 0.012, hb, hb + h);
            wallPlane('vidrioPuerta', X, b, X, a, hb + 0.62, h - 0.82, 0.125);
            for (let i = 1; i < 4; i++) box('hierro', X - 0.135, a + (b - a) * i / 4, hb + 0.62, 0.014, h - 0.82, 0.014);
            for (const q of [0.9, 1.3, 1.68]) box('hierro', X - 0.135, c, hb + q, 0.014, 0.014, b - a);
            box('hierro', X - 0.15, m + k * 0.07, hb + 0.95, 0.03, 0.26, 0.03);
          }
          sconce(X, 18.72, hb + 1.98, OESTE); sconce(X, 16.2, hb + 1.98, OESTE);
        }
        const P0 = byName('acceso'), zp = hb + 2.63;
        caja('piedraClara', P0.x0, P0.y0, X, P0.y1, gmin, hb - 0.04);                                        /* piso del acceso y su escalón */
        caja('piedraClara', P0.x0 - 0.36, P0.y0 + 0.3, P0.x0, P0.y1, gmin, (hb - 0.04 + cesped(P0.x0 - 0.4, 17.4)) / 2 + 0.02);
        [P0.x0 + 0.12, (P0.x0 + X) / 2, X - 0.08].forEach(x => caja('alero', x - 0.05, P0.y0 + 0.02, x + 0.05, P0.y1 + 0.35, zp - 0.17, zp - 0.02));
        for (let i = 0; i <= 8; i++) { const y = P0.y0 + 0.1 + i * 0.45; caja('alero', P0.x0 - 0.12, y - 0.03, X, y + 0.03, zp - 0.02, zp + 0.09); }
        caja('alero', P0.x0 + 0.06, P0.y1 - 0.26, P0.x0 + 0.19, P0.y1 - 0.13, gmin, zp - 0.17);
        /* camino de losas hasta la vereda, alineado con la puerta */
        {
          const y = 17.45, lot1 = D.lots.find(l => l.id === 1), side = lot1 && (lot1.sides || []).filter(s => s.calle).sort((a, b) => b.len - a.len)[0];
          let xs = P0.x0 - 6; if (side && Math.abs(side.b[1] - side.a[1]) > 1e-6) xs = side.a[0] + (side.b[0] - side.a[0]) * (y - side.a[1]) / (side.b[1] - side.a[1]);
          for (let s = xs + 0.55; s < P0.x0 - 0.8; s += 0.86) box('piedraClara', s, y, cesped(s, y) - 0.02, 0.62, 0.06, 1.15, 0, { off: [s, 0] });
        }
        /* --- dormitorios: bloque alto al frente y cuerpo bajo detrás, los dos de techo plano --- */
        const d1 = byName('dormitorio 1'), d2 = byName('dormitorio 2'), bn = byName('baño');
        cuerpo('revoque', [[d1.x0, d1.y0], [d1.x1, d1.y0], [d1.x1, d1.y1], [d1.x0, d1.y1]], hb + d1.h, 0.35);
        cuerpo('revoque', [[bn.x0, bn.y0], [d2.x0, bn.y0], [d2.x0, d2.y0], [d2.x1, d2.y0], [d2.x1, d2.y1], [bn.x1, d2.y1], [bn.x1, bn.y1], [bn.x0, bn.y1]], hb + d2.h, 0.28);
        ventana(d1.x0, 14.14, d1.x0, 12.9, hb + 1.1, 0.95, { u: 2 }); sconce(d1.x0, 15.15, hb + 2.15, OESTE);
        ventana(46, bn.y0, 46.8, bn.y0, hb + 1.55, 0.5, { panes: 1, u: 3 }); ventana(50, d2.y0, 51.4, d2.y0, hb + 1.0, 1.05, { u: 4 });
        ventana(d2.x1, 12.05, d2.x1, 13.3, hb + 0.02, 2.2, { u: 5 }); sconce(d2.x1, 11.45, hb + 1.95, ESTE);
        /* equipos de aire sobre el techo plano */
        [[51.6, 13.5], [49.9, 13.5]].forEach(p => { caja('losa', p[0] - 0.42, p[1] - 0.16, p[0] + 0.42, p[1] + 0.16, hb + d2.h - 0.18, hb + d2.h + 0.46); add('hierro', new THREE.CylinderGeometry(0.2, 0.2, 0.02, low ? 10 : 18), mat4(p[0] - 0.12, hb + d2.h + 0.15, -(p[1] + 0.165), 0, 1, 1, 1, Math.PI / 2)); });
        /* --- pérgola de la enredadera, sobre la salida del dormitorio al jardín (el follaje lo pone PW.vegetation) --- */
        const pv = byName('pérgola'), zv = hb + pv.h;
        for (let i = 0; i < 8; i++) { const y = pv.y0 + 0.1 + i * (pv.y1 - pv.y0 - 0.2) / 7; caja('madera', pv.x0, y - 0.035, pv.x1 + 0.12, y + 0.035, zv, zv + 0.12, { grain: true }); }
        caja('claro', pv.x1 - 0.12, pv.y0, pv.x1, pv.y1, zv - 0.12, zv); caja('claro', pv.x1 - 0.1, pv.y0, pv.x1, pv.y0 + 0.1, gmin, zv - 0.12);
        caja('piedraClara', pv.x0, pv.y0 + 0.4, pv.x1 - 0.1, pv.y1, gmin, hd + 0.1);
        /* --- galería abierta: piso claro un escalón sobre la explanada, muros blancos, tres postes finos y el vidrio sin marcos --- */
        const G0 = byName('galería'), xg = G0.x1;
        caja('travertino', G0.x0 - 0.12, G0.y0, xg, G0.y1, gmin, hb); caja('travertino', xg, 16.6, xg + 0.62, 20.1, gmin, hd + 0.15);
        plano('piso', [[G0.x0, G0.y0 + 0.02], [xg - 0.14, G0.y0 + 0.02], [xg - 0.14, G0.y1], [G0.x0, G0.y1]], null, hb + 0.004);
        caja('claro', 50.44, G0.y0 + 0.01, 50.62, 15.7, hb, hb + 2.95); caja('claro', 50.44, 20.6, 50.62, G0.y1, hb, hb + 2.95); caja('claro', 50.44, 15.7, 50.62, 20.6, hb + 2.17, hb + 2.95);
        wallPlane('claro', d2.x1, d2.y1, 50.6, d2.y1, hb, d2.h, 0.012); caja('claro', 50.6, d2.y1 - 0.2, d2.x1, d2.y1 + 0.01, hb + 2.4, hb + 2.92);
        caja('claro', d2.x1, 14.36, xg, 14.5, hb + 2.5, hb + 2.82); caja('claro', xg - 0.12, G0.y0, xg, G0.y1, hb + 2.5, hb + 2.72);
        [14.56, 15.73, 20.8].forEach(y => caja('claro', xg - 0.1, y - 0.045, xg - 0.01, y + 0.045, hb, hb + 2.5));
        wallPlane('cristal', 50.6, 15.7, 50.6, 20.6, hb + 0.02, 2.15, 0);
        [16.9, 18.15, 19.4].forEach(y => box('losa', 50.605, y, hb + 0.02, 0.012, 2.15, 0.012)); box('hierro', 50.65, 18.05, hb + 0.95, 0.03, 0.3, 0.03);
        /* bloque blanco del depósito, más alto que el alero, con su farol y la bajada de la canaleta */
        const dp = byName('depósito');
        cuerpo('claro', [[dp.x0, dp.y0], [dp.x1, dp.y0], [dp.x1, dp.y1], [dp.x0, dp.y1]], hb + dp.h, 0.2); sconce(dp.x1, 23.3, hb + 2.0, ESTE);
        caja('puerta', 53.3, dp.y0 - 0.03, 54.05, dp.y0 + 0.02, hb, hb + 2.05);
        add('claro', new THREE.CylinderGeometry(0.055, 0.055, hb + 2.52 - gmin, low ? 6 : 10), mat4(xg + 0.1, (hb + 2.52 + gmin) / 2, -(G0.y1 - 0.07)));
        /* parrilla de la galería: campana, boca oscura, mesadas de granito y el conducto sobre el techo */
        caja('claro', 51.22, 21.05, 52.4, dp.y0, hb, hb + 2.95); caja('hierro', 51.36, 21.03, 52.26, 21.06, hb + 0.86, hb + 1.42); caja('hierro', 51.36, 21.03, 52.26, 21.06, hb + 0.12, hb + 0.62);
        caja('hierro', 50.65, 21.4, 51.22, dp.y0, hb + 0.84, hb + 0.9); caja('hierro', 52.4, 21.4, 53, dp.y0, hb + 0.84, hb + 0.9);
        caja('alero', 51.66, 21.45, 51.98, 21.77, zt(51.8) - 0.1, hb + 4.75); caja('alero', 51.58, 21.37, 52.06, 21.85, hb + 4.75, hb + 4.81);
        /* lámparas colgantes, dos reposeras blancas y una mesa bajo la galería */
        if (!low) { add('hierro', new THREE.TorusGeometry(0.3, 0.014, 5, 22), mat4(51.5, hb + 2.12, -14.66)); add('hierro', new THREE.CylinderGeometry(0.07, 0.07, 0.12, 10), mat4(51.5, hb + 2.12, -14.6, 0, 1, 1, 1, Math.PI / 2)); for (let i = 0; i < 3; i++) box('hierro', 51.5, 14.65, hb + 2.02, 0.5, 0.2, 0.012, 0, { rz: i * Math.PI / 3 }); }
        [[52.5, 16.5], [52.5, 19.1]].forEach(p => { box('hierro', p[0], p[1], hb + 2.3, 0.015, 0.5, 0.015); add('hierro', new THREE.CylinderGeometry(0.05, 0.15, 0.16, 8, 1, true), mat4(p[0], hb + 2.24, -p[1])); add('cabezal', new THREE.SphereGeometry(0.05, 6, 5), mat4(p[0], hb + 2.18, -p[1])); sconces.push([p[0], p[1], hb + 2.18]); });
        [15.05, 15.85].forEach(y => { caja('tela', 51.9, y - 0.3, 53.2, y + 0.3, hb + 0.3, hb + 0.36); box('tela', 51.72, y, hb + 0.52, 0.72, 0.05, 0.6, 0, { rz: -0.95 }); [52.1, 53.05].forEach(x => caja('tela', x - 0.03, y - 0.28, x + 0.03, y + 0.28, hb, hb + 0.3)); });
        caja('puerta', 52.5, 18.9, 53.5, 20.5, hb + 0.7, hb + 0.76); [[52.6, 19], [53.4, 19], [52.6, 20.4], [53.4, 20.4]].forEach(p => caja('puerta', p[0] - 0.04, p[1] - 0.04, p[0] + 0.04, p[1] + 0.04, hb, hb + 0.7));
        /* --- cochera: pérgola pizarra de listones sobre dos postes y piso de adoquines --- */
        const co = byName('cochera'), zc = hb + co.h, pc = cesped(co.x1, co.y1) + 0.05;
        caja('adoquin', co.x0, co.y0, co.x1 + 0.4, co.y1, gmin, pc); caja('piedraClara', co.x0, co.y1 - 0.14, co.x1 + 0.4, co.y1, gmin, pc + 0.05);
        caja('alero', co.x0 - 0.06, 22.75, co.x0 + 0.06, co.y1, zc - 0.25, zc); caja('alero', co.x1 - 0.06, co.y0, co.x1 + 0.06, co.y1, zc - 0.25, zc); caja('alero', co.x0, co.y1 - 0.14, co.x1, co.y1 - 0.02, zc - 0.25, zc);
        for (let i = 1; i < 9; i++) { const x = co.x0 + (co.x1 - co.x0) * i / 9; caja('alero', x - 0.03, co.y0, x + 0.03, co.y1 - 0.1, zc - 0.16, zc - 0.02); }
        [co.x0, co.x1].forEach(x => caja('alero', x - 0.06, co.y1 - 0.14, x + 0.06, co.y1 - 0.02, gmin, zc - 0.25));
      }

      /* hoja con forma: pecíolo fino, lámina que se ensancha y termina en punta, arqueada hacia afuera y plegada por la nervadura.
         L largo, W ancho, a rumbo, t0 inclinación en la base, cv arqueo, pec parte del largo que es pecíolo */
      function hoja(cubo, px, py, yb, L, W, a, t0, cv, pec, n) {
        const pos = [], uv = [], ca = Math.cos(a), sa = Math.sin(a); let r = 0, z = 0, prev = null;
        for (let i = 0; i <= n; i++) {
          const s = i / n, t = t0 + cv * s * s, u = pec < 1 ? Math.max(0, (s - pec) / (1 - pec)) : 0;
          if (i) { r += L / n * Math.sin(t); z += L / n * Math.cos(t); }
          const w = s < pec ? W * 0.12 : W * Math.max(0.12 * (1 - u), Math.sin(Math.PI * Math.pow(u, 0.72))) / 2, al = w * 0.42;
          const c = [px + ca * r, yb + z, -(py + sa * r)], lado = k => [c[0] - sa * w * k - ca * Math.cos(t) * al, c[1] + Math.sin(t) * al, c[2] - ca * w * k + sa * Math.cos(t) * al];
          const f = { c, i: lado(1), d: lado(-1) };
          if (prev) [[prev.i, prev.c, f.c], [prev.i, f.c, f.i], [prev.c, prev.d, f.d], [prev.c, f.d, f.c]].forEach(tr => tr.forEach(p => { pos.push(p[0], p[1], p[2]); uv.push(0, s); }));
          prev = f;
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); add(cubo, g, null);
      }
      /* strelitzia de h metros: hojas en abanico, las de afuera más abiertas y caídas */
      function mata(px, py, yb, seed, h) {
        const r = makeRng(seed), n = low ? 16 : 40;
        for (let i = 0; i < n; i++) {
          const q = Math.sqrt((i + 0.5) / n), a = i * 2.39996 + r() * 0.35;
          hoja('planta', px + Math.cos(a) * 0.16 * q, py + Math.sin(a) * 0.16 * q, yb - 0.04, h * (0.78 + r() * 0.34), 0.13 + r() * 0.05, a, 0.06 + 0.5 * q, 0.15 + 0.55 * q * (0.6 + r() * 0.8), 0.42, low ? 5 : 8);
        }
      }

      /* pileta: explanada, borde de piedra con el contorno real, vaso de venecitas con el jacuzzi redondo, agua y cantos rodados */
      if (PL && PL.contorno) {
        const C = PL.contorno, J = PL.jacuzzi, prof = 1.4, agua = hd - 0.13;
        caja('travertino', EX.x0, EX.y0, EX.x1 + 0.02, EX.y1, gmin, hd);
        plano('travertino', PL.borde, [C], hd + 0.015); faja('travertino', PL.borde, gmin, hd + 0.015); faja('travertino', C.slice().reverse(), hd - 0.06, hd + 0.015);
        plano('poolTile', C, null, hd - prof); faja('poolTile', C.slice().reverse(), hd - prof, hd - 0.05);
        /* banco perimetral del jacuzzi y dos escalones de ingreso */
        const arc = (r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [J.x + r * Math.cos(a), J.y + r * Math.sin(a)]; });
        const b0 = -1.85, b1 = 2.35, fuera = arc(J.r - 0.01, b0, b1, 18), dentro = arc(J.r - 0.42, b0, b1, 18);
        plano('poolTile', fuera.concat(dentro.slice().reverse()), null, hd - 0.62); faja('poolTile', dentro.slice().reverse(), hd - prof, hd - 0.62, true);
        caja('poolTile', PL.x0, 17.83, PL.x0 + 1.15, 18.5, hd - prof, hd - 0.42); caja('poolTile', PL.x0, 18.5, PL.x0 + 1.15, 19.15, hd - prof, hd - 0.75);
        plano('agua', C, null, agua);
        /* cantos rodados alrededor del borde, del lado del jardín */
        const anillo = PL.cantos, zr = hd - 0.02;
        plano('canto', anillo, [PL.borde], (x, y) => Math.max(cesped(x, y) + 0.015, zr - 0.05));
        if (!low) {
          const RC = 0.07, g = keep(new THREE.IcosahedronGeometry(RC, 1)), rs = makeRng(909), sitios = [], O = PL.borde;
          { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) n.setXYZ(i, p.getX(i) / RC, p.getY(i) / RC, p.getZ(i) / RC); }   /* normales de esfera: canto rodado, no facetado */
          const mC = std({ color: 0xffffff, roughness: 0.85 }), tonos = [0x86604A, 0x7A5140, 0x97765C, 0x8F6C56, 0x684537, 0xA38D77].map(c => new THREE.Color(c));
          for (let i = 0; i < O.length; i++) {
            const p = O[i], q = O[(i + 1) % O.length], Q = anillo[i], R = anillo[(i + 1) % O.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
            if (i === O.length - 1) continue;                                    /* el lado de la explanada no lleva cantos */
            for (let s = 0; s < L; s += 0.112) for (let k = 0; k < 4; k++) { const t = s / L, m = (k + 0.25 + rs() * 0.5) / 4; sitios.push([(p[0] + (q[0] - p[0]) * t) * (1 - m) + (Q[0] + (R[0] - Q[0]) * t) * m, (p[1] + (q[1] - p[1]) * t) * (1 - m) + (Q[1] + (R[1] - Q[1]) * t) * m]); }
          }
          const im = new THREE.InstancedMesh(g, mC, sitios.length); im.name = 'arch-cantos'; im.receiveShadow = true; im.castShadow = false;
          sitios.forEach((p, i) => { const e = 0.75 + rs() * 0.7; im.setMatrixAt(i, mat4(p[0] + (rs() - 0.5) * 0.05, Math.max(cesped(p[0], p[1]) + 0.03, zr - 0.02), -p[1], rs() * 6.28, e, e * 0.6, e * (0.7 + rs() * 0.3))); im.setColorAt(i, tonos[Math.floor(rs() * tonos.length)]); });
          group.add(im);
        }
        /* plantas de la pileta: dos strelitzias y las franjas de pasto negro junto al escalón */
        mata(56.35, 21.95, cesped(56.35, 21.95), 71, 1.75); mata(55.5, 13.2, cesped(55.5, 13.2), 72, 1.25);
        [[14.7, 16.45], [20.25, 21.85]].forEach(s => { const r = makeRng(80 + s[0]); for (let y = s[0]; y < s[1]; y += low ? 0.2 : 0.11) for (let k = 0; k < (low ? 7 : 16); k++) hoja('pastoNegro', EX.x0 + 0.17 + (r() - 0.5) * 0.16, y + (r() - 0.5) * 0.12, hd - 0.02, 0.2 + r() * 0.16, 0.014, r() * 6.28, 0.1 + r() * 0.35, 0.8 + r() * 1.1, 0.05, 3); });
      }

      /* entrada de autos: cinta de adoquines que sigue el terreno desde la calle hasta la cochera, con cordón a los lados */
      if (H.driveway) {
        const d = H.driveway, ax = d.from[0], ay = d.from[1], bx = d.to[0], by = d.to[1];
        const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy, ny = ux, hw = (d.width || 3) / 2, n = 16;
        const pos = [], uvs = [], idx = [];
        for (let i = 0; i <= n; i++) {
          const s = L * i / n, px = ax + ux * s, py = ay + uy * s;
          const lift = 0.12 + 0.17 * Math.min(1, s / 3.5); /* sube desde la vereda hasta el nivel del podio */
          for (const k of [-1, 1]) { const x = px + nx * hw * k, y = py + ny * hw * k; pos.push(x, elevation(x, y) + lift, -y); uvs.push(s, k * hw); }
          if (i < n) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
        add('adoquin', g, null);
        for (const k of [-1, 1]) {
          const m = Math.max(1, Math.round(L / 3));
          for (let i = 0; i < m; i++) { const s0 = L * i / m, s1 = L * (i + 1) / m, sm = (s0 + s1) / 2, x = ax + ux * sm + nx * (hw + 0.08) * k, y = ay + uy * sm + ny * (hw + 0.08) * k; box('piedraClara', x, y, elevation(x, y) - 0.1, s1 - s0 + 0.02, 0.26 + 0.17 * Math.min(1, sm / 3.5), 0.16, Math.atan2(uy, ux)); }
        }
      }

      /* ================================================================== (2) PORTÓN, CASILLA, REJILLA Y CARTEL */
      const F = D.front, G = F.gate, yw = F.y_wall, gx0 = G.x0, gx1 = G.x1;
      const lanterns = []; /* posiciones de faroles de pilar (luz nocturna) */
      /* farol de cuatro caras: base, cuerpo de vidrio, varillas de esquina, capucha piramidal y remate */
      function lanternHead(px, py, yb, s) {
        s = s || 1;
        box('hierro', px, py, yb, 0.3 * s, 0.03, 0.3 * s);
        box('cabezal', px, py, yb + 0.03, 0.24 * s, 0.32 * s, 0.24 * s);
        if (!low) for (const q of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box('hierro', px + q[0] * 0.12 * s, py + q[1] * 0.12 * s, yb + 0.03, 0.022, 0.32 * s, 0.022);
        add('hierro', new THREE.ConeGeometry(0.22 * s, 0.17 * s, 4), mat4(px, yb + 0.035 + 0.32 * s + 0.085 * s, -py, Math.PI / 4));
        add('hierro', new THREE.SphereGeometry(0.035, 6, 5), mat4(px, yb + 0.035 + 0.32 * s + 0.17 * s + 0.02, -py));
        return yb + 0.03 + 0.16 * s;
      }
      function pillar(px, py) {
        const e = elevation(px, py);
        box('piedra', px, py, e - 0.3, 0.62, 2.7, 0.62, 0, { off: [rnd() * 2, rnd() * 2] });
        box('piedraClara', px, py, e + 2.4, 0.78, 0.08, 0.78);
        box('piedraClara', px, py, e + 2.48, 0.66, 0.06, 0.66);
        lanterns.push([px, py, lanternHead(px, py, e + 2.54, 1.15)]);
      }
      pillar(gx0 - 0.31, yw); pillar(gx1 + 0.31, yw);
      /* hojas de reja abiertas hacia adentro (dos por carril): travesaños, zócalo, barrotes con punta de lanza */
      function leaf(hx, hy, w, dir, theta) {
        const e = elevation(hx, hy), ex = dir * Math.cos(theta), ey = Math.sin(theta), ang = Math.atan2(ey, ex);
        const at = s => [hx + ex * s, hy + ey * s];
        const mid = at(w / 2);
        box('hierro', mid[0], mid[1], e + 0.1, w, 0.16, 0.04, ang);     /* zócalo */
        box('hierro', mid[0], mid[1], e + 1.0, w, 0.05, 0.045, ang);    /* travesaño medio */
        box('hierro', mid[0], mid[1], e + 1.95, w, 0.06, 0.045, ang);   /* travesaño alto */
        const n = Math.max(2, Math.round(w / 0.13));
        for (let i = 0; i <= n; i++) {
          const p = at(w * i / n); box('hierro', p[0], p[1], e + 0.25, 0.025, 1.95, 0.025);
          if (!low && i % 2 === 0) add('hierro', new THREE.ConeGeometry(0.03, 0.12, 4), mat4(p[0], e + 2.26, -p[1], Math.PI / 4));
        }
        const tip = at(w); box('hierro', tip[0], tip[1], e + 0.05, 0.06, 2.25, 0.06); box('hierro', hx, hy, e + 0.05, 0.06, 2.25, 0.06);
        add('hierro', new THREE.SphereGeometry(0.05, 6, 5), mat4(tip[0], e + 2.34, -tip[1]));
      }
      const L = G.lanes || { entrada: [gx0, (gx0 + gx1) / 2], salida: [(gx0 + gx1) / 2, gx1] };
      const open = 1.36;
      [L.entrada, L.salida].forEach(lane => {
        const w = (lane[1] - lane[0]) / 2 - 0.08;
        leaf(lane[0], yw, w, 1, open); leaf(lane[1], yw, w, -1, open);
      });
      [L.entrada[1], L.salida[0]].forEach(px => { const e = elevation(px, yw); box('hierro', px, yw, e - 0.2, 0.14, 2.45, 0.14); box('hierro', px, yw, e + 2.25, 0.2, 0.04, 0.2); add('hierro', new THREE.SphereGeometry(0.06, 6, 5), mat4(px, e + 2.34, -yw)); });
      /* casilla redonda del portero: zócalo, revoque, ventana corrida con marco, techo cónico y remate */
      if (G.booth) {
        const b = G.booth, bcx = (b.x0 + b.x1) / 2, bcy = (b.y0 + b.y1) / 2, r = Math.max(0.5, (b.x1 - b.x0) / 2), e = elevation(bcx, bcy), seg = low ? 14 : 24;
        add('revoque', cylUV(new THREE.CylinderGeometry(r, r, 2.6, seg, 1), 2 * Math.PI * r, 2.6), mat4(bcx, e - 0.3 + 1.3, -bcy));
        add('plinto', cylUV(new THREE.CylinderGeometry(r + 0.03, r + 0.03, 0.35, seg, 1), 2 * Math.PI * r, 0.35), mat4(bcx, e - 0.3 + 0.175 + 0.2, -bcy));
        add('piedraClara', new THREE.CylinderGeometry(r + 0.14, r + 0.18, 0.1, seg, 1), mat4(bcx, e + 0.05, -bcy));
        add('carpinteria', new THREE.CylinderGeometry(r + 0.01, r + 0.01, 0.85, seg, 1, true), mat4(bcx, e + 1.72, -bcy));   /* fondo oscuro tras el vidrio */
        add('ventana', new THREE.CylinderGeometry(r + 0.02, r + 0.02, 0.85, seg, 1, true), mat4(bcx, e + 1.72, -bcy));
        add('carpinteria', new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.05, seg, 1), mat4(bcx, e + 1.27, -bcy));
        add('carpinteria', new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.05, seg, 1), mat4(bcx, e + 2.17, -bcy));
        add('losa', new THREE.ConeGeometry(r + 0.46, 0.95, seg, 1), mat4(bcx, e + 2.3 + 0.475, -bcy));
        add('carpinteria', new THREE.CylinderGeometry(r + 0.47, r + 0.5, 0.07, seg, 1), mat4(bcx, e + 2.3, -bcy));
        add('hierro', new THREE.SphereGeometry(0.07, 8, 6), mat4(bcx, e + 3.28, -bcy));
      }
      /* rejilla metálica en el piso entre pilares */
      {
        const g = new THREE.PlaneGeometry(gx1 - gx0, 0.8); const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * (gx1 - gx0) / 0.5, a.getY(i) * 1.6);
        add('rejilla', g, mat4((gx0 + gx1) / 2, elevation((gx0 + gx1) / 2, yw) + 0.135, -yw, 0, 1, 1, 1, -Math.PI / 2));
      }
      /* cartel de piedra a la derecha del portón, mirando a la ruta: placa bordó con letras doradas y repisa de hierro */
      {
        const sx = gx1 + 0.62 + 0.35 + 1.75, e = elevation(sx, yw);
        box('piedra', sx, yw, e - 0.3, 3.5, 2.25, 0.55, 0, { off: [1.3, 0.4] });
        box('piedraClara', sx, yw, e + 1.95, 3.66, 0.08, 0.7);
        box('piedraClara', sx, yw, e + 2.03, 3.56, 0.05, 0.6);
        box('plinto', sx, yw, e - 0.3, 3.6, 0.5, 0.65);
        const sg = new THREE.PlaneGeometry(2.72, 1.02);
        add('cartel', sg, mat4(sx, e + 1.14, -(yw - 0.292), 0));
        box('hierro', sx, yw - 0.29, e + 0.58, 2.82, 0.04, 0.08);
        box('hierro', sx, yw - 0.29, e + 1.68, 2.82, 0.03, 0.05);
      }

      /* ================================================================== (3) CERCO PERIMETRAL */
      const S = D.site.polygon, nS = S.length;
      const xAtY = (a, b, y) => a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]);
      const fenceLines = [];
      for (let i = 0; i < nS; i++) {
        const a = S[i], b = S[(i + 1) % nS];
        if (Math.abs(a[1]) < 1e-6 && Math.abs(b[1]) < 1e-6) {
          /* frente: el muro corre por la línea y_wall, interrumpido en el portón */
          const prev = S[(i - 1 + nS) % nS], next = S[(i + 2) % nS];
          const xe = xAtY(a, prev, yw), xw = xAtY(b, next, yw);
          const lo = Math.min(xe, xw), hi = Math.max(xe, xw);
          fenceLines.push([[hi, yw], [gx1 + 0.62, yw]]);
          fenceLines.push([[gx0 - 0.62, yw], [lo, yw]]);
          continue;
        }
        let pa = a.slice(), pb = b.slice();
        if (pa[1] < yw) pa = [xAtY(a, b, yw), yw];
        if (pb[1] < yw) pb = [xAtY(a, b, yw), yw];
        fenceLines.push([pa, pb]);
      }
      fenceLines.forEach(line => {
        const a = line[0], b = line[1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.5) return;
        const n = Math.max(1, Math.ceil(len / 3.2)), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        for (let i = 0; i < n; i++) {
          const t0 = i / n, t1 = (i + 1) / n;
          const x0 = a[0] + (b[0] - a[0]) * t0, y0 = a[1] + (b[1] - a[1]) * t0, x1 = a[0] + (b[0] - a[0]) * t1, y1 = a[1] + (b[1] - a[1]) * t1;
          const e0 = elevation(x0, y0), e1 = elevation(x1, y1), eMin = Math.min(e0, e1), eMax = Math.max(e0, e1), sl = len / n;
          const yBase = eMin - 0.35, top = eMax + 0.6;
          box('piedra', (x0 + x1) / 2, (y0 + y1) / 2, yBase, sl + 0.02, top - yBase, 0.36, ang, { off: [i * 1.7 + rnd(), rnd() * 1.5] });
          box('piedraClara', (x0 + x1) / 2, (y0 + y1) / 2, top, sl + 0.02, 0.05, 0.42, ang);
          wallPlane('varas', x0, y0, x1, y1, top + 0.05, 1.45, 0, [i * sl, 0]);
          box('madera', (x0 + x1) / 2, (y0 + y1) / 2, top + 1.48, sl + 0.02, 0.06, 0.1, ang, { grain: true, off: [i * 1.3, 0] });
          box('madera', x0, y0, top + 0.03, 0.1, 1.55, 0.1, ang, { grain: true });
        }
        box('madera', b[0], b[1], Math.max(elevation(b[0], b[1]), elevation(a[0], a[1])) + 0.63, 0.1, 1.55, 0.1, ang, { grain: true });
      });

      /* ================================================================== (4) FAROLES */
      const lamps = [];
      {
        const C = D.road.centerline, step = 14; let acc = 0, nextAt = 6, side = 1;
        for (let i = 1; i < C.length; i++) {
          const a = C[i - 1], b = C[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (b[1] < yw + 1.5) continue;
          let s = 0;
          while (acc + (seg - s) >= nextAt) {
            const ds = nextAt - acc, t = (s + ds) / seg, px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t;
            const ux = (b[0] - a[0]) / seg, uy = (b[1] - a[1]) / seg;
            const half = (i >= (D.road.i_arc_start || 33) ? D.road.ancho_calle_oeste : D.road.ancho_calle_ns) / 2 + 0.8;
            lamps.push([px - uy * half * side, py + ux * half * side]);
            side = -side; acc = 0; s += ds; nextAt = step;
          }
          acc += seg - s;
        }
      }
      const lampHeads = [];
      lamps.forEach(p => {
        const e = elevation(p[0], p[1]), seg = low ? 6 : 10;
        add('hierro', new THREE.CylinderGeometry(0.12, 0.16, 0.4, seg, 1), mat4(p[0], e - 0.1 + 0.2, -p[1]));
        add('hierro', new THREE.CylinderGeometry(0.045, 0.07, 3.6, seg, 1, true), mat4(p[0], e + 0.3 + 1.8, -p[1]));
        add('hierro', new THREE.CylinderGeometry(0.09, 0.05, 0.12, seg, 1), mat4(p[0], e + 3.9 + 0.06, -p[1]));
        lampHeads.push([p[0], p[1], lanternHead(p[0], p[1], e + 3.96, 1.0)]);
      });

      /* ================================================================== (5) MOBILIARIO: bancos y tótems */
      function bench(x, y, fx, fy) {
        const e = elevation(x, y), ry = Math.atan2(fx, -fy), lx = Math.cos(ry), ly = Math.sin(ry);
        for (const k of [-0.16, 0, 0.16]) box('madera', x + fx * k, y + fy * k, e + 0.42, 1.6, 0.04, 0.13, ry, { grain: true, off: [k * 3, 0] });
        for (const k of [0.28, 0.5]) { const p = rot(x, y, ry, 0, 0.22); box('madera', p[0] + 0, p[1], e + k + 0.2, 1.6, 0.13, 0.04, ry, { grain: true, off: [k * 2, 0] }); }
        for (const k of [-1, 1]) {
          box('hierro', x + lx * 0.66 * k, y + ly * 0.66 * k, e - 0.05, 0.04, 0.47, 0.44, ry);
          const bp = rot(x, y, ry, 0.66 * k, 0.22); box('hierro', bp[0], bp[1], e + 0.42, 0.04, 0.5, 0.04, ry);
        }
      }
      {
        const C = D.road.centerline, ia = D.road.i_arc_start || 33, ib = D.road.i_arc_end || 47, k = Math.round((ia + ib) / 2);
        const a = C[k - 1], b = C[k + 1], ux = b[0] - a[0], uy = b[1] - a[1], l = Math.hypot(ux, uy) || 1, off = D.road.ancho_calle_oeste / 2 + 0.75;
        const nx = -uy / l, ny = ux / l; /* lado exterior de la curva (izquierda del recorrido) */
        bench(C[k][0] + nx * off, C[k][1] + ny * off, -nx, -ny);
        const ee = D.road.east_end || C[C.length - 1];
        bench(ee[0] - 4, ee[1] + D.road.ancho_calle_oeste / 2 + 0.75, 0, -1);
      }
      const lotMarkers = {};
      D.lots.forEach(l => {
        const sides = (l.sides || []).filter(s => s.calle); if (!sides.length) return;
        const s = sides.reduce((m, c) => (c.len > m.len ? c : m), sides[0]);
        const nx = s.n[0], ny = s.n[1], x = s.mid[0] - nx * 0.75, y = s.mid[1] - ny * 0.75, e = elevation(x, y);
        const ang = Math.atan2(nx, -ny); /* el frente (+z local) mira a la calle */
        const ry = Math.atan2(ny, nx) - Math.PI / 2 + Math.PI; /* dirección del recorrido a→b con normal n a la derecha */
        box('piedra', x, y, e - 0.15, 0.56, 0.86, 0.26, ry, { off: [l.id * 0.9, 0.3] });
        box('piedraClara', x, y, e + 0.71, 0.64, 0.05, 0.34, ry);
        box('hierro', x, y, e + 0.76, 0.34, 0.015, 0.14, ry);
        const g = new THREE.PlaneGeometry(0.42, 0.42); const a = g.attributes.uv; const tile = Math.min(7, Math.max(1, l.id));
        for (let i = 0; i < a.count; i++) a.setXY(i, tile / 8 + a.getX(i) / 8, a.getY(i));
        const plate = new THREE.Mesh(keep(g), M.numeros); plate.name = 'lote-' + l.id;
        plate.position.set(x + nx * 0.135, e + 0.14 + 0.21, -(y + ny * 0.135)); plate.rotation.y = ang;
        plate.userData = { lot: l.id, x, y };
        group.add(plate); lotMarkers[l.id] = plate;
      });

      /* ================================================================== meshes finales, noche, API */
      const meshes = {};
      Object.keys(buckets).forEach(k => {
        const mesh = new THREE.Mesh(keep(merge(buckets[k])), M[k]); mesh.name = 'arch-' + k;
        mesh.castShadow = shadows && !!castList[k]; mesh.receiveShadow = !!receiveList[k];
        if (k === 'agua') mesh.renderOrder = 3; if (k === 'ventana' || k === 'vidrioPuerta' || k === 'cristal') mesh.renderOrder = 4;
        group.add(mesh); meshes[k] = mesh;
      });
      /* luces nocturnas: hasta 4 PointLight entre las linternas del portón y dos faroles de la calle, más la de la galería y la de la pileta */
      const lights = [];
      {
        const cand = [];
        lanterns.forEach(p => cand.push(p));
        const n = lamps.length, pick = [Math.floor(n * 0.33), Math.floor(n * 0.75)];
        pick.forEach(i => { if (lamps[i]) cand.push([lamps[i][0], lamps[i][1], elevation(lamps[i][0], lamps[i][1]) + 4.0]); });
        cand.slice(0, 4).forEach(p => {
          const pl = new THREE.PointLight(0xFFD9A0, low ? 14 : 22, 18, 2); pl.position.set(p[0], p[2], -p[1]); pl.visible = false; group.add(pl); lights.push(pl);
        });
        if (H && H.explanada) {
          const pg = new THREE.SpotLight(0xFFC98C, low ? 13 : 17, 10, 1.28, 0.45, 1.7); pg.position.set(52.8, hb + 2.62, -18); pg.target.position.set(52.8, hb, -18); pg.visible = false; group.add(pg, pg.target); lights.push(pg);   /* hacia abajo: no traspasa el techo */
          if (!low && PL) { const pw = new THREE.PointLight(0x9FE3FF, 5, 7, 1.6); pw.position.set((PL.x0 + PL.x1) / 2, hd - 0.7, -(PL.y0 + PL.y1) / 2); pw.visible = false; group.add(pw); lights.push(pw); }
        }
      }
      /* halos de luz (una sola nube de puntos aditiva, visible de noche) sobre cada farol, linterna y aplique */
      let halos = null;
      {
        const pts = [], sizes = [];
        lampHeads.forEach(p => pts.push(p[0], p[2], -p[1]));
        lanterns.forEach(p => pts.push(p[0], p[2], -p[1]));
        sconces.forEach(p => pts.push(p[0], p[2], -p[1]));
        void sizes;
        if (pts.length) {
          const hg = keep(new THREE.BufferGeometry()); hg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
          const ht = canvasTex(64, 64, (x, w, h) => {
            const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
            gr.addColorStop(0, 'rgba(255,228,178,0.55)'); gr.addColorStop(0.22, 'rgba(255,212,145,0.25)'); gr.addColorStop(1, 'rgba(255,200,120,0)');   /* halo más suave: la pantalla del farol conserva su tono cálido */
            x.fillStyle = gr; x.fillRect(0, 0, w, h);
          }, false);
          const hm = keep(new THREE.PointsMaterial({ map: ht, size: 2.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, color: 0xFFD9A0 }));
          halos = new THREE.Points(hg, hm); halos.name = 'arch-halos'; halos.visible = false; halos.renderOrder = 6; group.add(halos);
        }
      }
      let night = false;
      function setNight(on) {
        night = !!on;
        if (halos) halos.visible = night;
        /* de noche la habitación encendida: la cortina emite con su propio mapa (pliegues visibles) y el vidrio apenas; sin sobreexposición */
        M.ventana.emissive.setHex(night ? 0xFFC98A : 0x000000); M.ventana.emissiveIntensity = night ? 0.16 : 1; M.ventana.envMapIntensity = night ? 0.25 : 1.1;
        M.vidrioPuerta.emissive.setHex(night ? 0xFFC98A : 0x000000); M.vidrioPuerta.emissiveIntensity = night ? 0.3 : 1; M.vidrioPuerta.envMapIntensity = night ? 0.2 : 1.0;
        M.interior.emissive.setHex(night ? 0xFFC27E : 0x000000); M.interior.emissiveIntensity = night ? 0.62 : 1; M.cristal.envMapIntensity = night ? 0.2 : 1.3;
        M.cortina.emissive.setHex(night ? 0xFFCF92 : 0x000000); M.cortina.emissiveIntensity = night ? 0.7 : 1;
        M.cabezal.emissive.setHex(night ? 0xFFE3B8 : 0x000000); M.cabezal.emissiveIntensity = night ? 1.9 : 1;   /* VIS-14: bajo el umbral de bloom (2,4); el resplandor lo aporta la nube de halos */
        M.cartel.emissiveIntensity = night ? 0.75 : 0;
        M.agua.envMapIntensity = night ? 0.25 : 1.0;
        M.hierro.envMapIntensity = night ? 0.12 : 0.5; M.carpinteria.envMapIntensity = night ? 0.12 : 0.4; M.alero.envMapIntensity = night ? 0.15 : 0.7;
        lights.forEach(l => { l.visible = night; });
      }
      ctx.scene.add(group);
      if (ctx.night) setNight(true);

      const api = {
        group, lotMarkers, lamps, meshes, materials: M,
        update: function (dt, t) {
          if (aguaNormal) { aguaNormal.offset.x = (aguaNormal.offset.x + dt * 0.012) % 1; aguaNormal.offset.y = (aguaNormal.offset.y + dt * 0.008) % 1; }
          else if (meshes.agua) M.agua.opacity = 0.75 + 0.03 * Math.sin(t * 1.3);
        },
        setMode: function () {},
        setNight,
        stats: function () { let tri = 0; Object.keys(meshes).forEach(k => { tri += meshes[k].geometry.attributes.position.count / 3; }); return { triangles: Math.round(tri), meshes: Object.keys(meshes).length + Object.keys(lotMarkers).length, lamps: lamps.length, lights: lights.length, night }; },
        dispose: function () {
          if (group.parent) group.parent.remove(group);
          disposables.forEach(o => { if (o && o.dispose) o.dispose(); });
          disposables.length = 0;
        },
      };
      return api;
    },
  };
})();
