'use client';

import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { auth, rememberedUser } from '../client/auth';
import { listenForInstall } from '../client/install';
import { NO_PHOTOS, PhotoLibrary } from '../client/body/library';
import type { NewShots } from '../client/body/session';
import { EMPTY, Store, type Snapshot } from '../client/store';
import { isoDate } from '../core/dates';
import type { MealKey, Profile, RoutineKey } from '../core/types';
import { Notice } from './notice';
import { SheetHost } from './sheets/host';
import { useToast } from './toaster';
import { Button } from './ui';

export type SheetName =
  | { type: 'food'; meal?: MealKey }
  | { type: 'entry'; id: string }
  | { type: 'weigh' }
  | { type: 'habit'; field: 'steps' | 'sleep' }
  | { type: 'activity' }
  | { type: 'workout'; routine: RoutineKey }
  | { type: 'coach' }
  /** `kept` are photos that were taken and not saved yet */
  | { type: 'photos'; date: string; kept?: NewShots }
  | { type: 'look-back'; example?: boolean };

type App = {
  store: Store;
  photos: PhotoLibrary;
  /** The day on screen */
  date: string;
  setDate: (date: string) => void;
  /** The real day. It moves on by itself at midnight. */
  today: string;
  open: (sheet: SheetName) => void;
  close: () => void;
};

const AppContext = createContext<App | null>(null);
const DataContext = createContext<Snapshot>(EMPTY);

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error('useApp needs AppProvider');
  return app;
}
export const useData = () => useContext(DataContext);
/** Which progress photos are on this device */
export function usePhotos() {
  const { photos } = useApp();
  return useSyncExternalStore(photos.subscribe, photos.getSnapshot, () => NO_PHOTOS);
}
/** The person's plan. Only for screens inside the shell, which never shows them without one. */
export function useProfile(): Profile {
  const { profile } = useData();
  if (!profile) throw new Error('useProfile was used before a plan exists');
  return profile;
}

const POLL = 60_000;
const nothing = () => () => {};

/** Opens the signed-in person's data and keeps it in step with the server while the app is on screen */
export function AppProvider({ children, loading }: { children: ReactNode; loading: ReactNode }) {
  const toast = useToast();
  const router = useRouter();
  const [store, setStore] = useState<Store | null>(null);
  const data = useSyncExternalStore(store?.subscribe ?? nothing, store?.getSnapshot ?? (() => EMPTY), () => EMPTY);

  useEffect(() => {
    let gone = false;
    let opened: Store | null = null;
    listenForInstall();
    void (async () => {
      let id = rememberedUser.get();
      if (!id) {
        const { data: session } = await auth.getSession().catch(() => ({ data: null }));
        id = session?.user.id ?? null;
        if (gone) return;
        if (!id) return router.replace('/sign-in');
        rememberedUser.set(id);
      }
      opened = new Store(id, {
        onProblem: (message) => toast(message),
        onOtherUser: (other) => {
          rememberedUser.set(other);
          window.location.reload();
        },
      });
      await opened.open();
      if (gone) return void opened.close();
      setStore(opened);
      void opened.sync();
    })();
    return () => {
      gone = true;
      void opened?.close();
      setStore(null);
    };
  }, [router, toast]);

  useEffect(() => {
    if (!store) return;
    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') void store.sync();
    };
    const timer = setInterval(syncIfVisible, POLL);
    window.addEventListener('online', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [store]);

  // Signed out with nothing on this device to show: the sign-in page is the only useful place to be
  const lost = store !== null && data.sync.status === 'signed-out' && !data.ready;
  useEffect(() => {
    if (!lost) return;
    rememberedUser.set(null);
    router.replace('/sign-in');
  }, [lost, router]);

  // A device's first visit needs the server once. After that there is always a copy to show.
  const { status } = data.sync;
  if (store && !data.ready && (status === 'offline' || status === 'error'))
    return (
      <Notice
        title="Your log could not be loaded"
        text={
          status === 'offline'
            ? 'This device does not have a copy of it yet. Check your connection and try again. After the first time, it opens without one.'
            : 'Something is wrong on the server. Your log is safe. Try again in a minute.'
        }
      >
        <Button onClick={() => void store.sync()}>Try again</Button>
      </Notice>
    );
  if (!store || !data.ready) return loading;
  return (
    <DataContext.Provider value={data}>
      <Signed store={store}>{children}</Signed>
    </DataContext.Provider>
  );
}

/** Only rendered in the browser and with data at hand, so it may read the clock */
function Signed({ store, children }: { store: Store; children: ReactNode }) {
  const [today, setToday] = useState(() => isoDate(new Date()));
  const [date, setDate] = useState(today);
  const pathname = usePathname();
  const [sheet, setSheet] = useState<{ name: SheetName; key: number; on: string } | null>(null);
  const [photos] = useState(() => new PhotoLibrary(store.userId));

  useEffect(() => {
    void photos.open();
    return () => photos.close();
  }, [photos]);

  useEffect(() => {
    const check = () => {
      const now = isoDate(new Date());
      setToday((before) => {
        if (before !== now) setDate((shown) => (shown === before ? now : shown));
        return now;
      });
    };
    const timer = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  const open = useCallback(
    (name: SheetName) => setSheet((s) => ({ name, key: (s?.key ?? 0) + 1, on: pathname })),
    [pathname],
  );
  const close = useCallback(() => setSheet(null), []);
  const app = useMemo<App>(
    () => ({ store, photos, date, setDate, today, open, close }),
    [store, photos, date, today, open, close],
  );

  return (
    <AppContext.Provider value={app}>
      {children}
      {/* A sheet belongs to the page it was opened on */}
      {sheet && sheet.on === pathname && <SheetHost key={sheet.key} sheet={sheet.name} />}
    </AppContext.Provider>
  );
}
