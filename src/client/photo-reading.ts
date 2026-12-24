/** What the effect over a photo draws: the outlines that are really in it, and rings on the food */
export type PhotoReading = { width: number; height: number; outlines: ImageData; spots: Spot[] };
export type Spot = { x: number; y: number; r: number };

const WIDTH = 480;
const MINT = [214, 255, 232] as const;

/** Reads the part of the photo that is visible on the page, which may be cropped. Takes about ten milliseconds. */
export function readPhoto(image: HTMLImageElement): PhotoReading {
  const width = Math.min(WIDTH, Math.max(1, image.clientWidth));
  const height = Math.max(1, Math.round((width * image.clientHeight) / Math.max(1, image.clientWidth)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const [w, h] = [image.naturalWidth * scale, image.naturalHeight * scale];
  context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  const { data } = context.getImageData(0, 0, width, height);
  const { edges, colour } = findEdges(data, width, height);
  return {
    width,
    height,
    outlines: new ImageData(outline(edges), width, height),
    spots: findFood(edges, colour, width, height),
  };
}

/** How strongly each pixel differs from its neighbours (Sobel), and how colourful it is */
export function findEdges(data: ArrayLike<number>, width: number, height: number) {
  const light = new Float32Array(width * height);
  const colour = new Float32Array(width * height);
  const edges = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) {
    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
    light[i] = 0.3 * r + 0.59 * g + 0.11 * b;
    colour[i] = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  }
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const at = (dx: number, dy: number) => light[(y + dy) * width + x + dx];
      const across = at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1);
      const down = at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1);
      edges[y * width + x] = Math.min(255, Math.hypot(across, down) / 2);
    }
  return { edges, colour };
}

/** The strongest fifth of the edges, as light lines on nothing */
function outline(edges: Float32Array) {
  const ranked = Float32Array.from(edges).sort();
  const low = Math.max(14, ranked[Math.floor(ranked.length * 0.8)]);
  const high = Math.max(low + 20, ranked[Math.floor(ranked.length * 0.97)]);
  const pixels = new Uint8ClampedArray(edges.length * 4);
  edges.forEach((edge, i) => {
    const t = Math.min(1, Math.max(0, (edge - low) / (high - low)));
    pixels.set([...MINT, 255 * t * t * (3 - 2 * t)], i * 4);
  });
  return pixels;
}

/**
 * Up to five places that look like food. Food is textured and colourful all over. Plates and tables are smooth, and a
 * rim is one hard edge, so hard edges count little. This only decorates the wait: the model gets the photo itself.
 */
export function findFood(edges: Float32Array, colour: Float32Array, width: number, height: number): Spot[] {
  const columns = 30;
  const rows = Math.max(6, Math.round((columns * height) / width));
  const cell = width / columns;
  const texture = new Float32Array(columns * rows);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const amount = edges[i] > 70 ? 18 : Math.min(edges[i], 32);
      texture[Math.floor((y * rows) / height) * columns + Math.floor((x * columns) / width)] +=
        amount * (0.3 + colour[i]);
    }

  const heat = texture.map((_, i) => {
    const [cx, cy] = [i % columns, Math.floor(i / columns)];
    let total = 0;
    let weight = 0;
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const [x, y] = [cx + dx, cy + dy];
        if (dx * dx + dy * dy > 10 || x < 0 || x >= columns || y < 0 || y >= rows) continue;
        const near = 4 - Math.hypot(dx, dy);
        total += near * texture[y * columns + x];
        weight += near;
      }
    const [fromCentreX, fromCentreY] = [(cx + 0.5) / columns - 0.5, (cy + 0.5) / rows - 0.5];
    return (total / weight) * (1 - 1.7 * (fromCentreX ** 2 + fromCentreY ** 2));
  });

  const radius = Math.min(width, height) * 0.125;
  const edge = radius + 8;
  // The caption sits below this
  const bottom = height - radius - 58;
  const best = Math.max(...heat);
  const spots: Spot[] = [];
  while (spots.length < 5) {
    const top = heat.indexOf(Math.max(...heat));
    const strength = heat[top] / best;
    if (!(strength > 0.4)) break;
    const [x, y] = [((top % columns) + 0.5) * cell, (Math.floor(top / columns) + 0.5) * cell];
    const fits = x > edge && x < width - edge && y > edge && y < bottom;
    if (fits) spots.push({ x, y, r: radius * (spots.length ? 0.72 + strength / 2 : 1.25) });
    for (let i = 0; i < heat.length; i++) {
      const away = Math.hypot(((i % columns) + 0.5) * cell - x, (Math.floor(i / columns) + 0.5) * cell - y);
      if (away < (fits ? radius * 2.7 : cell * 1.5)) heat[i] = -1;
    }
  }
  return spots;
}
