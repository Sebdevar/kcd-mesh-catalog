"""Whether a photo was taken against the editor's green background.

The check samples the pixels 1 pixel in from each edge, 60 per side, and counts the green ones. The same rule runs
in the upload page (js/green.js); tests/fixtures/green_cases.json keeps the two in step.
"""
import colorsys

GREEN_THRESHOLD = 0.80
SAMPLES_PER_SIDE = 60


def is_green(r, g, b):
    """r, g, b from 0 to 255."""
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    return 0.25 <= h <= 0.45 and s >= 0.55 and v >= 0.12


def sample_points(width, height):
    """The edge pixels the score looks at, 1 pixel in from each edge."""
    points = []
    for i in range(SAMPLES_PER_SIDE):
        x = 1 + (i * (width - 3)) // (SAMPLES_PER_SIDE - 1)
        y = 1 + (i * (height - 3)) // (SAMPLES_PER_SIDE - 1)
        points += [(x, 1), (x, height - 2), (1, y), (width - 2, y)]
    return points


def green_score(width, height, pixel_at):
    """The share of sampled edge pixels that are green, from 0 to 1. `pixel_at(x, y)` gives (r, g, b).
    An image too small to sample scores 0."""
    if width < 3 or height < 3:
        return 0.0
    points = sample_points(width, height)
    return sum(is_green(*pixel_at(x, y)[:3]) for x, y in points) / len(points)


def image_green_score(path):
    from PIL import Image  # only the tools that score photos need Pillow

    with Image.open(path) as image:
        rgb = image.convert("RGB")
        return green_score(rgb.width, rgb.height, lambda x, y: rgb.getpixel((x, y)))
