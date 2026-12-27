export type PoseId = 'front' | 'left' | 'back' | 'right';
export type Pose = {
  id: PoseId;
  name: string;
  /** How to stand, for someone who starts with this side */
  stand: string;
  /** What is left to say after the turn that leads here */
  then: string;
  /** The outline to stand in, and the lines inside it. Both are SVG paths in a box of 90 by 160, the shape of a photo. */
  body: string;
  inside?: string;
  /** Drawn the other way round */
  flip?: boolean;
};

const FRONT =
  'M45 10.5C46.5 10.5 48.4 11 49.6 11.9C50.8 12.8 51.8 14.6 52.3 16C52.8 17.4 52.8 18.9 52.6 20.5C52.4 22.1 51.8 24.2 51.2 25.6C50.7 27 49.6 27.6 49.3 28.6C49 29.6 48.8 30.7 49.2 31.6C49.7 32.5 50.6 33.3 52 34C53.4 34.7 55.8 34.9 57.5 35.6C59.2 36.3 60.9 36.9 62 38.2C63.1 39.5 63.8 41.4 64.4 43.5C65 45.6 65.1 48.2 65.6 51C66.1 53.8 66.8 57 67.4 60C68 63 68.7 66 69.4 69C70.1 72 70.9 75.4 71.6 78C72.3 80.6 73.1 82.6 73.4 84.5C73.7 86.4 73.7 88.5 73.2 89.5C72.7 90.5 71.2 91.2 70.4 90.6C69.6 90 69.3 88.2 68.6 86C67.9 83.8 66.9 80.4 66 77.5C65.1 74.6 64 71.5 63.2 68.5C62.4 65.5 61.8 62.5 61.2 59.5C60.6 56.5 60.1 50.8 59.8 50.5C59.5 50.2 59.5 55.4 59.2 58C58.9 60.6 58.1 63.3 58 66C57.9 68.7 58.4 71.3 58.8 74C59.2 76.7 60 79 60.3 82C60.6 85 60.6 88.3 60.4 92C60.1 95.7 59.5 100.2 58.8 104C58.1 107.8 56.8 112 56.4 115C56 118 56.3 119.5 56.3 122C56.3 124.5 56.8 127 56.4 130C56 133 54.7 137.2 54.2 140C53.7 142.8 52.9 144.8 53.2 146.5C53.5 148.2 55.6 149.5 55.8 150.4C56 151.3 55.3 151.7 54.2 152C53.1 152.3 50.4 152.4 49.4 152C48.4 151.6 48.1 150.9 48 149.4C47.9 147.9 48.5 145.7 48.6 143C48.7 140.3 48.6 136.2 48.4 133C48.2 129.8 47.7 127 47.6 124C47.5 121 48 118.3 48 115C48 111.7 47.7 107.8 47.4 104C47.1 100.2 46.6 94.9 46.2 92C45.8 89.1 45.4 86.5 45 86.5C44.6 86.5 44.2 89.1 43.8 92C43.4 94.9 42.9 100.2 42.6 104C42.3 107.8 42 111.7 42 115C42 118.3 42.5 121 42.4 124C42.3 127 41.8 129.8 41.6 133C41.4 136.2 41.3 140.3 41.4 143C41.5 145.7 42.1 147.9 42 149.4C41.9 150.9 41.6 151.6 40.6 152C39.6 152.4 36.9 152.3 35.8 152C34.7 151.7 34 151.3 34.2 150.4C34.4 149.5 36.5 148.2 36.8 146.5C37.1 144.8 36.3 142.8 35.8 140C35.3 137.2 34 133 33.6 130C33.2 127 33.7 124.5 33.7 122C33.7 119.5 34 118 33.6 115C33.2 112 31.9 107.8 31.2 104C30.5 100.2 29.9 95.7 29.6 92C29.4 88.3 29.4 85 29.7 82C30 79 30.8 76.7 31.2 74C31.6 71.3 32.1 68.7 32 66C31.9 63.3 31.1 60.6 30.8 58C30.5 55.4 30.5 50.2 30.2 50.5C29.9 50.8 29.4 56.5 28.8 59.5C28.2 62.5 27.6 65.5 26.8 68.5C26 71.5 24.9 74.6 24 77.5C23.1 80.4 22.1 83.8 21.4 86C20.7 88.2 20.4 90 19.6 90.6C18.8 91.2 17.3 90.5 16.8 89.5C16.3 88.5 16.3 86.4 16.6 84.5C16.9 82.6 17.7 80.6 18.4 78C19.1 75.4 19.9 72 20.6 69C21.3 66 22 63 22.6 60C23.2 57 23.9 53.8 24.4 51C24.9 48.2 25 45.6 25.6 43.5C26.2 41.4 26.8 39.5 28 38.2C29.2 36.9 30.8 36.3 32.5 35.6C34.2 34.9 36.6 34.7 38 34C39.4 33.3 40.3 32.5 40.8 31.6C41.2 30.7 41 29.6 40.7 28.6C40.4 27.6 39.3 27 38.8 25.6C38.2 24.2 37.6 22.1 37.4 20.5C37.2 18.9 37.2 17.4 37.7 16C38.2 14.6 39.2 12.8 40.4 11.9C41.6 11 43.5 10.5 45 10.5Z';
const SIDE =
  'M45.5 10.5C47 10.6 49.1 11.3 50.4 12.4C51.6 13.5 52.7 15.3 53 17C53.3 18.7 52.8 20.8 52.4 22.5C52 24.2 50.9 25.8 50.8 27.5C50.7 29.2 50.9 30.8 51.6 32.5C52.3 34.2 54.1 35.5 55 37.5C55.9 39.5 56.8 42.1 57.2 44.5C57.6 46.9 57.5 49.4 57.2 52C56.9 54.6 55.9 57.5 55.4 60C54.9 62.5 54.1 64.7 54.4 67C54.7 69.3 56.2 71.8 57 74C57.8 76.2 58.8 78.2 59 80.5C59.2 82.8 58.7 84.9 58.2 87.5C57.7 90.1 56.6 92.9 56 96C55.4 99.1 55 102.8 54.4 106C53.8 109.2 52.5 112.7 52.4 115.5C52.3 118.3 53.4 120.6 53.8 123C54.2 125.4 54.8 127.3 54.6 130C54.4 132.7 53 136.4 52.4 139C51.8 141.6 51.2 143.7 51.2 145.5C51.2 147.3 52.7 148.9 52.6 150C52.5 151.1 53.1 151.7 50.6 152C48.1 152.3 40 152.3 37.6 152C35.2 151.7 35.8 150.9 36.4 150.2C37 149.5 39.7 148.9 41 147.8C42.3 146.7 43.8 145.9 44.4 143.6C45 141.3 44.7 137.3 44.6 134C44.5 130.7 43.9 127.1 43.6 124C43.3 120.9 43.4 118.7 43 115.5C42.6 112.3 41.6 108.6 41 105C40.4 101.4 39.7 97.7 39.2 94C38.7 90.3 38.6 86.3 38.2 83C37.8 79.7 37.1 76.8 36.8 74C36.5 71.2 36.1 68.8 36.2 66C36.3 63.2 37 59.8 37.2 57C37.4 54.2 37.1 51.5 37.4 49C37.7 46.5 38.2 44.2 39 42C39.8 39.8 41.5 37.7 42.2 36C42.9 34.3 43.6 32.6 43.4 31.6C43.2 30.6 41.7 30.3 41 29.8C40.3 29.3 39.6 29.3 39.4 28.6C39.2 27.9 39.7 26.3 39.6 25.6C39.5 24.9 39.2 24.9 38.8 24.4C38.4 23.9 37.4 23.2 37.4 22.4C37.4 21.6 38.7 20.6 39 19.4C39.3 18.2 38.8 16.3 39.2 15C39.6 13.7 40.6 12.3 41.6 11.6C42.6 10.8 44 10.4 45.5 10.5Z';
const ARM =
  'M47.4 38.6C48.5 38.6 50.1 40.1 50.8 42C51.5 43.9 51.4 47.2 51.4 50C51.4 52.8 51.1 56 50.8 59C50.5 62 50.1 65 49.6 68C49.1 71 48.3 74.3 47.8 77C47.3 79.7 47.3 82.2 46.8 84C46.3 85.8 45.3 87.3 44.6 87.6C43.9 87.9 43 87 42.8 85.6C42.6 84.2 43.3 81.8 43.6 79C43.9 76.2 44.2 72.3 44.4 69C44.6 65.7 44.7 62.3 44.6 59C44.5 55.7 44 51.8 44 49C44 46.2 43.8 43.7 44.4 42C45 40.3 46.3 38.6 47.4 38.6Z';

/** In the order they are taken, each a quarter turn to the right from the one before */
export const POSES: Pose[] = [
  {
    id: 'front',
    name: 'Front',
    stand: 'Face the camera, arms slightly away from your body.',
    then: 'Face the camera.',
    body: FRONT,
  },
  {
    id: 'left',
    name: 'Left side',
    stand: 'Turn your left side to the camera and look straight ahead, arms relaxed.',
    then: 'Look straight ahead.',
    body: SIDE,
    inside: ARM,
  },
  {
    id: 'back',
    name: 'Back',
    stand: 'Turn your back to the camera, arms slightly away from your body.',
    then: 'Now your back is to the camera.',
    body: FRONT,
    inside: 'M45 34V72',
  },
  {
    id: 'right',
    name: 'Right side',
    stand: 'Turn your right side to the camera and look straight ahead, arms relaxed.',
    then: 'Look straight ahead.',
    body: SIDE,
    inside: ARM,
    flip: true,
  },
];
export const poseOf = (id: PoseId) => POSES.find((pose) => pose.id === id)!;

/** What to do to get from one side to another. Said out loud too, since the screen is out of sight from the side. */
export function turn(from: PoseId, to: PoseId): string {
  const quarters = (POSES.indexOf(poseOf(to)) - POSES.indexOf(poseOf(from)) + 4) % 4;
  return ['Stay as you are', 'Quarter turn to your right', 'Turn around', 'Quarter turn to your left'][quarters];
}

/**
 * How much of the body a photo shows. From the head to the thighs fits into a small room, with the phone on a table. The
 * whole body needs about two metres more. Both are windows on the box of the outlines, so one can be cut out of the other.
 */
export type Part = 'upper' | 'whole';
export const WINDOW: Record<Part, { x: number; y: number; w: number; h: number }> = {
  upper: { x: 17, y: 4, w: 56, h: (56 * 16) / 9 },
  whole: { x: 0, y: 0, w: 90, h: 160 },
};
/** Which piece of a photo of the whole body shows only the upper body, in parts of the photo */
export const UPPER = {
  x: WINDOW.upper.x / WINDOW.whole.w,
  y: WINDOW.upper.y / WINDOW.whole.h,
  size: WINDOW.upper.w / WINDOW.whole.w,
};
/** What photos have in common: the whole body only if all of them show it */
export const inCommon = (parts: (Part | undefined)[]): Part => (parts.includes('upper') ? 'upper' : 'whole');
/** How far down a photo a height in the outline's box is, from 0 at the top to 1 at the bottom */
export const down = (y: number, part: Part) => (y - WINDOW[part].y) / WINDOW[part].h;

/** Heights in the outline's box: where the chin ends, and the middle of the shoulder joints and of the hip joints */
export const CHIN = 30;
export const SHOULDERS = 38;
export const HIPS = 79;
/** How far to the right those joints are. Seen from the side, a body is not in the middle of its outline. */
export const across = (id: PoseId) => ({ front: 45, back: 45, left: 47.5, right: 42.5 })[id];
