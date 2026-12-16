# Packs ambientCG photo materials (CC0) into small WebP textures for the game.
# usage: python3 -I tools/textures/build.py <dir-with-ambientCG-1K-zips> <out-dir>
import sys, os, io, zipfile, json
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)


def read(zid, kind):
    z = zipfile.ZipFile(os.path.join(src, zid + '.zip'))
    name = [n for n in z.namelist() if n.endswith('_' + kind + '.jpg')]
    return Image.open(io.BytesIO(z.read(name[0]))) if name else None


def save(im, name, q=80):
    p = os.path.join(out, name)
    im.save(p, 'WEBP', quality=q, method=6)
    return os.path.getsize(p)


info = {}
total = 0

# Office tower facades -> one atlas, 4 x 2 slots, RGB colour + A window mask.
FACADES = [  # id, floors per tile
    ('Facade021A', 12), ('Facade022A', 4), ('Facade024A', 6), ('Facade018A', 6),
    ('Facade019A', 6), ('Facade006', 8), ('Facade001', 5), ('Facade021A', 12),
]
S = 512
atlas = Image.new('RGBA', (S * 4, S * 2))
for i, (zid, floors) in enumerate(FACADES):
    c = read(zid, 'Color').convert('RGB').resize((S, S), Image.LANCZOS)
    m = read(zid, 'Metalness')
    m = m.convert('L').resize((S, S), Image.LANCZOS) if m else Image.new('L', (S, S), 0)
    c.putalpha(m)
    atlas.paste(c, ((i % 4) * S, (i // 4) * S))
    info.setdefault('facades', []).append({'id': zid, 'floors': floors})
total += save(atlas, 'facades.webp', 82)

# Ground and wall materials: colour (1024) + OpenGL normal (512).
MATS = {
    'asphalt': ('Asphalt025C', 1024), 'sidewalk': ('PavingStones105', 1024), 'plaza': ('PavingStones081', 1024),
    'plaster': ('Plaster001', 512), 'grass': ('Grass004', 1024), 'sand': ('Ground080', 1024), 'roof': ('RoofingTiles014A', 512),
}
for key, (zid, size) in MATS.items():
    c = read(zid, 'Color').convert('RGB').resize((size, size), Image.LANCZOS)
    avg = c.resize((1, 1), Image.BOX).getpixel((0, 0))
    total += save(c, key + '_c.webp', 80)
    n = read(zid, 'NormalGL')
    if n:
        total += save(n.convert('RGB').resize((size // 2, size // 2), Image.LANCZOS), key + '_n.webp', 85)
    info.setdefault('mats', {})[key] = {'id': zid, 'avg': [round(v / 255, 4) for v in avg]}

json.dump(info, open(os.path.join(out, 'textures.json'), 'w'), indent=1)
print('total KB', total // 1024)
print(json.dumps(info['mats']))
