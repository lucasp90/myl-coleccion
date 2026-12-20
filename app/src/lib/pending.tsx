import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

import { getPrinting } from './catalog';
import type { Printing } from './matcher';
import { addToCollection, removeFromCollection } from './supabase';

export type PendingItem = {
  key: string;
  printing: Printing;
  quantity: number;
  candidates: Printing[];
  /** Se resta de la colección en vez de sumarse. */
  remove: boolean;
};

export type PendingMode = 'add' | 'remove';

type PendingState = {
  items: PendingItem[];
  /** Si lo que se escanea o busca se suma o se quita de la colección. */
  mode: PendingMode;
  setMode: (mode: PendingMode) => void;
  add: (printing: Printing, candidates?: Printing[]) => void;
  setQuantity: (key: string, quantity: number) => void;
  replace: (key: string, printing: Printing) => void;
  clear: () => void;
  /** Descuenta lo ya guardado, conservando lo que se sumó mientras tanto. */
  subtract: (saved: PendingItem[]) => void;
  /** Guarda lo pendiente en la colección y devuelve el resumen para mostrar. Uno a la vez. */
  save: () => Promise<string | null>;
  saving: boolean;
};

const Ctx = createContext<PendingState | null>(null);

/** Cartas escaneadas o buscadas que todavía no se guardaron en la colección. */
export function PendingProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<PendingItem[]>([]);
  const [mode, setMode] = useState<PendingMode>('add');

  const add = useCallback(
    (printing: Printing, candidates: Printing[] = []) => {
      const remove = mode === 'remove';
      setItems((prev) => {
        const existing = prev.find((i) => i.printing.id === printing.id && i.remove === remove);
        if (existing) {
          return [
            { ...existing, quantity: existing.quantity + 1 },
            ...prev.filter((i) => i !== existing),
          ];
        }
        return [{ key: `${mode}-${printing.id}-${Date.now()}`, printing, quantity: 1, candidates, remove }, ...prev];
      });
    },
    [mode],
  );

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
        const s = saved.find((x) => x.key === i.key);
        if (!s) return [i];
        const quantity = i.quantity - s.quantity;
        return quantity > 0 ? [{ ...i, quantity }] : [];
      }),
    );
  }, []);

  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const save = useCallback(async () => {
    if (busy.current || !items.length) return null;
    busy.current = true;
    setSaving(true);
    const adds = items.filter((i) => !i.remove);
    const removes = items.filter((i) => i.remove);
    const rows = (list: PendingItem[]) => list.map((i) => ({ printing_id: i.printing.id, quantity: i.quantity }));
    const count = (list: PendingItem[]) => list.reduce((n, i) => n + i.quantity, 0);
    try {
      const done: string[] = [];
      if (adds.length) {
        await addToCollection(rows(adds));
        subtract(adds);
        done.push(`Se sumaron ${count(adds)} cartas.`);
      }
      if (removes.length) {
        const missing = await removeFromCollection(rows(removes));
        subtract(removes);
        const absent = missing.reduce((n, m) => n + m.missing, 0);
        done.push(`Se quitaron ${count(removes) - absent} cartas.`);
        if (missing.length) {
          const names = missing.map((m) => {
            const p = getPrinting(m.printing_id);
            return `• ${p ? `${p.name} (${p.editionTitle})` : m.printing_id}: ${m.missing}`;
          });
          done.push(`No estaban en tu colección:\n${names.join('\n')}`);
        }
      }
      return done.join('\n\n');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [items, subtract]);

  const value = useMemo(
    () => ({ items, mode, setMode, add, setQuantity, replace, clear, subtract, save, saving }),
    [items, mode, add, setQuantity, replace, clear, subtract, save, saving],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePending(): PendingState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePending fuera de PendingProvider');
  return ctx;
}
