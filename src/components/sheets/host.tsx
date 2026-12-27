'use client';

import type { SheetName } from '../app-provider';
import { LookBackSheet } from '../photos/look-back';
import { PhotoSheet } from '../photos/photo-sheet';
import { ActivitySheet } from './activity-sheet';
import { CoachSheet } from './coach-sheet';
import { EntrySheet } from './entry-sheet';
import { FoodSheet } from './food-sheet';
import { HabitSheet, WeighSheet } from './day-sheets';
import { WorkoutSheet } from './workout-sheet';

export function SheetHost({ sheet }: { sheet: SheetName }) {
  switch (sheet.type) {
    case 'food':
      return <FoodSheet initialMeal={sheet.meal} />;
    case 'entry':
      return <EntrySheet id={sheet.id} />;
    case 'weigh':
      return <WeighSheet />;
    case 'habit':
      return <HabitSheet field={sheet.field} />;
    case 'activity':
      return <ActivitySheet />;
    case 'workout':
      return <WorkoutSheet initialRoutine={sheet.routine} />;
    case 'coach':
      return <CoachSheet />;
    case 'photos':
      return <PhotoSheet initialDate={sheet.date} kept={sheet.kept} />;
    case 'look-back':
      return <LookBackSheet example={sheet.example} />;
  }
}
