"""Generate the README artwork with Python and Pillow.

Blue morpho wing and body geometry adapted from:
https://github.com/Naveen-io/ascii-animals-newtab/blob/0f2c932cb3a7ab7d8d1a5dad4f2c5403691b38b6/src/animals/butterflies.ts
See assets/ascii-animals-LICENSE.txt.
"""

from math import atan2, cos, hypot, pi, sin, sqrt, tau
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WIDTH, HEIGHT = 480, 300
CELL_WIDTH, CELL_HEIGHT = 8, 10
FRAMES = 120
PAPER, BODY, EDGE, WING, SPOT, TIP = range(6)
PALETTE = [
    0, 0, 0,        # transparent background
    111, 80, 193,   # body
    86, 76, 168,    # wing margins
    76, 132, 236,   # wing interiors
    137, 168, 238,  # forewing spots
    117, 107, 204,  # antennae
]
GLYPHS = ("", " .,:;*8", " .,:;+%", " .,:;+#", " .,:;-o", " .,:;-'")
# Phase offset, start, destination and wingspan for each flight.
FLIGHTS = (
    (0.00, (444, 247), (-52, 37), 132),
    (0.20, (316, 288), (26, -74), 99),
    (0.35, (474, 185), (-54, -13), 96),
    (0.55, (277, 290), (-62, 82), 76),
    (0.73, (419, 289), (80, -70), 112),
)


def lobe(u, v, start, end, reach, peak, rounding, scallop=0):
    t = (atan2(u, v) - start) / (end - start)
    if 0 < t < 1:
        angle = t / peak if t < peak else 1 + (t - peak) / (1 - peak)
        radius = reach * sin(pi * angle / 2) ** rounding
        radius *= 1 - scallop * (0.5 + 0.5 * cos(t * pi * 14))
        return t, hypot(u, v) / radius
    return 0, 2


def ink(u, v, wing_open, min_body):
    v = abs(v)
    if -0.32 <= u <= 0.17:
        if u > 0.11:
            body_width = sqrt(max(0, 0.03**2 - (u - 0.14) ** 2))
        elif u > -0.04:
            body_width = 0.034
        else:
            body_width = 0.03 * (1 - 0.6 * (-0.04 - u) / 0.28)
        if v <= max(body_width, min_body):
            return BODY
    if 0.16 < u < 0.37 and abs(v - (0.012 + (u - 0.16) * 0.51)) < 0.02:
        return TIP

    spread = v / wing_open
    t, radius = lobe(u - 0.06, spread, -0.3, 1.0, 0.56, 0.55, 0.5)
    if radius <= 1:
        if 0.86 < radius < 0.95 and abs(t * 5 % 1 - 0.5) < 0.14:
            return SPOT
        return EDGE if radius > 0.86 or radius < 0.08 or t > 0.9 else WING
    _, radius = lobe(u + 0.02, spread, -1.45, 0.15, 0.44, 0.48, 0.42, 0.04)
    if radius <= 1:
        return EDGE if radius > 0.86 or radius < 0.08 else WING
    return PAPER


def butterfly(draw, font, progress, start, destination, span, phase_offset):
    start_x, start_y = start
    travel_x, travel_y = destination[0] - start_x, destination[1] - start_y
    drift = progress * tau * 1.4 + phase_offset
    x = start_x + travel_x * progress + 9 * cos(drift)
    y = start_y + travel_y * progress + 13 * sin(drift)
    beat = progress * tau * 10 + phase_offset
    wing_open = 0.1 + 0.9 * (0.5 + 0.5 * cos(beat)) ** 0.8
    heading = atan2(travel_y, travel_x) + 0.19 * sin(drift) + 0.06 * sin(beat)
    forward, sideways = cos(heading) / span, sin(heading) / span
    reach = span * 0.6
    top = max(0, int((y - reach) // CELL_HEIGHT))
    bottom = min(HEIGHT // CELL_HEIGHT, int((y + reach) // CELL_HEIGHT) + 1)
    left = max(0, int((x - reach) // CELL_WIDTH))
    right = min(WIDTH // CELL_WIDTH, int((x + reach) // CELL_WIDTH) + 1)
    min_body = 2.5 / span
    lifetime = min(1, progress * 12, (1 - progress) * 18)
    for row in range(top, bottom):
        cy = row * CELL_HEIGHT + CELL_HEIGHT / 2
        for col in range(left, right):
            cx = col * CELL_WIDTH + CELL_WIDTH / 2
            # Leave an empty gutter next to the floating image's text edge.
            strength = min(lifetime, (cx - 2) / 30, (cy - 2) / 25)
            if strength <= 0:
                continue
            hits = []
            for ox, oy in ((-2, -2.5), (2, -2.5), (-2, 2.5), (2, 2.5)):
                dx, dy = cx + ox - x, cy + oy - y
                u = dx * forward + dy * sideways
                v = dy * forward - dx * sideways
                sample = ink(u, v, wing_open, min_body)
                if sample:
                    hits.append(sample)
            if hits:
                color = max(hits, key=hits.count)
                ramp = GLYPHS[color]
                density = strength * (0.47 + 0.53 * len(hits) / 4)
                glyph = ramp[round(density * (len(ramp) - 1))]
                draw.text((cx, cy), glyph, fill=color, font=font, anchor="mm")


def render(font):
    for index in range(FRAMES):
        image = Image.new("P", (WIDTH, HEIGHT), PAPER)
        image.putpalette(PALETTE)
        draw = ImageDraw.Draw(image)
        for offset, start, destination, span in reversed(FLIGHTS):
            progress = ((index / FRAMES - offset) % 1) / 0.78
            if progress < 1:
                butterfly(draw, font, progress, start, destination, span, offset * tau)
        yield image


if __name__ == "__main__":
    assets = Path(__file__).resolve().parents[1] / "assets"
    font = ImageFont.load_default(size=12)
    frames = list(render(font))
    assert all(frame.crop((0, 0, 1, HEIGHT)).getbbox() is None for frame in frames)
    assert all(frame.crop((0, 0, WIDTH, 1)).getbbox() is None for frame in frames)
    frames[0].save(
        assets / "butterflies.gif",
        save_all=True,
        append_images=frames[1:],
        duration=50,
        loop=0,
        disposal=2,
        transparency=PAPER,
    )
    frames[20].save(assets / "butterflies.png", transparency=PAPER)
