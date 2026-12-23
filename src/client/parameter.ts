import { useSyncExternalStore } from 'react';

export const parameter = (name: string) => new URLSearchParams(window.location.search).get(name);

/** A value from the page's address. Pages are prerendered without it, so it is undefined for a moment. */
export const useParameter = (name: string) =>
  useSyncExternalStore(
    () => () => {},
    () => parameter(name),
    () => undefined,
  );
