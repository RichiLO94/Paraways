"""Optimiza un PNG de tarjeta Open Graph: paleta (libimagequant si PIL lo trae; si no, mediana) con difuminado
Floyd-Steinberg y compresión máxima. Con libimagequant el error medio queda en ~1/255 por canal.
La reducción a paleta puede dejar puntos sueltos de un color ajeno: por eso cada resultado se compara con la entrada
y se descarta si algún píxel se aparta más de «tope» niveles en un canal. Se prueba de 256 colores hacia abajo y, si
ninguna paleta sale limpia, se guarda en 24 bits. Las tarjetas con foto necesitan un tope más alto (90): el follaje
siempre pierde algo de matiz y en 24 bits pesarían 830 KB, demasiado para la vista previa de WhatsApp.
Uso: python3.12 -I png-optimize.py <entrada.png> <salida.png> [ancho=1200] [alto=630] [--tope=32] [--truecolor]
Con --truecolor conserva los 24 bits (solo recomprime)."""
import os
import sys
from PIL import Image, ImageChops, features

src, dst = sys.argv[1], sys.argv[2]
w = int(sys.argv[3]) if len(sys.argv) > 3 and not sys.argv[3].startswith('--') else 1200
h = int(sys.argv[4]) if len(sys.argv) > 4 and not sys.argv[4].startswith('--') else 630
truecolor = '--truecolor' in sys.argv
tope = next((int(a[7:]) for a in sys.argv if a.startswith('--tope=')), 32)
im = Image.open(src).convert('RGB')
if im.size != (w, h):
    im = im.resize((w, h), Image.LANCZOS)
liq = features.check('libimagequant')
out, method = im, '24 bits'
for n in () if truecolor else (256, 240, 224, 208, 192, 176, 160):
    pal = im.quantize(colors=n, method=Image.Quantize.LIBIMAGEQUANT if liq else Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    if max(hi for _, hi in ImageChops.difference(im, pal.convert('RGB')).getextrema()) <= tope:
        out, method = pal, f'paleta {n}' + (' (libimagequant)' if liq else ' (mediana)')
        break
out.save(dst, 'PNG', optimize=True, compress_level=9)
print(f'{dst}: {w}x{h} {method} {os.path.getsize(dst) / 1024:.0f} KB')
