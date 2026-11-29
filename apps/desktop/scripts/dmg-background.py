"""Gera o fundo da janela do instalador (.dmg): 660x400 pt, com versão @2x embutida num TIFF.

Uso: python3 scripts/dmg-background.py  (precisa de Pillow). Saída: assets/dmg-background.tiff
Layout casa com bundle.macOS.dmg em src-tauri/tauri.conf.json (app em 180,190; Applications em 480,190).
"""
import os
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

W, H = 660, 400
ACCENT = (31, 90, 61)
INK = (29, 42, 31)
MUTED = (96, 110, 99)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "dmg-background.tiff")


def font(size, bold=False):
    for path in (
        "/System/Library/Fonts/SFNS.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/Library/Fonts/Arial.ttf",
    ):
        if os.path.exists(path):
            try:
                f = ImageFont.truetype(path, size)
                if bold:
                    try:
                        f.set_variation_by_name("Semibold")
                    except Exception:
                        pass
                return f
            except OSError:
                continue
    return ImageFont.load_default()


def render(scale):
    w, h = W * scale, H * scale
    img = Image.new("RGB", (w, h), (247, 249, 246))
    d = ImageDraw.Draw(img)
    # Faixa sutil no topo, na cor da marca.
    d.rectangle([0, 0, w, 6 * scale], fill=ACCENT)
    title = font(22 * scale, bold=True)
    body = font(13 * scale)
    d.text((w / 2, 56 * scale), "Instalar o AgroIntegra", font=title, fill=INK, anchor="mm")
    d.text(
        (w / 2, 84 * scale),
        "Arraste o ícone do AgroIntegra para a pasta Aplicativos",
        font=body, fill=MUTED, anchor="mm",
    )
    # Seta entre o app (x=180) e Applications (x=480), na altura dos ícones (y=190).
    y = 190 * scale
    x0, x1 = 262 * scale, 398 * scale
    d.line([x0, y, x1 - 10 * scale, y], fill=ACCENT, width=4 * scale)
    d.polygon([(x1, y), (x1 - 16 * scale, y - 10 * scale), (x1 - 16 * scale, y + 10 * scale)], fill=ACCENT)
    d.text(
        (w / 2, 352 * scale),
        "Depois, abra pelo Launchpad ou pela pasta Aplicativos.",
        font=font(11 * scale), fill=MUTED, anchor="mm",
    )
    return img


with tempfile.TemporaryDirectory() as tmp:
    one = os.path.join(tmp, "bg.png")
    two = os.path.join(tmp, "bg@2x.png")
    render(1).save(one, dpi=(72, 72))
    render(2).save(two, dpi=(144, 144))
    # tiffutil junta 1x e 2x num TIFF multirresolução (nítido em telas Retina).
    subprocess.run(["tiffutil", "-cathidpicheck", one, two, "-out", OUT], check=True)
print(OUT)
