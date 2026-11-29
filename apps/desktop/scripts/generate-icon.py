#!/usr/bin/env python3
"""Gera o ícone circular transparente 1024x1024 do AgroIntegra Desktop a partir do símbolo oficial."""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SOURCE_LOGO = ROOT / "web" / "public" / "brand" / "agrointegra-simbolo.png"
OUTPUT_ICON = Path(__file__).resolve().parents[1] / "assets" / "icon-source.png"

SIZE = 1024
SUPERSAMPLE = 4
HI_SIZE = SIZE * SUPERSAMPLE

# Círculo principal ocupa ~91.8% do canvas (940px em 1024px) para alinhar com a escala visual do Dock no macOS.
CIRCLE_DIAMETER = 940
LOGO_MAX_DIM = 700


def main() -> None:
    if not SOURCE_LOGO.exists():
        raise FileNotFoundError(f"Logo fonte não encontrada: {SOURCE_LOGO}")

    logo = Image.open(SOURCE_LOGO).convert("RGBA")
    bbox = logo.getbbox()
    if bbox:
        logo = logo.crop(bbox)

    # Preserva proporção original sem distorcer.
    lw, lh = logo.size
    scale = LOGO_MAX_DIM / max(lw, lh)
    target_w = round(lw * scale)
    target_h = round(lh * scale)
    logo_resized = logo.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Desenha o disco circular em 4x para borda perfeitamente suave (anti-aliasing).
    hi_canvas = Image.new("RGBA", (HI_SIZE, HI_SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(hi_canvas)

    margin = (HI_SIZE - CIRCLE_DIAMETER * SUPERSAMPLE) // 2
    outer_box = (margin, margin, HI_SIZE - margin - 1, HI_SIZE - margin - 1)
    # Borda sutil para manter recorte nítido também em fundos claros (Finder / Dock claro).
    draw.ellipse(outer_box, fill=(255, 255, 255, 255), outline=(214, 224, 217, 255), width=2 * SUPERSAMPLE)

    canvas = hi_canvas.resize((SIZE, SIZE), Image.Resampling.LANCZOS)

    # Centraliza o símbolo no disco circular (leve ajuste óptico para compensar os arcos no topo direito).
    paste_x = (SIZE - target_w) // 2
    paste_y = (SIZE - target_h) // 2 + 4
    canvas.alpha_composite(logo_resized, dest=(paste_x, paste_y))

    OUTPUT_ICON.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(OUTPUT_ICON, format="PNG")
    print(f"Ícone fonte gerado em: {OUTPUT_ICON} ({canvas.size[0]}x{canvas.size[1]}, {canvas.mode})")


if __name__ == "__main__":
    main()
