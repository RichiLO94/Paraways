#!/usr/bin/env python3
"""Carta de rumbos de Paraguay: la marca radial de Paraways llevada al mapa.

Los ocho rayos del isotipo son los ocho vientos de una rosa náutica; aquí la rosa se apoya en Asunción
(25°16′S · 57°38′O) y sus 32 rumbos cruzan el país. Proyección Mercator, la única en la que un rumbo
constante se dibuja como una recta: las líneas no son decorativas, son rumbos reales.

La segunda carta, «mundo», cierra la página en la banda de contacto: el mundo en proyección acimutal equidistante
con centro en Asunción. En esa proyección toda recta que sale del centro es el camino más corto y su largo es la
distancia real, así que el hilo de oro que une cada ciudad con Asunción es, literalmente, la ruta.

Datos: Natural Earth 1:10m y 1:50m (dominio público, https://www.naturalearthdata.com). No se versionan (≈ 22 MB):
    python3 tools/carta/carta.py --descargar            # los guarda en tools/carta/out/
    python3 tools/carta/carta.py                        # escribe assets/carta-{papel,noche,mundo}.svg
    python3 tools/carta/carta.py --contorno             # trazos del mapa pequeño de la sección «equipo»
Requiere: shapely.
"""
import argparse, json, math, os, urllib.request
import shapely
from shapely.geometry import shape, box, Point
from shapely.ops import unary_union

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))
OUT = os.path.join(AQUI, 'out')
BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
FUENTES = ('ne_10m_admin_0_countries.geojson', 'ne_10m_rivers_lake_centerlines.geojson', 'ne_50m_land.geojson')

K = 92.0                      # unidades del lienzo por grado de longitud
R = 700                       # radio del marco
M = 740                       # medio lienzo (viewBox −M −M 2M 2M)
ASU = (-57.6333, -25.2667)    # 25°16′S · 57°38′O: las coordenadas que ya firma la marca
SBO = (-57.2979, -25.3104)    # San Bernardino (ciudad)
KM = 12500                    # alcance de la carta del mundo, en km desde Asunción
CIUDADES = {'São Paulo': (-46.6333, -23.55), 'Buenos Aires': (-58.3816, -34.6037), 'Lisboa': (-9.1393, 38.7223),
            'Madrid': (-3.7038, 40.4168), 'París': (2.3522, 48.8566), 'Londres': (-0.1276, 51.5072),
            'Zúrich': (8.5417, 47.3769), 'Ginebra': (6.1432, 46.2044), 'Berlín': (13.405, 52.52), 'Nueva York': (-74.006, 40.7128),
            'Miami': (-80.1918, 25.7617), 'Ciudad de México': (-99.1332, 19.4326)}


def merc(lon, lat):
    return lon * K, -math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))) * K


CX, CY = merc(*ASU)


def P(lon, lat):
    x, y = merc(lon, lat)
    return x - CX, y - CY


def T(g):
    return shapely.transform(g, lambda a: [P(x, y) for x, y in a])


def d(coords, cerrar=False, nd=1):
    pts = [(round(x, nd), round(y, nd)) for x, y in coords]
    lim = [pts[0]]
    for p in pts[1:]:
        if p != lim[-1]:
            lim.append(p)
    s, (px, py) = f'M{lim[0][0]:g} {lim[0][1]:g}', lim[0]
    for x, y in lim[1:]:
        s += f'l{round(x - px, nd):g} {round(y - py, nd):g}'
        px, py = x, y
    return (s + ('z' if cerrar else '')).replace(' -', '-')


def gd(g, nd=1):
    if g.is_empty:
        return ''
    if g.geom_type == 'Polygon':
        return d(list(g.exterior.coords), True, nd)
    if g.geom_type == 'LineString':
        return d(list(g.coords), False, nd)
    return ''.join(gd(x, nd) for x in getattr(g, 'geoms', []))


def pol(r, a):
    t = math.radians(a)
    return r * math.sin(t), -r * math.cos(t)


def seg(a, b):
    return f'M{a[0]:.1f} {a[1]:.1f}L{b[0]:.1f} {b[1]:.1f}'


def cargar():
    c = json.load(open(os.path.join(OUT, FUENTES[0])))
    r = json.load(open(os.path.join(OUT, FUENTES[1])))
    pais = {f['properties']['ADM0_A3']: shape(f['geometry']) for f in c['features']
            if f['properties']['ADM0_A3'] in ('PRY', 'ARG', 'BRA', 'BOL', 'URY', 'CHL')}
    caja = box(-69.5, -34, -46.5, -14.5)
    rios = {}
    for f in r['features']:
        if f['geometry']:
            g = shape(f['geometry'])
            if g.intersects(caja):
                rios.setdefault(str(f['properties'].get('name')), []).append(g.intersection(caja))
    return pais, rios


def geometria():
    pais, rios = cargar()
    marco = Point(0, 0).buffer(R, 128)
    U = lambda *n: T(unary_union([g for k in n for g in rios.get(k, [])])).intersection(marco)
    borde = T(pais['PRY']).simplify(0.7)
    aguas = [borde.buffer(-x, join_style='round').simplify(0.9) for x in (5, 11.5, 19.5, 29, 40)]
    pares = (('ARG', 'BRA'), ('ARG', 'BOL'), ('BOL', 'BRA'), ('ARG', 'URY'), ('BRA', 'URY'), ('ARG', 'CHL'), ('BOL', 'CHL'))
    vec = [pais[a].buffer(4e-4).boundary.intersection(pais[b].buffer(4e-3)) for a, b in pares]
    vecinos = T(unary_union(vec)).intersection(marco).simplify(1.3)
    return dict(borde=borde, aguas=aguas, vecinos=vecinos,
                parana=U('Paraná').simplify(0.8), pilcomayo=U('Pilcomayo').simplify(0.9),
                otros=U('Verde', 'Jejui Guazu', 'Bermejo', 'Uruguay').simplify(1.2))


def rumbos():
    k = {8: '', 16: '', 32: ''}
    for i in range(32):
        a, c = i * 11.25, 8 if i % 4 == 0 else (16 if i % 2 == 0 else 32)
        k[c] += seg(pol({8: 30, 16: 40, 32: 62}[c], a), pol(R - 24, a))
    # red portulana: 16 rosas menores en un círculo oculto, unidas entre sí por sus propios rumbos
    nod = [pol(0.74 * R, i * 22.5) for i in range(16)]
    red = ''.join(seg(nod[i], nod[j]) for i in range(16) for j in range(i + 1, 16) if (j - i) in (5, 6, 7, 9, 10, 11))
    return k, red


def reticula():
    g = ''
    for lon in range(-68, -46, 2):
        x = P(lon, -25)[0]
        if abs(x) < R:
            h = math.sqrt(R * R - x * x); g += seg((x, -h), (x, h))
    for lat in range(-34, -14, 2):
        y = P(-57, lat)[1]
        if abs(y) < R:
            h = math.sqrt(R * R - y * y); g += seg((-h, y), (h, y))
    return g


def svg(tema, g):
    if tema == 'papel':
        T1, VIN, LIN, ORO = '#0B1738', '#6B1018', '#0B1738', '#B8935A'
        o = dict(ret=.09, red=.30, r32=.12, r16=.50, r8=.42, vec=.24, rio=.80, otr=.42, bor=.92, marco=.40)
        ag = (.34, .24, .17, .11, .07)
    else:
        T1, VIN, LIN, ORO = '#F2EDE0', '#CFAD74', '#F2EDE0', '#B8935A'
        o = dict(ret=.08, red=.26, r32=.11, r16=.42, r8=.44, vec=.22, rio=.78, otr=.40, bor=.88, marco=.34)
        ag = (.28, .20, .14, .09, .06)
    k, red = rumbos()
    # limbo graduado: un grado por raya, más larga cada 5 y cada 10, como el de una aguja náutica
    limbo = ''.join(seg(pol(R, i), pol(R - (17 if i % 10 == 0 else 11.5 if i % 5 == 0 else 6.5), i)) for i in range(360))
    aguas = ''.join(f'<path d="{gd(a, 0)}" stroke-opacity="{x}"/>' for a, x in zip(g['aguas'], ag))
    marca = ''.join(f'<path d="{seg(pol(8.5, a), pol(25, a))}"/>' for a in range(0, 360, 45))
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-M} {-M} {2*M} {2*M}" fill="none" stroke-linecap="round" stroke-linejoin="round">'
        f'<path d="{reticula()}" stroke="{T1}" stroke-width=".8" stroke-opacity="{o["ret"]}"/>'
        f'<path d="{red}" stroke="{ORO}" stroke-width=".7" stroke-opacity="{o["red"]}"/>'
        f'<path d="{k[32]}" stroke="{T1}" stroke-width=".9" stroke-opacity="{o["r32"]}"/>'
        f'<path d="{k[16]}" stroke="{ORO}" stroke-width=".9" stroke-opacity="{o["r16"]}"/>'
        f'<path d="{k[8]}" stroke="{VIN}" stroke-width=".95" stroke-opacity="{o["r8"]}"/>'
        f'<path d="{gd(g["vecinos"])}" stroke="{T1}" stroke-width=".9" stroke-opacity="{o["vec"]}" stroke-dasharray="8 6"/>'
        f'<path d="{gd(g["otros"])}" stroke="{ORO}" stroke-width=".9" stroke-opacity="{o["otr"]}"/>'
        f'<path d="{gd(g["parana"])}{gd(g["pilcomayo"])}" stroke="{ORO}" stroke-width="1.35" stroke-opacity="{o["rio"]}"/>'
        f'<g stroke="{LIN}" stroke-width=".95">{aguas}</g>'
        f'<path d="{gd(g["borde"])}" stroke="{LIN}" stroke-width="2.1" stroke-opacity="{o["bor"]}"/>'
        f'<g stroke="{T1}" stroke-width=".95" stroke-opacity="{o["marco"]}"><circle r="{R}"/><circle r="{R-24}" stroke-opacity="{o["marco"]*.6:.2f}"/><path d="{limbo}" stroke-linecap="butt"/></g>'
        f'<g stroke="{VIN}" stroke-width="3.1">{marca}</g><circle r="4.2" stroke="{ORO}" stroke-width="1.9"/>'
        f'</svg>\n')


# ── El mundo visto desde Asunción ───────────────────────────────────────────
def acimut(lon, lat):
    """Acimutal equidistante: distancia y rumbo reales desde Asunción (esfera de 6.371 km)."""
    f, f0, dl = math.radians(lat), math.radians(ASU[1]), math.radians(lon - ASU[0])
    cosc = max(-1.0, min(1.0, math.sin(f0) * math.sin(f) + math.cos(f0) * math.cos(f) * math.cos(dl)))
    c = math.acos(cosc)
    k = 1.0 if c < 1e-9 else c / math.sin(c) if c < math.pi - 1e-6 else 0.0
    e = 6371.0 * R / KM
    return (e * k * math.cos(f) * math.sin(dl),
            -e * k * (math.cos(f0) * math.sin(f) - math.sin(f0) * math.cos(f) * math.cos(dl)))


def tierra():
    marco = Point(0, 0).buffer(R - 24, 128)
    piezas = []
    for f in json.load(open(os.path.join(OUT, FUENTES[2])))['features']:
        g = shapely.segmentize(shape(f['geometry']), 1.0)
        for p in getattr(g, 'geoms', [g]):
            q = shapely.make_valid(shapely.transform(p, lambda a: [acimut(x, y) for x, y in a]))
            q = q.intersection(marco)
            for t in getattr(q, 'geoms', [q]):
                if t.geom_type == 'Polygon' and t.area > 70:
                    piezas.append(shapely.Polygon(t.exterior, [h for h in t.interiors if shapely.Polygon(h).area > 60]))
    return unary_union(piezas), marco


def solo_costa(g, marco):
    """La línea de costa sin el tramo que recorta el marco."""
    b = g.boundary.intersection(marco.buffer(-0.6))
    return shapely.line_merge(b) if b.geom_type == 'MultiLineString' else b


def svg_mundo():
    MARFIL, ORO, OROB = '#F2EDE0', '#B8935A', '#CFAD74'
    t, marco = tierra()
    costa = solo_costa(t, marco).simplify(1.15)
    aguas = [solo_costa(t.buffer(x, join_style='round').buffer(-x * .35).simplify(1.6), marco).simplify(1.6) for x in (5, 12)]
    k = {8: '', 32: ''}
    for i in range(32):
        k[8 if i % 4 == 0 else 32] += seg(pol(30 if i % 4 == 0 else 58, i * 11.25), pol(R - 24, i * 11.25))
    limbo = ''.join(seg(pol(R, i), pol(R - (17 if i % 10 == 0 else 11.5 if i % 5 == 0 else 6.5), i)) for i in range(360))
    anillos = ''.join(f'<circle r="{R * x / KM:.1f}" stroke-opacity="{o}"/>' for x, o in ((2500, .22), (5000, .5), (7500, .22), (10000, .5)))
    marca = ''.join(f'<path d="{seg(pol(8.5, a), pol(25, a))}"/>' for a in range(0, 360, 45))
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-M} {-M} {2*M} {2*M}" fill="none" stroke-linecap="round" stroke-linejoin="round">'
        f'<path d="{gd(t.simplify(1.2), 0)}" fill="{MARFIL}" fill-opacity=".045"/>'
        f'<path d="{k[32]}" stroke="{MARFIL}" stroke-width=".9" stroke-opacity=".17"/>'
        f'<path d="{k[8]}" stroke="{OROB}" stroke-width="1" stroke-opacity=".42"/>'
        f'<g stroke="{ORO}" stroke-width=".95">{anillos}</g>'
        f'<path d="{gd(aguas[1], 0)}" stroke="{MARFIL}" stroke-width=".9" stroke-opacity=".10"/>'
        f'<path d="{gd(aguas[0], 0)}" stroke="{MARFIL}" stroke-width=".9" stroke-opacity=".20"/>'
        f'<path d="{gd(costa, 0)}" stroke="{MARFIL}" stroke-width="1.25" stroke-opacity=".74"/>'
        f'<g stroke="{MARFIL}" stroke-width=".95" stroke-opacity=".34"><circle r="{R}"/><circle r="{R-24}" stroke-opacity=".2"/><path d="{limbo}" stroke-linecap="butt"/></g>'
        f'<g stroke="{OROB}" stroke-width="3.1">{marca}</g><circle r="4.2" stroke="{MARFIL}" stroke-width="1.9"/>'
        f'</svg>\n')


def contorno():
    """Contorno del país y sus ríos, para incrustar en la sección «equipo» de cada portada (.py-map)."""
    pais, rios = cargar()
    borde = T(pais['PRY']).simplify(1.7)
    dentro = borde.buffer(7)
    agua = T(unary_union([g for n in ('Paraná', 'Pilcomayo') for g in rios[n]])).intersection(dentro).simplify(1.7)
    if agua.geom_type == 'MultiLineString':
        agua = shapely.line_merge(agua)
    tramos = [t for t in getattr(agua, 'geoms', [agua]) if t.length > 24]
    x0, y0, x1, y1 = borde.bounds
    print(f'contorno: caja {x0:.0f} {y0:.0f} {x1:.0f} {y1:.0f}')
    return gd(borde, 0), ''.join(gd(t, 0) for t in tramos)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--contorno', action='store_true', help='imprime los trazos del mapa de la sección «equipo» y termina')
    ap.add_argument('--descargar', action='store_true')
    ap.add_argument('--salida', default=os.path.join(RAIZ, 'assets'))
    a = ap.parse_args()
    if a.descargar:
        os.makedirs(OUT, exist_ok=True)
        for f in FUENTES:
            urllib.request.urlretrieve(BASE + f, os.path.join(OUT, f))
    if a.contorno:
        borde, agua = contorno()
        print(f'<path class="py-agua" d="{agua}" />\n<path class="py-borde" d="{borde}" />')
        raise SystemExit
    g = geometria()
    for t in ('papel', 'noche'):
        s = svg(t, g)
        open(os.path.join(a.salida, f'carta-{t}.svg'), 'w').write(s)
        print(f'carta-{t}.svg', len(s), 'bytes')
    s = svg_mundo()
    open(os.path.join(a.salida, 'carta-mundo.svg'), 'w').write(s)
    print('carta-mundo.svg', len(s), 'bytes')
    for n, c in CIUDADES.items():
        x, y = acimut(*c)
        print(f'  {n}: {x:.1f} {y:.1f} · {math.hypot(x, y) * KM / R:.0f} km')
    for n, c in (('San Bernardino', SBO), ('Concepción', (-57.4344, -23.4064)), ('Encarnación', (-55.8667, -27.3306)),
                 ('Ciudad del Este', (-54.6167, -25.5097)), ('Filadelfia', (-60.03, -22.35))):
        print(n, [round(v, 1) for v in P(*c)])
    print('caja de Paraguay', [round(v) for v in g['borde'].bounds])
