# Builds one colour atlas and one normal atlas for a Rocketbox avatar.
# Layout in image space (origin top-left); the atlas is 1.5H wide and H high:
#   body    : x 0-2/3, full height (H x H)
#   head    : x 2/3-1, top half
#   opacity : x 2/3-1, bottom half (hair, lashes; keeps alpha)
# usage: atlas.py <texdir> <prefix> <out_color.webp> <out_normal.webp> <H>
import sys, os
from PIL import Image

texdir, prefix, out_c, out_n, H = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5])
W = H * 3 // 2


def load(name, mode, fallback):
    p = os.path.join(texdir, f'{prefix}_{name}.tga')
    if not os.path.exists(p):
        return Image.new(mode, (64, 64), fallback)
    return Image.open(p).convert(mode)


col = Image.new('RGBA', (W, H), (128, 128, 128, 255))
body = load('body_color', 'RGB', (128, 128, 128)).resize((H, H), Image.LANCZOS)
head = load('head_color', 'RGB', (200, 160, 140)).resize((H // 2, H // 2), Image.LANCZOS)
opac = load('opacity_color', 'RGBA', (0, 0, 0, 0)).resize((H // 2, H // 2), Image.LANCZOS)
col.paste(body.convert('RGBA'), (0, 0))
col.paste(head.convert('RGBA'), (H, 0))
# hair: bleed colour into transparent texels so filtering does not darken edges
r, g, b, a = opac.split()
solid = Image.new('RGB', opac.size, (0, 0, 0))
solid.paste(opac.convert('RGB'), mask=a.point(lambda v: 255 if v > 8 else 0))
from PIL import ImageFilter
mask = a.point(lambda v: 255 if v > 8 else 0)
blur = Image.composite(solid, solid.filter(ImageFilter.GaussianBlur(12)), mask)
opac2 = Image.merge('RGBA', (*blur.split(), a))
col.paste(opac2, (H, H // 2))
col.save(out_c, 'WEBP', quality=84, method=6)

nrm = Image.new('RGB', (W // 2, H // 2), (128, 128, 255))
q = H // 2
nb = load('body_normal', 'RGB', (128, 128, 255)).resize((q, q), Image.LANCZOS)
nh = load('head_normal', 'RGB', (128, 128, 255)).resize((q // 2, q // 2), Image.LANCZOS)
nrm.paste(nb, (0, 0))
nrm.paste(nh, (q, 0))
nrm.save(out_n, 'WEBP', quality=86, method=6)
print('atlas', out_c, os.path.getsize(out_c), out_n, os.path.getsize(out_n))
