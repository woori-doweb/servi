"""Generate social preview images (1200x630), the 512px logo and the 제안서 스튜디오 icon (the service ships none).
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
    "dojang": ("dojang", "인주공방", "도장 이미지 만들기 · 웹 서비스 · 무료"),
    "studio": ("studio", "제안서 스튜디오", "RFP로 제안 발표 자료 만들기 · 웹"),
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


def studio_icon(size):
    """a slide (title band, three text lines, a bar chart) on a rounded tile; drawn at 4x, then downscaled"""
    s = size * 4
    u = s / 64
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=14 * u, fill=(30, 52, 128))
    d.rounded_rectangle([9 * u, 14 * u, 55 * u, 46 * u], radius=3 * u, fill=BG)
    d.rounded_rectangle([9 * u, 14 * u, 55 * u, 22 * u], radius=3 * u, fill=ACCENT)
    d.rectangle([9 * u, 19 * u, 55 * u, 22 * u], fill=BG)
    for i, w in enumerate((20, 16, 18)):
        y = (26 + i * 6) * u
        d.rounded_rectangle([14 * u, y, (14 + w) * u, y + 2.4 * u], radius=1.2 * u, fill=SOFT)
    for x, h in ((38, 8), (43, 13), (48, 17)):
        d.rectangle([x * u, (42 - h) * u, (x + 3.4) * u, 42 * u], fill=ACCENT)
    d.rounded_rectangle([29 * u, 49 * u, 35 * u, 53 * u], radius=1 * u, fill=BG)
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
    studio_icon(128).save(ROOT / "assets/icons/studio.png", optimize=True)  # before the cards: studio's uses it
    out = ROOT / "assets/og"
    out.mkdir(parents=True, exist_ok=True)
    for name, spec in CARDS.items():
        card(*spec).save(out / f"{name}.png", optimize=True)
    logo(512).save(ROOT / "assets/logo-512.png", optimize=True)
    print("wrote", ", ".join(f"assets/og/{n}.png" for n in CARDS), "assets/logo-512.png", "assets/icons/studio.png")


if __name__ == "__main__":
    main()
