# Combine screenshots into one grid image: python3 tools/grid.py out.png a.png b.png ...
import sys
from PIL import Image
out, files = sys.argv[1], sys.argv[2:]
ims = [Image.open(f).resize((640, 360)) for f in files]
cols = 2; rows = (len(ims) + 1) // 2
W = Image.new('RGB', (640 * cols, 360 * rows))
for i, im in enumerate(ims): W.paste(im, ((i % cols) * 640, (i // cols) * 360))
W.save(out)
