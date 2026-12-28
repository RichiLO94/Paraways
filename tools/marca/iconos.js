/* Íconos del sitio a partir de la marca (assets/icono.svg): PNG para teléfonos y buscadores, y favicon.ico.
     NODE_PATH=/opt/node22/lib/node_modules node tools/marca/iconos.js
   Salidas: assets/icono-180.png (iPhone: sin esquinas, las redondea el sistema), assets/icono-192.png y
   assets/icono-512.png (site.webmanifest) y favicon.ico (16, 32 y 48 px, cada uno en PNG). */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const R = path.join(__dirname, '../..');
const svg = fs.readFileSync(path.join(R, 'assets/icono.svg'), 'utf8');
const recto = svg.replace(' rx="14"', '');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  const foto = async (codigo, px) => {
    const p = await b.newPage({ viewport: { width: px, height: px } });
    await p.setContent(`<style>*{margin:0}svg{display:block;width:${px}px;height:${px}px}</style>${codigo}`);
    const png = await p.screenshot({ omitBackground: true }); await p.close(); return png;
  };
  for (const [n, codigo, px] of [['icono-180', recto, 180], ['icono-192', recto, 192], ['icono-512', recto, 512]]) fs.writeFileSync(path.join(R, `assets/${n}.png`), await foto(codigo, px));
  /* a 16 px los rayos necesitan más cuerpo para no quedar grises */
  const chico = svg.replace('stroke-width="6"', 'stroke-width="8.4"').replace('fill="none" stroke="#B8935A" stroke-width="3.6"', 'fill="#B8935A"');
  const L = [16, 32, 48], P = await Promise.all(L.map((px) => foto(px === 16 ? chico : svg, px)));
  const cab = Buffer.alloc(6 + 16 * L.length); cab.writeUInt16LE(1, 2); cab.writeUInt16LE(L.length, 4);
  let pos = cab.length;
  L.forEach((px, i) => { const o = 6 + 16 * i; cab[o] = px; cab[o + 1] = px; cab.writeUInt16LE(1, o + 4); cab.writeUInt16LE(32, o + 6); cab.writeUInt32LE(P[i].length, o + 8); cab.writeUInt32LE(pos, o + 12); pos += P[i].length; });
  fs.writeFileSync(path.join(R, 'favicon.ico'), Buffer.concat([cab, ...P]));
  await b.close();
})();
