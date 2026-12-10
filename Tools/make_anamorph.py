import math, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
# Window seen from the start spot: u = x/depth in [-0.45, 0.45], v = y/depth in [-0.85, 0.25] (eye at 0).
# 1 px = 0.001 in u and v, so shapes keep their proportions as seen from the spot.
W, H = 900, 1100
U0, V1 = -0.45, 0.25
def px(u, v): return ((u - U0) * 1000, (V1 - v) * 1000)
img = Image.new("L", (W, H), 0)
d = ImageDraw.Draw(img)
BLACK = "/System/Library/Fonts/Supplemental/Arial Black.ttf"
font = ImageFont.truetype(BLACK, 172)
word = "ZENNE"
bb = d.textbbox((0, 0), word, font=font)
tw, th = bb[2] - bb[0], bb[3] - bb[1]
x0, y0 = px(0, 0.06)
d.text((x0 - tw / 2 - bb[0], y0 - bb[1]), word, font=font, fill=255)
pts = []
for i in range(0, 161):
    u = -0.34 + 0.68 * i / 160
    v = -0.40 + 0.045 * math.sin(u * 16.0) + 0.015 * math.sin(u * 37.0 + 1.0)
    pts.append(px(u, v))
d.line(pts, fill=255, width=40, joint="curve")
font2 = ImageFont.truetype(BLACK, 100)
yr = "1871"
bb2 = d.textbbox((0, 0), yr, font=font2)
x2, y2 = px(0, -0.52)
d.text((x2 - (bb2[2] - bb2[0]) / 2 - bb2[0], y2 - bb2[1]), yr, font=font2, fill=255)
print("word u span", round(tw / 1000, 3), "v span", round(th / 1000, 3))
img.filter(ImageFilter.GaussianBlur(2)).resize((1024, 1024), Image.LANCZOS).convert("RGB").save(sys.argv[1])
