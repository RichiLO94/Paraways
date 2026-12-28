/* Plano de los siete lotes para la página del desarrollo: SVG en línea, liviano (≈ 3 KB), sacado de la misma
   geometría que la maqueta 3D (le-petit-trianon/maqueta/data.js). El norte es el medido del plano georreferenciado.
     node tools/maqueta/plano.js es|pt|en|fr     → el plano grande, con cada lote enlazado a la maqueta
     node tools/maqueta/plano.js simbolo         → el <symbol> del plano chico (tarjetas «casa» y «lote»)
   Unidades del dibujo: 10 por metro. */
const path = require('path');
global.window = {};
require(path.join(__dirname, '../../le-petit-trianon/maqueta/data.js'));
const D = global.window.PW_DATA;
const LANG = process.argv[2] || 'es';
const T = {
  es: { ruta: 'Ruta San Bernardino – Pirayú', porton: 'Portón' },
  pt: { ruta: 'Rodovia San Bernardino – Pirayú', porton: 'Portão' },
  en: { ruta: 'San Bernardino – Pirayú road', porton: 'Gate' },
  fr: { ruta: 'Route San Bernardino – Pirayú', porton: 'Portail' }
}[LANG];

const X0 = -14, X1 = 77, Y1 = 98.5, Y0 = -11.5, K = 10;   // encuadre, en metros
const P = ([x, y]) => [Math.round((x - X0) * K), Math.round((Y1 - y) * K)];
/* Douglas–Peucker: 6 cm de tolerancia, invisible a esta escala */
const simplifica = (pts, tol = 0.06) => {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
  let max = 0, k = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const d = L < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L;
    if (d > max) { max = d; k = i; }
  }
  return max <= tol ? [a, b] : [...simplifica(pts.slice(0, k + 1), tol).slice(0, -1), ...simplifica(pts.slice(k), tol)];
};
const anillo = (poly, tol) => { // parte el anillo en dos para que el cierre no sesgue la simplificación
  const n = poly.length, m = n >> 1;
  return [...simplifica(poly.slice(0, m + 1), tol).slice(0, -1), ...simplifica([...poly.slice(m), poly[0]], tol).slice(0, -1)];
};
const trazo = (poly, tol) => {
  let [px, py] = [0, 0];
  return anillo(poly, tol).map((q, i) => {
    const [x, y] = P(q); const s = i ? `l${x - px} ${y - py}` : `M${x} ${y}`;
    [px, py] = [x, y]; return s;
  }).join('').replace(/ -/g, '-') + 'z';
};
const centro = (poly) => { let a = 0, cx = 0, cy = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], c = p[0] * q[1] - q[0] * p[1]; a += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c; }); return [cx / (3 * a), cy / (3 * a)]; };
const rect = (x0, y0, x1, y1) => { const [a, b] = P([x0, y1]); return `x="${a}" y="${b}" width="${Math.round((x1 - x0) * K)}" height="${Math.round((y1 - y0) * K)}"`; };
const W = (X1 - X0) * K, H = Math.round((Y1 - Y0) * K);

if (LANG === 'simbolo') {
  console.log(`<svg width="0" height="0" aria-hidden="true" style="position:absolute"><symbol id="plano-chico" viewBox="0 0 ${W} ${Math.round((Y1 + 2) * K)}"><path d="${trazo(D.lots[0].polygon, 0.3)}" fill="var(--l1)" stroke="var(--raya)" stroke-width="9"/><path d="${D.lots.slice(1).map((l) => trazo(l.polygon, 0.3)).join('')}" fill="var(--l2)" stroke="var(--raya)" stroke-width="9" stroke-linejoin="round"/><path d="${trazo(D.site.polygon, 0)}" fill="none" stroke="var(--borde)" stroke-width="1.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></symbol></svg>`);
  process.exit(0);
}

const lotes = D.lots.map((l) => {
  const [x, y] = P(l.id === 1 ? [62.4, 25.3] : centro(l.polygon));   // en el lote 1 el número va junto a la casa
  return `<a class="pl" href="/le-petit-trianon/maqueta/?lang=${LANG}&amp;lote=${l.id}&amp;view=lote" data-maqueta="lote=${l.id}&amp;view=lote" tabindex="-1"><path d="${trazo(l.polygon)}"/><text x="${x}" y="${y + 17}">${l.id}</text></a>`;
}).join('\n                ');
/* la casa del lote 1: silueta cerrada, partes abiertas (galería, cochera y pérgolas) más tenues, explanada y pileta con su contorno */
const h = D.house, EX = h.explanada;
const vol = `<path class="pl-losa" d="${trazo(h.pool.borde, 0.12)}"/><rect class="pl-losa" ${rect(EX.x0, EX.y0, EX.x1, EX.y1)}/>` +
  h.volumes.filter((v) => v.pergola || v.abierta).map((v) => `<rect class="pl-abierta" ${rect(v.x0, v.y0, v.x1, v.y1)}/>`).join('') + `<path d="${trazo(h.silueta, 0)}"/>`;
const g = D.front.gate, [gx, gy] = P([g.center_x, 6]);
const ang = 54.06 * Math.PI / 180, N0 = [-8.5, 84], N1 = [N0[0] + 9 * Math.cos(ang), N0[1] + 9 * Math.sin(ang)];
const [n0, n1] = [P(N0), P(N1)], yr = P([0, -5.4])[1], ye = P([0, -8.6])[1];
console.log(`<svg class="lpt2-plano" viewBox="0 0 ${W} ${H}" aria-hidden="true">
                <path class="pl-calle" d="${trazo(D.road.corridor, 0.08)}"/>
                ${lotes}
                <g class="pl-obra">${vol}<path class="pl-agua" d="${trazo(h.pool.contorno, 0.08)}"/></g>
                <path class="pl-predio" d="${trazo(D.site.polygon, 0)}"/>
                <path class="pl-norte" d="M${n0[0]} ${n0[1]}L${n1[0]} ${n1[1]}"/><text class="pl-n" x="${n1[0] + 14}" y="${n1[1] - 10}">N</text>
                <circle class="pl-porton" cx="${P([g.x0, 6])[0]}" cy="${gy}" r="6"/><circle class="pl-porton" cx="${P([g.x1, 6])[0]}" cy="${gy}" r="6"/>
                <text class="pl-nota" x="${gx}" y="${P([0, -3.4])[1]}">${T.porton}</text>
                <path class="pl-ruta" d="M10 ${yr}H${W - 10}"/><text class="pl-nota pl-der" x="${W - 10}" y="${ye + 6}">${T.ruta}</text>
                <path class="pl-escala" d="M10 ${ye}h100M10 ${ye - 7}v14M110 ${ye - 7}v14"/><text class="pl-nota pl-izq" x="124" y="${ye + 6}">10 m</text>
              </svg>`);
