/* Tarjetas para compartir de la portada (1200×630), una por idioma, desde tools/marca/og.html.
     python3 -m http.server 8765        (desde la raíz del repo, en otra terminal)
     NODE_PATH=/opt/node22/lib/node_modules node tools/marca/og.js [carpeta=assets] [idiomas=es,pt,en,fr]
   Después, cada una pasa por tools/maqueta/png-optimize.py, que la reduce a paleta y controla que no queden puntos ajenos.
   Las de Le Petit Trianon salen de tools/maqueta/og-render.js. */
const path = require('path');
const { chromium } = require('playwright');
const [,, dir = path.join(__dirname, '../../assets'), ls = 'es,pt,en,fr'] = process.argv;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  await Promise.all(ls.split(',').map(async (l) => {
    const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
    await p.goto(`http://127.0.0.1:${process.env.PORT || 8765}/tools/marca/og.html?lang=${l}`, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    const f = await p.evaluate(() => [...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family + ' ' + x.style));
    await p.screenshot({ path: path.join(dir, `og-${l}.png`) }); console.log(l, [...new Set(f)].join(', ')); await p.close();
  }));
  await b.close();
})();
