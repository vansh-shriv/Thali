export type Theme = 'system' | 'light' | 'dark';
const KEY = 'thali:theme';

/** Runs before the first paint so that a chosen theme never flashes. Kept as text because it goes into the page's head. */
export const themeScript = `try{var t=localStorage.getItem('${KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

const listeners = new Set<() => void>();
export const theme = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  get: (): Theme => (document.documentElement.dataset.theme as Theme | undefined) ?? 'system',
  set(value: Theme) {
    if (value === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = value;
    try {
      if (value === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, value);
    } catch {
      // The choice lasts until the page is closed
    }
    listeners.forEach((l) => l());
  },
};
