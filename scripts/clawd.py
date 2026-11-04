"""Generate the animated Clawd GIFs the site uses, plus a still of each first frame.

Pixel art on a 32x32 grid, cropped to the area the poses use and scaled x8.
The same drawings as the claude-rpc Discord card.

    python scripts/clawd.py src/public
"""
import os, sys
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "src", "public")
os.makedirs(OUT, exist_ok=True)
G, SCALE = 32, 8
# Rows above the 32x32 grid: the alert pose hops high enough to push its bubble off the top.
PAD = 2
# Every pose fits in x 4..31, y -2..23 (padded rows included): cropping the empty
# space lets CSS place Clawd by his body.
CROP = (4, 0, 32, 24 + PAD)
# The typing pose isn't used on the site, so it isn't written.
SKIP = {"clawd-working-typing.gif"}

PAL = [
    (0, 0, 0),         # 0 transparent
    (221, 135, 108),   # 1 body
    (184, 104, 80),    # 2 body shade
    (18, 18, 18),      # 3 eye / outline
    (251, 192, 45),    # 4 hat
    (249, 168, 37),    # 5 hat shade
    (121, 85, 72),     # 6 handle
    (170, 170, 170),   # 7 metal
    (120, 120, 120),   # 8 metal shade
    (120, 144, 156),   # 9 button
    (84, 110, 122),    # 10 button shade
    (255, 82, 82),     # 11 red
    (255, 255, 255),   # 12 white
    (255, 235, 120),   # 13 spark
    (150, 170, 255),   # 14 z / dots
    (60, 64, 72),      # 15 keyboard
    (110, 116, 128),   # 16 keys
]
BODY, SHADE, EYE, HAT, HATD, HANDLE, METAL, METALD, BTN, BTND, RED, WHITE, SPARK, ZC, KB, KEY = range(1, 17)


class Frame:
    def __init__(self):
        self.px = [[0] * G for _ in range(G + PAD)]

    def p(self, x, y, c):
        y += PAD
        if 0 <= x < G and 0 <= y < G + PAD:
            self.px[y][x] = c

    def rect(self, x0, y0, x1, y1, c):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.p(x, y, c)

    def image(self):
        im = Image.new("P", (G, G + PAD), 0)
        flat = []
        for c in PAL:
            flat += c
        im.putpalette(flat + [0] * (768 - len(flat)))
        im.putdata([c for row in self.px for c in row])
        im = im.crop(CROP)
        return im.resize((im.width * SCALE, im.height * SCALE), Image.NEAREST)


def clawd(f, ox=0, oy=0, eyes="open", arms=(0, 0), squish=0, legs=True):
    """Body 14x8 at x 7..20, y 13..20 (before offsets). arms: per-side vertical offset."""
    top = 13 + oy + squish
    f.rect(7 + ox, top, 20 + ox, 20 + oy, BODY)
    f.rect(7 + ox, 20 + oy, 20 + ox, 20 + oy, SHADE)
    la, ra = arms
    f.rect(5 + ox, 16 + oy + la, 6 + ox, 17 + oy + la, BODY)
    f.rect(21 + ox, 16 + oy + ra, 22 + ox, 17 + oy + ra, BODY)
    ey = 15 + oy + squish
    if eyes == "open":
        f.rect(10 + ox, ey, 11 + ox, ey + 1, EYE)
        f.rect(16 + ox, ey, 17 + ox, ey + 1, EYE)
    elif eyes == "closed":
        f.rect(10 + ox, ey + 1, 11 + ox, ey + 1, EYE)
        f.rect(16 + ox, ey + 1, 17 + ox, ey + 1, EYE)
    elif eyes == "down":
        f.rect(11 + ox, ey + 1, 12 + ox, ey + 2, EYE)
        f.rect(17 + ox, ey + 1, 18 + ox, ey + 2, EYE)
    elif eyes == "wide":
        f.rect(10 + ox, ey - 1, 11 + ox, ey + 1, EYE)
        f.rect(16 + ox, ey - 1, 17 + ox, ey + 1, EYE)
    if legs:
        for lx in (8, 11, 16, 19):
            f.rect(lx + ox, 21 + oy, lx + ox, 23 + oy, BODY)


def hat(f, ox=0, oy=0):
    f.rect(6 + ox, 12 + oy, 21 + ox, 12 + oy, HATD)
    f.rect(8 + ox, 9 + oy, 19 + ox, 11 + oy, HAT)
    f.rect(10 + ox, 8 + oy, 17 + ox, 8 + oy, HAT)
    f.rect(13 + ox, 8 + oy, 14 + ox, 11 + oy, HATD)


def save(name, frames, durations):
    if name in SKIP:
        return
    ims = [fr.image() for fr in frames]
    ims[0].save(
        os.path.join(OUT, name), save_all=True, append_images=ims[1:],
        duration=durations, loop=0, transparency=0, disposal=2, optimize=False,
    )
    # Shown instead of the GIF to visitors who asked for reduced motion.
    ims[0].convert("RGBA").save(os.path.join(OUT, name.replace(".gif", ".png")), optimize=True)


# ---- working: hard hat, hammer swings onto a button --------------------------
def button(f, pressed=False):
    f.rect(25, 22, 30, 23, BTND)
    f.rect(25, 21, 30, 21, BTN)
    y = 21 if pressed else 20
    f.rect(27, y, 28, y, RED)


def hammer(f, pose):
    if pose == "up":
        for x, y in [(23, 15), (24, 14), (24, 13), (25, 12), (25, 11)]:
            f.p(x, y, HANDLE)
        f.rect(23, 8, 27, 10, METAL); f.rect(23, 10, 27, 10, METALD)
    elif pose == "mid":
        for x, y in [(23, 16), (24, 15), (25, 15), (26, 14)]:
            f.p(x, y, HANDLE)
        f.rect(26, 11, 28, 15, METAL); f.rect(28, 11, 28, 15, METALD)
    else:  # down
        for x, y in [(23, 17), (24, 17), (25, 17), (26, 17)]:
            f.p(x, y, HANDLE)
        f.rect(26, 16, 29, 19, METAL); f.rect(26, 19, 29, 19, METALD)


def spark(f):
    for x, y in [(24, 18), (23, 19), (31, 18), (31, 20), (30, 16), (24, 21)]:
        f.p(x, y, SPARK)


work = []
for pose, sq, arm, sp in [("up", 0, -2, 0), ("up", 0, -2, 0), ("mid", 0, -1, 0),
                          ("down", 1, 0, 1), ("down", 1, 0, 0), ("mid", 0, -1, 0)]:
    f = Frame()
    button(f, pressed=pose == "down")
    clawd(f, eyes="open", arms=(0, arm), squish=sq)
    hat(f, oy=sq)
    hammer(f, pose)
    if sp:
        spark(f)
    work.append(f)
save("clawd-working-building.gif", work, [180, 120, 70, 90, 160, 90])


# ---- thinking: typing on a keyboard, thought dots -----------------------------
def keyboard(f, lit):
    f.rect(5, 22, 22, 24, KB)
    for i, kx in enumerate(range(6, 22, 2)):
        f.p(kx, 23, SPARK if i == lit else KEY)


type_frames = []
for i in range(8):
    f = Frame()
    clawd(f, eyes="down", arms=(1 if i % 2 else 2, 2 if i % 2 else 1), legs=False, oy=-1 if i % 4 == 0 else 0)
    keyboard(f, [1, 5, 3, 6, 0, 4, 2, 7][i])
    for d in range((i // 2) % 4):
        f.rect(14 + d * 4, 6, 15 + d * 4, 7, ZC)
    type_frames.append(f)
save("clawd-working-typing.gif", type_frames, [130] * 8)


# ---- idle: sleeping, breathing, rising Zs -------------------------------------
ZBIG = [(0, 0), (1, 0), (2, 0), (3, 0), (2, 1), (1, 2), (0, 3), (1, 3), (2, 3), (3, 3)]
ZSMALL = [(0, 0), (1, 0), (2, 0), (1, 1), (0, 2), (1, 2), (2, 2)]


def zee(f, x, y, glyph):
    for dx, dy in glyph:
        f.p(x + dx, y + dy, ZC)


sleep = []
for i in range(8):
    f = Frame()
    breathe = 1 if i in (2, 3, 4, 5) else 0
    clawd(f, eyes="closed", squish=breathe)
    zee(f, 21 + i // 3, 10 - i, ZBIG)
    if i >= 4:
        zee(f, 26, 7 - (i - 4), ZSMALL)
    sleep.append(f)
save("clawd-sleeping.gif", sleep, [220] * 8)


# ---- notification: hops with a "!" bubble -------------------------------------
def bubble(f, ox, oy, on):
    f.rect(21 + ox, 2 + oy, 27 + ox, 9 + oy, WHITE)
    f.p(21 + ox, 2 + oy, 0); f.p(27 + ox, 2 + oy, 0); f.p(21 + ox, 9 + oy, 0); f.p(27 + ox, 9 + oy, 0)
    f.p(22 + ox, 10 + oy, WHITE); f.p(21 + ox, 11 + oy, WHITE)
    if on:
        f.rect(24 + ox, 3 + oy, 24 + ox, 6 + oy, RED)
        f.p(24 + ox, 8 + oy, RED)


note = []
for i, (dy, eyes, arms) in enumerate([(0, "wide", (0, 0)), (-2, "wide", (-2, -2)), (-3, "wide", (-3, -3)),
                                      (-2, "wide", (-2, -2)), (0, "open", (0, 0)), (0, "open", (0, 0))]):
    f = Frame()
    clawd(f, oy=dy, eyes=eyes, arms=arms)
    bubble(f, 0, dy if i < 4 else 0, on=i not in (5,))
    note.append(f)
save("clawd-notification.gif", note, [90, 80, 110, 80, 200, 200])
print("ok")
