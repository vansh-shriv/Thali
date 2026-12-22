'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Toast = { id: number; message: string; undo?: () => void };
type ToastApi = { toast: (message: string, undo?: () => void) => void; setHost: (element: HTMLElement | null) => void };

const Context = createContext<ToastApi>({ toast: () => {}, setHost: () => {} });
export const useToast = () => useContext(Context).toast;
export const useDialogHost = () => useContext(Context).setHost;

/** Short confirmations, with an undo where there is something to undo */
export function Toaster({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Toast | null>(null);
  // Everything outside an open dialog is inert, so the message moves into the dialog while one is open
  const [host, setHost] = useState<HTMLElement | null>(null);
  const count = useRef(0);

  const toast = useCallback(
    (message: string, undo?: () => void) => setCurrent({ id: ++count.current, message, undo }),
    [],
  );
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), current.undo ? 7000 : 4500);
    return () => clearTimeout(timer);
  }, [current]);
  const api = useMemo(() => ({ toast, setHost }), [toast]);

  const box = (
    <div
      role="status"
      className={
        'pointer-events-none fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-50 flex justify-center' +
        (host ? '' : ' desk:bottom-8 desk:left-[220px]')
      }
    >
      {current && (
        <div
          key={current.id}
          className="pointer-events-auto flex min-h-12 items-center gap-1 rounded-xl bg-ink py-1 pr-2 pl-4 text-paper"
        >
          <span className={current.undo ? '' : 'pr-2'}>{current.message}</span>
          {current.undo && (
            <button
              type="button"
              className="min-h-10 rounded-lg px-2.5 font-bold underline underline-offset-2"
              onClick={() => {
                current.undo?.();
                setCurrent(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
  return (
    <Context.Provider value={api}>
      {children}
      {host ? createPortal(box, host) : box}
    </Context.Provider>
  );
}
