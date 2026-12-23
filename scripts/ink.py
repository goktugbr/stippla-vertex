# FOGRA39 profilinden (public/icc) iki küçük tablo üretir: CMYK → ekran ve ekran → CMYK.
# Çalıştırma: python3 scripts/ink.py  (Pillow gerekir). Çıktı: src/inklut.ts
import base64, itertools
from pathlib import Path
from PIL import Image, ImageCms as C
root = Path(__file__).resolve().parent.parent
ink, srgb = C.getOpenProfile(str(root / 'public/icc/FOGRA39L_coated.icc')), C.createProfile('sRGB')
F, R = C.Flags.BLACKPOINTCOMPENSATION | C.Flags.HIGHRESPRECALC, C.Intent.RELATIVE_COLORIMETRIC
def run(a, b, m, n, grid, ch):
    v = [round(i * 255 / (grid - 1)) for i in range(grid)]
    im = Image.new(m, (grid ** ch, 1)); im.putdata(list(itertools.product(v, repeat=ch)))
    return C.applyTransform(im, C.buildTransform(a, b, m, n, R, F)).tobytes()
A, B = run(ink, srgb, 'CMYK', 'RGB', 11, 4), run(srgb, ink, 'RGB', 'CMYK', 17, 3)
b = lambda x: base64.b64encode(x).decode()
(root / 'src/inklut.ts').write_text(f"// scripts/ink.py üretir; elle değiştirme.\nexport const FROM = '{b(A)}';\nexport const TO = '{b(B)}';\n")
print(len(A), len(B))
