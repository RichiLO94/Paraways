/* Prueba de la interfaz del visor en los tamaños de marco en que se abre dentro de la página (Playwright, sin WebGL: usa dev/ui-test.html).
   Uso: NODE_PATH=/opt/node22/lib/node_modules node marco-test.js [idiomas]        (por defecto: es,pt,en,fr)
   Con la ficha del lote 3 abierta, en cada tamaño e idioma: la barra de vistas queda en una sola fila; el plano chico, la barra, la
   leyenda, la ficha, los lotes y la cabecera no se pisan entre sí; y ningún botón de lote queda tapado. El portugués y el inglés tienen la
   barra más larga: un texto nuevo se prueba acá antes de darlo por bueno. */
const { chromium } = require('playwright');
const BASE = process.env.PW_URL || 'http://127.0.0.1:8765/le-petit-trianon/maqueta/';
const LANGS = (process.argv[2] || 'es,pt,en,fr').split(',');
/* anchos del marco: tableta vertical y teléfono apaisado (721–760), tableta apaisada (800–960), notebooks (961–1300) y escritorio */
const MARCOS = ['721x540', '743x540', '760x560', '800x576', '901x576', '960x600', '961x574', '1126x590', '1200x630', '1201x630', '1240x700', '1267x738', '1300x700', '1301x720', '1360x886', '1400x800', '1401x800', '1440x900', '1920x1080'];
const results = [], errs = [];
const check = (name, ok, got) => { results.push({ name, ok: !!ok, got }); console.log((ok ? 'ok   ' : 'FALLO ') + name + (ok ? '' : ' → ' + JSON.stringify(got))); };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  for (const l of LANGS) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    p.on('pageerror', (e) => errs.push(l + ': ' + e.message));
    await p.goto(`${BASE}dev/ui-test.html?sel=3&view=maqueta&lang=${l}&embed=1`, { waitUntil: 'load' });
    await p.waitForSelector('.pw-sheet.is-open'); await p.evaluate(() => document.fonts.ready);
    await p.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    for (const m of MARCOS) {
      const [w, h] = m.split('x').map(Number); await p.setViewportSize({ width: w, height: h });
      const r = await p.evaluate(() => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(() => {
        const vis = (e) => e && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        const caja = (s) => { const e = document.querySelector(s); return vis(e) ? e.getBoundingClientRect() : null; };
        const C = { plano: caja('.pw-map'), barra: caja('.pw-toolbar'), leyenda: caja('.pw-legend'), ficha: caja('.pw-sheet'), lotes: caja('.pw-chips'), cabecera: caja('.pw-head') };
        const K = Object.keys(C).filter((k) => C[k]), cruces = [];
        for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) {
          const a = C[K[i]], z = C[K[j]], x = Math.min(a.right, z.right) - Math.max(a.left, z.left), y = Math.min(a.bottom, z.bottom) - Math.max(a.top, z.top);
          if (x > 0.5 && y > 0.5) cruces.push(`${K[i]} × ${K[j]}: ${Math.round(x)}×${Math.round(y)}`);
        }
        const tb = [...document.querySelectorAll('.pw-toolbar .pw-tb')].filter(vis).map((e) => e.getBoundingClientRect());
        const tapados = [...document.querySelectorAll('.pw-chips .pw-chip')].filter(vis).filter((e) => { const q = e.getBoundingClientRect(), t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !(t && e.contains(t)); }).map((e) => e.textContent.trim());
        listo({ hay: K, botones: tb.length, filas: new Set(tb.map((q) => Math.round(q.top / 12))).size, cruces, tapados });
      }))));
      check(`${l} ${m}: barra en una fila, nada se pisa y los siete lotes a mano`, r.hay.includes('barra') && r.hay.includes('ficha') && r.hay.includes('lotes') && r.botones > 5 && r.filas === 1 && !r.cruces.length && !r.tapados.length, r);
    }
    await p.close();
  }
  await b.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(JSON.stringify({ pass: pass + '/' + results.length, errors: errs }));
  if (errs.length || pass !== results.length) process.exit(1);
})().catch((e) => { console.error(e.message); process.exit(1); });
