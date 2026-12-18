import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import type { Printing } from './matcher';

export type PendingItem = {
  key: string;
  printing: Printing;
  quantity: number;
  candidates: Printing[];
};

type PendingState = {
  items: PendingItem[];
  add: (printing: Printing, candidates?: Printing[]) => void;
  setQuantity: (key: string, quantity: number) => void;
  replace: (key: string, printing: Printing) => void;
  clear: () => void;
  /** Descuenta lo ya guardado, conservando lo que se sumó mientras tanto. */
  subtract: (saved: PendingItem[]) => void;
};

const Ctx = createContext<PendingState | null>(null);

/** Cartas escaneadas o buscadas que todavía no se guardaron en la colección. */
export function PendingProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<PendingItem[]>([]);

  const add = useCallback((printing: Printing, candidates: Printing[] = []) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.printing.id === printing.id);
      if (existing) {
        return [
          { ...existing, quantity: existing.quantity + 1 },
          ...prev.filter((i) => i !== existing),
        ];
      }
      return [{ key: `${printing.id}-${Date.now()}`, printing, quantity: 1, candidates }, ...prev];
    });
  }, []);

  const setQuantity = useCallback((key: string, quantity: number) => {
    setItems((prev) =>
      quantity <= 0 ? prev.filter((i) => i.key !== key) : prev.map((i) => (i.key === key ? { ...i, quantity } : i)),
    );
  }, []);

  const replace = useCallback((key: string, printing: Printing) => {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, printing } : i)));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const subtract = useCallback((saved: PendingItem[]) => {
    setItems((prev) =>
      prev.flatMap((i) => {
        const s = saved.find((x) => x.key === i.key && x.printing.id === i.printing.id);
        if (!s) return [i];
        const quantity = i.quantity - s.quantity;
        return quantity > 0 ? [{ ...i, quantity }] : [];
      }),
    );
  }, []);

  const value = useMemo(
    () => ({ items, add, setQuantity, replace, clear, subtract }),
    [items, add, setQuantity, replace, clear, subtract],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePending(): PendingState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePending fuera de PendingProvider');
  return ctx;
}
