"""Versiones AVIF de las fotos de Le Petit Trianon (el JPG queda como respaldo para navegadores antiguos).
     python3 tools/maqueta/avif.py            → assets/trianon-*.avif (se saltea lo que ya está al día)
   Requiere Pillow ≥ 11.3 (trae el códec). Se parte siempre del JPG de mayor tamaño."""
import os, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image

A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets')
FOTOS = {f'trianon-foto-{n}': (1920, 1280, 800) for n in ('casa', 'porton', 'piscina')}
FOTOS |= {f'trianon-foto-{n}': (1200, 640) for n in ('entrada', 'sala', 'cocina', 'galeria', 'lotes')}  # verticales
FOTOS |= {'trianon-aerea': (1920, 1280, 800), 'trianon-film-poster': (1280, 800),
          'trianon-maqueta': (1600, 1000), 'trianon-maqueta-movil': (780,)}
CALIDAD = 60

def una(t):
    nombre, w = t
    src = os.path.join(A, nombre + '.jpg')
    im = Image.open(src).convert('RGB')
    out = os.path.join(A, nombre + ('' if w == im.width else f'-{w}') + '.avif')
    if os.path.exists(out) and os.path.getmtime(out) > os.path.getmtime(src) and '--todo' not in sys.argv:
        return None
    if w != im.width:
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    im.save(out, quality=CALIDAD, speed=3)
    return f'{os.path.basename(out)}  {im.width}×{im.height}  {os.path.getsize(out) // 1024} KB'

if __name__ == '__main__':
    with ProcessPoolExecutor() as ex:
        for r in ex.map(una, [(n, w) for n, ws in FOTOS.items() for w in ws]):
            if r: print(r)
