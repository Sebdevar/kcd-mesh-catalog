// Whether a photo was taken against the editor's green background: the same rule as tools/green.py
// (tests/fixtures/green_cases.json keeps the two in step).

export const GREEN_THRESHOLD = 0.8;
const SAMPLES_PER_SIDE = 60;

// hue, saturation and value from 0 to 1, computed the way Python's colorsys.rgb_to_hsv does
function hsv(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return [0, 0, max];
  const range = max - min;
  const [rc, gc, bc] = [(max - r) / range, (max - g) / range, (max - b) / range];
  const h = r === max ? bc - gc : g === max ? 2 + rc - bc : 4 + gc - rc;
  return [(((h / 6) % 1) + 1) % 1, range / max, max];
}

/** r, g, b from 0 to 255. */
export function isGreen(r, g, b) {
  const [h, s, v] = hsv(r / 255, g / 255, b / 255);
  return h >= 0.25 && h <= 0.45 && s >= 0.55 && v >= 0.12;
}

/** The share of edge pixels, 1 pixel in from each edge, that are green; `pixelAt(x, y)` gives [r, g, b]. */
export function greenScore(width, height, pixelAt) {
  if (width < 3 || height < 3) return 0;
  let green = 0;
  for (let i = 0; i < SAMPLES_PER_SIDE; i++) {
    const x = 1 + Math.floor((i * (width - 3)) / (SAMPLES_PER_SIDE - 1));
    const y = 1 + Math.floor((i * (height - 3)) / (SAMPLES_PER_SIDE - 1));
    for (const [px, py] of [[x, 1], [x, height - 2], [1, y], [width - 2, y]]) {
      if (isGreen(...pixelAt(px, py))) green++;
    }
  }
  return green / (SAMPLES_PER_SIDE * 4);
}
