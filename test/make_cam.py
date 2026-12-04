# Fotocamera finta per le prove di «Dal telefono»: un video Y4M (1280×720, 10 fotogrammi al secondo) con un foglio
# inventato sul tavolo, poi il tavolo vuoto, poi un altro foglio. Righe disegnate, nessun testo vero.
# Uso: python3 test/make_cam.py <file.y4m>
import random, sys
from PIL import Image, ImageDraw, ImageFilter
random.seed(3)
W, H = 1280, 720
def tavolo():
    im = Image.new('RGB', (W, H), (92, 70, 52)); d = ImageDraw.Draw(im)
    for _ in range(300):
        y = random.randint(0, H); d.line([(0, y), (W, y + random.randint(-20, 20))], fill=(80 + random.randint(0, 25), 60 + random.randint(0, 20), 45), width=1)
    return im
def foglio(shift, seme):
    im = tavolo(); d = ImageDraw.Draw(im)
    d.polygon([(470 + shift, 70), (820 + shift, 85), (835 + shift, 650), (455 + shift, 640)], fill=(240, 238, 232))
    r = random.Random(seme)
    for k in range(32):
        y = 110 + k * 16; x0 = 500 + shift; d.line([(x0, y), (x0 + r.randint(150, 290), y + 2)], fill=(50, 50, 55), width=4)
    return im.filter(ImageFilter.GaussianBlur(0.6))
a, vuoto, b = foglio(0, 1), tavolo(), foglio(10, 2)
with open(sys.argv[1], 'wb') as f:
    f.write(b'YUV4MPEG2 W%d H%d F10:1 Ip A1:1 C420jpeg\n' % (W, H))
    for im in [a] * 30 + [vuoto] * 12 + [b] * 30 + [vuoto] * 12:
        y, u, v = im.convert('YCbCr').split()
        f.write(b'FRAME\n' + y.tobytes() + u.resize((W // 2, H // 2)).tobytes() + v.resize((W // 2, H // 2)).tobytes())
