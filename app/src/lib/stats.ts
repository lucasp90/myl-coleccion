import { DECK_SIZE, deckCount, deckKey, type DeckItem, type OwnedRow } from './deck';
import type { Printing } from './matcher';

export type CollectionEntry = {
  printing: Printing;
  quantity: number;
  for_trade: number;
  reserved: number;
  price: number | null;
};

export const SAGAS = [
  'Espada Sagrada', 'Helénica', 'Hijos de Daana', 'Dominios de Ra', 'Halloween',
  'El Reto', 'Mundo Gótico', 'La Ira del Nahual', 'Ragnarok', 'La Cofradía', 'Espíritu de Dragón',
];

const NO_SAGA = 'Sin edición';

/** Totales de la colección, copias por saga (en orden de salida) y los 5 productos con más copias. */
export function collectionStats(rows: CollectionEntry[]) {
  const bySaga = new Map<string, number>();
  const byProduct = new Map<string, number>();
  let cards = 0;
  let offered = 0;
  let reserved = 0;
  let value = 0;
  for (const r of rows) {
    cards += r.quantity;
    offered += Math.min(r.for_trade, r.quantity);
    reserved += Math.max(0, Math.min(r.reserved, r.for_trade, r.quantity));
    if (r.price != null) value += r.price * r.quantity;
    const saga = r.printing.saga ?? NO_SAGA;
    bySaga.set(saga, (bySaga.get(saga) ?? 0) + r.quantity);
    byProduct.set(r.printing.editionTitle, (byProduct.get(r.printing.editionTitle) ?? 0) + r.quantity);
  }
  const sagas = [...SAGAS, NO_SAGA].map((s) => [s, bySaga.get(s) ?? 0] as const).filter(([, n]) => n > 0);
  const products = [...byProduct].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { cards, unique: rows.length, offered, reserved, value, sagas, products };
}

export type DeckSummaryInput = {
  items: DeckItem[];
  /** `null` si el mazo no tiene formato. */
  format: string | null;
  /** `null` si no se valida (sin formato). */
  legal: boolean | null;
};

const NO_FORMAT = 'Sin formato';

/**
 * Resumen de todos los mazos. `missing` cuenta cada carta una vez: lo que pide el mazo que más copias lleva
 * menos las que tenés sin ofrecer, así no se suman las faltantes que comparten varios mazos.
 */
export function decksSummary(decks: DeckSummaryInput[], owned: OwnedRow[] | null) {
  let complete = 0;
  let legal = 0;
  let withFormat = 0;
  const byFormat = new Map<string, number>();
  const need = new Map<string, number>();
  for (const d of decks) {
    if (deckCount(d.items) === DECK_SIZE) complete++;
    if (d.format) withFormat++;
    if (d.legal) legal++;
    const f = d.format ?? NO_FORMAT;
    byFormat.set(f, (byFormat.get(f) ?? 0) + 1);
    const perKey = new Map<string, number>();
    for (const i of d.items) perKey.set(deckKey(i.printing), (perKey.get(deckKey(i.printing)) ?? 0) + i.quantity);
    for (const [k, n] of perKey) need.set(k, Math.max(need.get(k) ?? 0, n));
  }
  let missing: number | null = null;
  if (owned) {
    const have = new Map<string, number>();
    for (const r of owned) {
      const k = deckKey(r.printing);
      if (need.has(k)) have.set(k, (have.get(k) ?? 0) + r.quantity - Math.min(r.quantity, Math.max(0, r.for_trade)));
    }
    missing = 0;
    for (const [k, n] of need) missing += Math.max(0, n - (have.get(k) ?? 0));
  }
  const formats = [...byFormat].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  return { decks: decks.length, complete, legal, withFormat, missing, formats };
}
