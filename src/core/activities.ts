import type { RoutineKey } from './types';

/** Activities and their MET, the energy cost relative to sitting still */
export const MOVES = [
  { name: 'Easy walk', met: 3 },
  { name: 'Brisk walk', met: 4.3 },
  { name: 'Strength training', met: 4.5 },
  { name: 'Jogging', met: 7 },
  { name: 'Running', met: 9.5 },
  { name: 'Cycling', met: 6.8 },
  { name: 'Badminton', met: 5.5 },
  { name: 'Football', met: 7 },
  { name: 'Cricket', met: 4.8 },
  { name: 'Basketball', met: 6.5 },
  { name: 'Table tennis', met: 4 },
  { name: 'Skipping', met: 10 },
  { name: 'Climbing stairs', met: 6 },
  { name: 'Swimming', met: 6 },
  { name: 'Yoga', met: 2.5 },
  { name: 'HIIT', met: 7.5 },
  { name: 'Dancing', met: 5 },
] as const;
export const STRENGTH = 'Strength training';
export const STRENGTH_MET = 4.5;

export type Exercise = { name: string; sets: string; cue: string };

export const ROUTINES: Record<RoutineKey, Exercise[]> = {
  A: [
    { name: 'Goblet squat', sets: '3 × 10-12', cue: 'Bodyweight is fine to start' },
    { name: 'Push-up', sets: '3 × 8-12', cue: 'Hands on a bench if these are hard' },
    { name: 'One-arm dumbbell row', sets: '3 × 10-12 a side', cue: 'Pull your elbow to your hip' },
    { name: 'Romanian deadlift', sets: '3 × 10-12', cue: 'Push your hips back and keep your back flat' },
    { name: 'Plank', sets: '3 × 30-45 sec', cue: 'Squeeze your glutes' },
  ],
  B: [
    { name: 'Split squat or leg press', sets: '3 × 10-12 a side', cue: 'Hold a wall for balance if needed' },
    { name: 'Lat pulldown or band row', sets: '3 × 10-12', cue: 'Chest up, no swinging' },
    { name: 'Dumbbell shoulder press', sets: '3 × 8-12', cue: 'Ribs down, no arching' },
    { name: 'Hip thrust or glute bridge', sets: '3 × 12-15', cue: 'Pause for a second at the top' },
    { name: 'Dead bug', sets: '3 × 8-10 a side', cue: 'Keep your lower back on the floor' },
  ],
};
export const routineName = (key: RoutineKey) => `Full-body workout ${key}`;
