"""Generate social preview images (1200x630), the 512px logo and the ohMyPPT icon (the service ships none).
Run after changing names or taglines.

  python -X utf8 scripts/make_images.py

Uses Windows fonts (Malgun Gothic, Georgia) only to rasterize; no font file is shipped.
"""
import pathlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = pathlib.Path("C:/Windows/Fonts")
BG, INK, SOFT, ACCENT = (250, 250, 247), (18, 22, 28), (59, 65, 74), (47, 91, 234)

CARDS = {
    "home": (None, "servi.im", "직접 만든 프로그램 · 유틸리티 · 서비스"),
    "ohmyzip": ("ohmyzip", "ohmyZip", "Windows 압축 관리자 · 무료"),
    "ohmypic": ("ohmypic", "ohMypic", "Windows 이미지 뷰어 · 무료"),
    "wstidy": ("wstidy", "wstidy", "Windows CPU·메모리 점검과 정리 · 무료"),
    "dojang": ("dojang", "ohMySign", "도장 이미지 만들기 · 웹 서비스 · 무료"),
    "studio": ("studio", "ohMyPPT", "RFP로 제안 발표 자료 만들기 · 웹"),
    "uiux": (None, "UI/UX 팁", "상태 · 휴리스틱 · 접근성 실무 사전"),
}


def font(name, size):
    return ImageFont.truetype(str(FONTS / name), size)


def logo(size):
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=size * 14 // 64, fill=ACCENT)
    f = font("georgiab.ttf", size * 40 // 64)
    d.text((size * 30 // 64, size * 33 // 64), "s", font=f, fill="white", anchor="mm")
    r = size * 4 // 64
    cx, cy = size * 48 // 64, size * 42 // 64
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=BG)
    return im


def cubic(p0, p1, p2, p3, n=24):
    return [tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * e
                  for a, b, c, e in zip(p0, p1, p2, p3)) for t in (i / n for i in range(1, n + 1))]


def quad(p0, p1, p2, n=16):
    return [tuple((1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c for a, b, c in zip(p0, p1, p2))
            for t in (i / n for i in range(n + 1))]


# The ohMy product-family character on a 64-unit grid, as in ohMySign's logo.svg (dojang.servi.im) and the
# ohmyZip/ohMypic app icons: soft pouch body, raised brows, round eyes with highlights, cheeks, open "oh!" mouth.
BODY = [(18, 7), (46, 7), *cubic((46, 7), (54, 7), (58, 11), (58.5, 19)), (60, 44),
        *cubic((60, 44), (60.5, 53), (55, 58.5), (46, 58.5)), (18, 58.5),
        *cubic((18, 58.5), (9, 58.5), (3.5, 53), (4, 44)), (5.5, 19), *cubic((5.5, 19), (6, 11), (10, 7), (18, 7))]
TONGUE = [(29.4, 53.4), *cubic((29.4, 53.4), (30.4, 52.2), (33.6, 52.2), (34.6, 53.4)),
          *cubic((34.6, 53.4), (34, 55), (32.8, 55.5), (32, 55.5)), *cubic((32, 55.5), (31.2, 55.5), (30, 55), (29.4, 53.4))]
PPT = {  # lavender, apart from ohMypic sky, ohmyZip orange and ohMySign coral
    "body": ((0, (241, 234, 255)), (0.55, (196, 171, 255)), (1, (154, 116, 242))),
    "stroke": (107, 71, 201), "brow": (67, 39, 127), "eye": (43, 27, 69),
    "cheek": (255, 79, 123, 128), "tongue": (255, 111, 142), "band": (255, 138, 91), "bar": (124, 77, 255),
}


def ohmyppt_icon(size):
    """the family character with a presentation screen (title band, bullets, bar chart) on its forehead;
    drawn at 8x on the 64 grid, then downscaled"""
    k = size * 8 / 64
    s = round(64 * k)

    def P(pts):
        return [(x * k, y * k) for x, y in pts]

    def box(x0, y0, x1, y1):
        return [x0 * k, y0 * k, x1 * k, y1 * k]

    def oval(cx, cy, rx, ry):
        return box(cx - rx, cy - ry, cx + rx, cy + ry)

    c = PPT
    grad = Image.new("RGBA", (s, s))
    g = ImageDraw.Draw(grad)
    stops = c["body"]
    for y in range(s):
        t = min(max((y / k - 7) / 51.5, 0), 1)  # objectBoundingBox of the body, top to bottom
        i = next(i for i in range(1, len(stops)) if t <= stops[i][0])
        (t0, a), (t1, b) = stops[i - 1], stops[i]
        f = (t - t0) / (t1 - t0)
        g.line([(0, y), (s, y)], fill=tuple(round(u + (v - u) * f) for u, v in zip(a, b)))
    mask = Image.new("L", (s, s))
    ImageDraw.Draw(mask).polygon(P(BODY), fill=255)
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    im.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(im)
    d.line(P(BODY), fill=c["stroke"], width=round(1.6 * k), joint="curve")

    screen = Image.new("RGBA", (s, s), (0, 0, 0, 0))  # tilted like ohMySign's stamp
    e = ImageDraw.Draw(screen)
    e.line(P([(32, 24.5), (32, 28)]), fill=c["stroke"], width=round(1.4 * k))
    e.line(P([(29, 28), (35, 28)]), fill=c["stroke"], width=round(1.4 * k))
    e.rounded_rectangle(box(17, 6.5, 47, 25.5), radius=2.2 * k, fill=(255, 255, 255), outline=c["stroke"], width=round(1.6 * k))
    e.rounded_rectangle(box(20, 9.4, 44, 12.2), radius=0.7 * k, fill=c["band"])
    for y in (15, 18.2, 21.4):
        e.ellipse(oval(21.4, y + 0.7, 0.9, 0.9), fill=c["bar"])
        e.rounded_rectangle(box(23.2, y, 32, y + 1.4), radius=0.7 * k, fill=(190, 172, 236))
    for x, h in ((35, 4.2), (38.4, 6.6), (41.8, 9)):
        e.rectangle(box(x, 23.2 - h, x + 2.4, 23.2), fill=c["bar"])
    im.alpha_composite(screen.rotate(6, resample=Image.BICUBIC, center=(32 * k, 16 * k)))

    face = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    f = ImageDraw.Draw(face)
    for brow in (quad((19.5, 33.5), (23.5, 30), (28, 32.2)), quad((36, 32.2), (40.5, 30), (44.5, 33.5))):
        f.line(P(brow), fill=c["brow"], width=round(1.6 * k), joint="curve")
        for x, y in (brow[0], brow[-1]):  # round caps
            f.ellipse(oval(x, y, 0.8, 0.8), fill=c["brow"])
    for cx in (24, 40):
        f.ellipse(oval(cx, 41, 5, 5.8), fill=c["eye"])
        f.ellipse(oval(cx - 1.8, 38.8, 2, 2.2), fill=(255, 255, 255))
        f.ellipse(oval(cx + 1.9, 43.5, 0.9, 0.9), fill=(255, 255, 255))
    f.ellipse(oval(32, 51.5, 3.4, 4), fill=c["eye"])
    f.polygon(P(TONGUE), fill=c["tongue"])
    im.alpha_composite(face)
    cheeks = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    for cx in (15, 49):
        ImageDraw.Draw(cheeks).ellipse(oval(cx, 49, 4, 2.6), fill=c["cheek"])
    im.alpha_composite(cheeks)
    return im.resize((size, size), Image.LANCZOS)


def wstidy_icon(size):
    """usage bars and a check mark on a teal tile, drawn at 8x on the 64 grid, then downscaled"""
    k = size * 8 / 64
    im = Image.new("RGBA", (round(64 * k),) * 2, (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([4 * k, 5 * k, 60 * k, 59 * k], radius=14 * k, fill=(20, 150, 136), outline=(10, 104, 95), width=round(2 * k))
    for x, h in ((14, 26), (23, 18), (32, 10)):
        d.rounded_rectangle([x * k, (47 - h) * k, (x + 6) * k, 47 * k], radius=1.6 * k, fill="white")
    d.ellipse([35 * k, 12 * k, 55 * k, 32 * k], fill=(255, 206, 84), outline=(10, 104, 95), width=round(1.6 * k))
    d.line([(x * k, y * k) for x, y in ((40, 22), (44, 26), (50.5, 18))], fill=(60, 45, 10), width=round(2.6 * k), joint="curve")
    return im.resize((size, size), Image.LANCZOS)


def card(icon, title, tagline):
    im = Image.new("RGB", (1200, 630), BG)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 1200, 10], fill=ACCENT)
    art = logo(220) if icon is None else Image.open(ROOT / f"assets/icons/{icon}.png").convert("RGBA").resize((220, 220), Image.LANCZOS)
    im.paste(art, (110, 205), art)
    title_font = "georgiab.ttf" if title.isascii() else "malgunbd.ttf"  # Georgia has no Hangul
    d.text((380, 250), title, font=font(title_font, 96), fill=INK, anchor="ls")
    d.text((384, 330), tagline, font=font("malgun.ttf", 40), fill=SOFT, anchor="ls")
    d.text((384, 410), "servi.im", font=font("malgunbd.ttf", 30), fill=ACCENT, anchor="ls")
    return im


def main():
    ohmyppt_icon(128).save(ROOT / "assets/icons/studio.png", optimize=True)  # before the cards: studio's uses it
    wstidy_icon(128).save(ROOT / "assets/icons/wstidy.png", optimize=True)
    out = ROOT / "assets/og"
    out.mkdir(parents=True, exist_ok=True)
    for name, spec in CARDS.items():
        card(*spec).save(out / f"{name}.png", optimize=True)
    logo(512).save(ROOT / "assets/logo-512.png", optimize=True)
    print("wrote", ", ".join(f"assets/og/{n}.png" for n in CARDS), "assets/logo-512.png", "assets/icons/studio.png")


if __name__ == "__main__":
    main()
