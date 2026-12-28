/* Cuadros del vaivén de la maqueta (página del desarrollo), sin interfaz y con el bucle del visor detenido.
   Uso: node loop-frames.js <carpeta> [cuadros=145] [ancho=1280] [alto=720]
   La cámara sale de la pose inicial de la vista Maqueta en escritorio (theta 1,1: la casa y la piscina al frente), gira 40° con
   arranque y llegada suaves y vuelve: se renderiza solo la ida y la vuelta son los mismos cuadros en orden inverso (enlaces
   simbólicos), así que el corte del loop cae en una pose quieta. El primer cuadro ES el póster: con «1» como cantidad y
   1600×900 se obtiene trianon-maqueta.jpg con la misma cámara, y el paso de la imagen fija al video no salta.
   Variables: THETA (1.1), SWING (-0.7), PHI (1.02), MX / MY (margen libre del cuadro a lo ancho y a lo alto: 0.10 y 0.13).
   Ejecutar siempre envuelto en: flock /tmp/pw-render.lock node loop-frames.js … Luego: loop-encode.sh */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const [,, dir, nArg, wArg, hArg] = process.argv;
const N = +(nArg || 145), W = +(wArg || 1280), H = +(hArg || 720);
const TH0 = +(process.env.THETA || 1.1), SWING = +(process.env.SWING || -0.7), PHI = +(process.env.PHI || 1.02), MX = +(process.env.MX || 0.10), MY = +(process.env.MY || 0.13);
const theta = i => TH0 + SWING * (N > 1 ? (1 - Math.cos(Math.PI * i / (N - 1))) / 2 : 0);
const URL = process.env.PW_URL || 'http://127.0.0.1:8765/le-petit-trianon/maqueta/';
fs.mkdirSync(dir, { recursive: true });
const name = i => `f${String(i).padStart(4, '0')}.png`;
(async () => {
  const t0 = Date.now();
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.PW && PW.app && PW.app.state && PW.app.state.ready, null, { timeout: 120000 });
  await p.waitForTimeout(3800);
  /* en cada pose el objetivo es el centro del recuadro que ocupa la losa del diorama (huella, espesor y copas): la maqueta gira sin
     salirse del centro. La distancia es una sola, la mínima que la contiene en todo el arco con los márgenes pedidos: así el cuadro
     no «respira». Se mide con una copia de la cámara, sin renderizar */
  const base = await p.evaluate(([ths, th0, swing, phi, mx, my]) => {
    const u = document.querySelector('.pw-ui'); if (u) u.style.display = 'none'; const o = PW.app.offset; o.x = o.y = o.tx = o.ty = 0;
    PW.app.setView('maqueta'); PW.app.settle(); PW.app.pause();
    const env = PW.app.env(), cam = PW.app.cam, camera = PW.app.camera.clone(); camera.clearViewOffset();
    const pts = []; env.footprint.forEach(q => { pts.push(new THREE.Vector3(q[0], env.bottomY, -q[1])); pts.push(new THREE.Vector3(q[0], 9, -q[1])); });
    const pose = (t, d, th) => { camera.position.set(t.x + d * Math.sin(phi) * Math.sin(th), t.y + d * Math.cos(phi), t.z + d * Math.sin(phi) * Math.cos(th)); camera.lookAt(t); camera.updateMatrixWorld(true); camera.updateProjectionMatrix(); };
    const extent = () => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; pts.forEach(q => { const v = q.clone().project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }); return [x0, x1, y0, y1]; };
    const hit = (nx, ny) => { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(nx, ny), camera); const o = new THREE.Vector3(); return r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5), o) ? o : null; };
    const centre = (th, d) => { const t = new THREE.Vector3(env.center.x, 0.5, -env.center.y); let e; for (let i = 0; i < 12; i++) { pose(t, d, th); e = extent(); const c = hit((e[0] + e[1]) / 2, (e[2] + e[3]) / 2), o = hit(0, 0); if (c && o) t.add(c.sub(o)); } pose(t, d, th); return { t: [t.x, t.y, t.z], e: extent() }; };
    let dist = 168;
    for (let it = 0; it < 10; it++) { let k = 0; for (let i = 0; i <= 8; i++) { const e = centre(th0 + swing * i / 8, dist).e; k = Math.max(k, (e[1] - e[0]) / (2 * (1 - mx)), (e[3] - e[2]) / (2 * (1 - my))); } dist = THREE.MathUtils.clamp(dist * k, cam.minDist, cam.maxDist); }
    return { dist, box: centre(th0, dist).e.map(v => +v.toFixed(3)), poses: ths.map(th => centre(th, dist).t) };
  }, [Array.from({ length: N }, (_, i) => theta(i)), TH0, SWING, PHI, MX, MY]);
  console.log('distancia', base.dist.toFixed(1), 'recuadro del primer cuadro', JSON.stringify(base.box));
  for (let i = 0; i < N; i++) {
    await p.evaluate(([t, d, phi, th]) => { const c = PW.app.cam; c.tTarget.set(t[0], t[1], t[2]); c.tDist = d; c.tPhi = phi; c.tTheta = th; c.tween = null; PW.app.settle(); }, [base.poses[i], base.dist, PHI, theta(i)]);
    await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(dir, name(i)) });
    if (i % 24 === 0) console.log(`cuadro ${i}/${N} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  for (let i = N, j = N - 2; j > 0; i++, j--) { const f = path.join(dir, name(i)); try { fs.unlinkSync(f); } catch (e) { /* no estaba */ } fs.symlinkSync(name(j), f); }
  console.log(JSON.stringify({ cuadros: N, total: N > 2 ? 2 * N - 2 : N, size: [W, H], seconds: Math.round((Date.now() - t0) / 1000), errors: errs }));
  await b.close();
})();
