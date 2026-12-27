import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { closer, type Place } from '../../src/client/body/booth';
import { match, type Step } from '../../src/client/body/lining';
import { FINE, outline, placePerson, readPerson, type Joint } from '../../src/client/body/person';
import { across, down, HIPS, POSES, SHOULDERS, WINDOW, type PoseId } from '../../src/client/body/poses';
import { instructions, PhotoSession, placeOf } from '../../src/client/body/session';

type Body = { head?: number; shoulders?: number; hips?: number; feet?: number; x?: number; half?: number };
/** The joints of someone who stands upright. What is left out is not in the picture. All in parts of its size. */
function standing({ head, shoulders, hips, feet, x = 0.5, half = 0.08 }: Body): Joint[] {
  const joints = Array.from({ length: 17 }, (): Joint => [0.5, 0.5, 0.05]);
  const both = ([left, right]: number[], y: number | undefined, wide: number) => {
    if (y === undefined) return;
    joints[left] = [x + wide, y, 0.8];
    joints[right] = [x - wide, y, 0.8];
  };
  if (head !== undefined) joints[0] = [x, head, 0.8];
  both([3, 4], head, half / 3);
  both([5, 6], shoulders, half);
  both([11, 12], hips, half * 0.7);
  both([15, 16], feet, half * 0.5);
  return joints;
}
const PHONE = [1080, 1920] as const;
const read = (body: Body, size: readonly [number, number] = PHONE) => readPerson(standing(body), ...size);

describe('someone in front of the camera', () => {
  it('only has to be in the picture from the head to the hips', () => {
    expect(read({ head: 0.12, shoulders: 0.28, hips: 0.72 })).toMatchObject({ advice: 'good', part: 'upper' });
    expect(read({ head: 0.12, shoulders: 0.28, hips: 0.72 }).shoulders).toEqual([0.5, 0.28]);
    expect(read({ head: 0.08, shoulders: 0.2, hips: 0.5, feet: 0.9 })).toMatchObject({ advice: 'good', part: 'whole' });
    // Feet that are cut off, or a head
    expect(read({ head: 0.08, shoulders: 0.2, hips: 0.5, feet: 0.98 }).part).toBe('upper');
    expect(read({ shoulders: 0.05, hips: 0.4, feet: 0.8 }).part).toBe('upper');
  });

  it('hears what to do about the rest', () => {
    expect(read({}).advice).toBe('nobody');
    expect(read({ head: 0.4 }).advice).toBe('back');
    expect(read({ head: 0.1, shoulders: 0.35 }).advice).toBe('back');
    expect(read({ head: 0.1, shoulders: 0.3, hips: 0.95 }).advice).toBe('back');
    expect(read({ head: 0.45, shoulders: 0.65 }).advice).toBe('down');
    expect(read({ hips: 0.4, feet: 0.9 }).advice).toBe('up');
    expect(read({ hips: 0.8 }).advice).toBe('back');
    expect(read({ head: 0.12, shoulders: 0.28, hips: 0.72, x: 0.1 }).advice).toBe('middle');
    expect(read({ head: 0.45, shoulders: 0.48, hips: 0.57, feet: 0.7 }).advice).toBe('closer');
    // On a wide webcam picture the same body is as good as on a phone
    expect(read({ head: 0.12, shoulders: 0.28, hips: 0.72 }, [1280, 720]).advice).toBe('good');
  });

  it('is found from the side as well, where one half of the body hides the other', () => {
    const side = standing({ head: 0.12, shoulders: 0.28, hips: 0.72, half: 0.02 });
    side[12] = [0.9, 0.1, 0.05];
    side[6] = [0.9, 0.1, 0.05];
    const person = readPerson(side, ...PHONE);
    expect(person.advice).toBe('good');
    expect(person.hips).toEqual([expect.closeTo(0.514), 0.72]);
  });
});

/** Where a point of a picture ends up in the photo, in parts of the photo */
function inPhoto([x, y]: [number, number], { view }: Place, width: number, height: number) {
  const fill = Math.max(9 / width, 16 / height) * view.zoom;
  return [0.5 + view.x + ((x - 0.5) * width * fill) / 9, 0.5 + view.y + ((y - 0.5) * height * fill) / 16];
}

describe('a photo that lines itself up', () => {
  const near: Body = { head: 0.12, shoulders: 0.28, hips: 0.74, x: 0.42 };
  const far: Body = { head: 0.3, shoulders: 0.36, hips: 0.52, feet: 0.8, x: 0.6 };
  const SIZES: (readonly [number, number])[] = [PHONE, [1280, 720], [3024, 4032]];

  it('has shoulders and hips where the outline has them, from any distance and with any camera', () => {
    for (const { id } of POSES)
      for (const size of SIZES)
        for (const body of [near, far]) {
          const person = read(body, size);
          const place = placeOf(person, id, ...size)!;
          const { x, w } = WINDOW[place.part];
          const [shoulders, hips] = [person.shoulders!, person.hips!].map((point) => inPhoto(point, place, ...size));
          expect(place.part).toBe(body === near ? 'upper' : 'whole');
          expect(shoulders[1]).toBeCloseTo(down(SHOULDERS, place.part));
          expect(hips[1]).toBeCloseTo(down(HIPS, place.part));
          expect(hips[0]).toBeCloseTo((across(id) - x) / w);
        }
    expect(placeOf(read({ head: 0.4 }), 'front', ...PHONE)).toBeNull();
  });

  it('can leave the legs out later, and is then the same as without them', () => {
    const { shoulders, hips } = read(far);
    const joints = { shoulders: shoulders!, hips: hips! };
    const [whole, upper] = (['whole', 'upper'] as const).map((part) => placePerson(joints, 'left', part, ...PHONE));
    const { view, part } = closer(whole);
    expect(part).toBe('upper');
    for (const key of ['x', 'y', 'zoom'] as const) expect(view[key]).toBeCloseTo(upper[key]);
  });

  it('shows equally much of the body as the others of that day', () => {
    const step = (pose: PoseId, body?: Body): Step => ({
      pose,
      place: (body && placeOf(read(body), pose, ...PHONE)) ?? undefined,
    });
    const parts = (steps: Step[]) => match(steps).map(({ place }) => place?.part);
    expect(parts([step('front', far), step('left', near), step('back')])).toEqual(['upper', 'upper', undefined]);
    expect(parts([step('front', far), step('left', far)])).toEqual(['whole', 'whole']);
  });
});

describe('the line around a body', () => {
  const shape = (inside: (x: number, y: number) => number) =>
    Float32Array.from({ length: FINE * FINE }, (_, i) => inside((i % FINE) + 0.5, Math.floor(i / FINE) + 0.5));
  /** From 1 inside a disc to 0 outside, with a soft edge like that of the model */
  const disc = (cx: number, cy: number, r: number) => (x: number, y: number) =>
    Math.max(0, Math.min(1, (r - Math.hypot(x - cx, y - cy)) / 6 + 0.5));
  const radius = (line: [number, number][], cx: number, cy: number) =>
    line.map(([x, y]) => Math.hypot(x * FINE - cx, y * FINE - cy));

  it('follows its edge, and leaves out other people', () => {
    const [me, other] = [disc(100, 128, 50), disc(210, 60, 30)];
    const lines = outline(
      shape((x, y) => Math.max(me(x, y), other(x, y))),
      [100 / FINE, 0.5],
    );
    expect(lines).toHaveLength(1);
    const far = radius(lines[0], 100, 128);
    expect(Math.min(...far)).toBeGreaterThan(48.5);
    expect(Math.max(...far)).toBeLessThan(51.5);
  });

  it('goes around holes, such as between an arm and the waist', () => {
    const [out, hole] = [disc(128, 128, 70), disc(128, 150, 25)];
    const lines = outline(
      shape((x, y) => Math.min(out(x, y), 1 - hole(x, y))),
      [0.5, 0.3],
    );
    expect(lines).toHaveLength(2);
    expect(Math.max(...radius(lines[1], 128, 150))).toBeLessThan(27);
  });

  it('stops at the edge of the picture, and finds nothing where nobody is', () => {
    const [line] = outline(shape(disc(128, 250, 90)), [0.5, 0.9]);
    expect(Math.max(...line.map(([, y]) => y))).toBeCloseTo(1);
    expect(
      outline(
        shape(() => 0),
        [0.5, 0.5],
      ),
    ).toEqual([]);
  });
});

describe('what the camera says', () => {
  const ready = { ...new PhotoSession(() => Promise.reject(new Error('none'))).getSnapshot(), ready: true };
  it('fits the timer, the finder and the picture', () => {
    expect(instructions({ ...ready, ready: false }, 10, false)).toBe('Allow the camera to begin');
    expect(instructions(ready, 10, false)).toContain('Getting ready');
    const on = { ...ready, finder: 'on' as const };
    expect(instructions(on, 10, false)).toBe(
      'Start the timer, then step back until your head and hips are in the picture.',
    );
    expect(instructions({ ...on, advice: 'good' }, 10, false)).toBe(
      'Your upper body is in the picture. Start the timer.',
    );
    expect(instructions({ ...on, advice: 'good', part: 'whole' }, 0, false)).toBe(
      'Your whole body is in the picture. Press Start.',
    );
    expect(instructions(on, 10, true)).toBe('Stand the phone more upright.');
    expect(instructions({ ...ready, finder: 'off', sleepy: true }, 10, false)).toMatch(
      /fits the outline\. Set your screen to stay on/,
    );
    expect(instructions({ ...on, running: true, say: 'Turn around.' }, 10, true)).toBe('Turn around.');
  });
});

describe('the models', () => {
  it('are complete', () => {
    for (const name of ['joints', 'shape']) {
      const { weightsManifest } = JSON.parse(readFileSync(`public/models/1/${name}.json`, 'utf8')) as {
        weightsManifest: { paths: string[]; weights: { shape: number[]; dtype: string; quantization?: object }[] }[];
      };
      const [{ paths, weights }] = weightsManifest;
      const size = weights.reduce(
        (sum, { shape, quantization }) => sum + shape.reduce((a, b) => a * b, quantization ? 2 : 4),
        0,
      );
      expect(paths).toEqual([`${name}.bin`]);
      expect(readFileSync(`public/models/1/${paths[0]}`)).toHaveLength(size);
    }
  });
});
