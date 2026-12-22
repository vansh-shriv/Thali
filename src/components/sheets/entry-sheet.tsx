'use client';

import { useState } from 'react';
import { removeEntry } from '../../client/actions';
import { useApp, useData } from '../app-provider';
import { useToast } from '../toaster';
import { Button, Sheet } from '../ui';
import type { Entry } from '../../core/types';
import { MealChips, NutritionFacts, QuantityPicker, useQuantity } from './quantity';

/** Change or remove something already logged */
export function EntrySheet({ id }: { id: string }) {
  const { date } = useApp();
  const { log } = useData();
  // Keep what was opened, so the sheet does not vanish under someone's finger if another device removes the entry
  const [entry] = useState(() => log[date]?.entries.find((e) => e.id === id));
  return entry ? <EditEntry entry={entry} /> : null;
}

function EditEntry({ entry }: { entry: Entry }) {
  const { store, close } = useApp();
  const toast = useToast();
  const [meal, setMeal] = useState(entry.meal);
  const quantity = useQuantity(entry.qty, entry.grams);
  return (
    <Sheet
      title={entry.name}
      onClose={close}
      footer={
        <>
          <Button
            className="flex-1"
            disabled={!quantity.ok}
            onClick={() => {
              if (quantity.value !== entry.qty || meal !== entry.meal)
                void store.put('entry', entry.id, { qty: quantity.value, meal });
              close();
            }}
          >
            Save
          </Button>
          <Button
            tone="soft"
            onClick={() => {
              removeEntry(store, toast, entry);
              close();
            }}
          >
            Remove
          </Button>
        </>
      }
    >
      <QuantityPicker quantity={quantity} unit={entry.unit} gramsPerUnit={entry.grams} />
      <MealChips value={meal} onChange={setMeal} />
      <NutritionFacts per={entry.per} qty={quantity.value} />
    </Sheet>
  );
}
