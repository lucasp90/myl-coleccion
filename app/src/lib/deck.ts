import { cardKey, normalize, type Printing } from './matcher';
import { printingRef } from './wanted';

export const DECK_SIZE = 50;

export type DeckItem = { printing: Printing; quantity: number };
export type OwnedRow = { printing: Printing; quantity: number; for_trade: number };

/** Misma carta para el mazo: mismo bloque y mismo nombre, en cualquier producto (todavía sin distinguir reworks). */
export function deckKey(p: Printing) {
  return `${p.block ?? ''}|${cardKey(p.name)}`;
}

export type CardStatus = {
  /** Copias que pide el mazo, sumando todas las impresiones de la carta que lleva. */
  need: number;
  /** Copias que tengo y no ofrezco. */
  have: number;
  /** Copias que tengo pero ofrezco para cambio. */
  offered: number;
  missing: number;
};

/** Para cada carta del mazo (por `deckKey`), cuántas copias tengo sin ofrecer y cuántas faltan. */
export function deckStatus(items: DeckItem[], owned: OwnedRow[]): Map<string, CardStatus> {
  const status = new Map<string, CardStatus>();
  for (const i of items) {
    const key = deckKey(i.printing);
    const s = status.get(key) ?? { need: 0, have: 0, offered: 0, missing: 0 };
    s.need += i.quantity;
    status.set(key, s);
  }
  for (const r of owned) {
    const s = status.get(deckKey(r.printing));
    if (!s) continue;
    const offered = Math.min(r.quantity, Math.max(0, r.for_trade));
    s.have += r.quantity - offered;
    s.offered += offered;
  }
  for (const s of status.values()) s.missing = Math.max(0, s.need - s.have);
  return status;
}

/** Copias de la carta que ya lleva el mazo, en cualquier versión: "2 en el mazo (1 de esta versión)". `null` si no está. */
export function inDeckLabel(p: Printing, items: DeckItem[]): string | null {
  const key = deckKey(p);
  let total = 0;
  let same = 0;
  for (const i of items) {
    if (deckKey(i.printing) !== key) continue;
    total += i.quantity;
    if (i.printing.id === p.id) same += i.quantity;
  }
  if (!total) return null;
  return same === total ? `${total} en el mazo` : `${total} en el mazo (${same} de esta versión)`;
}

export function deckCount(items: { quantity: number }[]) {
  return items.reduce((n, i) => n + i.quantity, 0);
}

/** Cartas que faltan, contando cada carta una sola vez aunque el mazo lleve varias impresiones. */
export function deckMissing(status: Map<string, CardStatus>) {
  let n = 0;
  for (const s of status.values()) n += s.missing;
  return n;
}

/** Texto corto del estado de una carta: "✓ Tenés 3", "Faltan 2 · 1 ofrecida". */
export function statusLabel(s: CardStatus) {
  const offered = s.offered ? ` · ${s.offered} ${s.offered === 1 ? 'ofrecida' : 'ofrecidas'}` : '';
  if (!s.missing) return `✓ Tenés ${s.have}${offered}`;
  return `${s.missing === 1 ? 'Falta 1' : `Faltan ${s.missing}`}${offered}`;
}

const TYPE_ORDER = ['Oro', 'Aliado', 'Talismán', 'Arma', 'Tótem', 'Monumento'];

/** Agrupa por tipo en el orden habitual de una lista de mazo, y por nombre dentro de cada tipo. */
export function groupByType<T extends DeckItem>(items: T[]): { type: string; items: T[]; count: number }[] {
  const groups = new Map<string, T[]>();
  for (const i of items) {
    const type = i.printing.type || 'Otras';
    groups.set(type, [...(groups.get(type) ?? []), i]);
  }
  const rank = (t: string) => (TYPE_ORDER.includes(t) ? TYPE_ORDER.indexOf(t) : TYPE_ORDER.length);
  return [...groups]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'es'))
    .map(([type, list]) => ({
      type,
      items: [...list].sort((a, b) => a.printing.name.localeCompare(b.printing.name, 'es')),
      count: deckCount(list),
    }));
}

/** Barras de la curva: coste 0 a 5 y "6+". */
export const COST_BUCKETS = ['0', '1', '2', '3', '4', '5', '6+'];

/**
 * Curva de coste del mazo: copias por coste, sin el Oro. Las cartas sin coste cargado van aparte en `noCost`.
 */
export function costCurve(items: DeckItem[]) {
  const counts = COST_BUCKETS.map(() => 0);
  let noCost = 0;
  for (const i of items) {
    if (i.printing.type === 'Oro') continue;
    const cost = i.printing.cost;
    if (cost == null) noCost += i.quantity;
    else counts[Math.min(Math.max(0, cost), COST_BUCKETS.length - 1)] += i.quantity;
  }
  return { buckets: COST_BUCKETS.map((label, n) => ({ label, count: counts[n] })), noCost };
}

/** Copias por tipo, en el orden de la lista: Oro, Aliado, Talismán… */
export function typeCounts(items: DeckItem[]) {
  return groupByType(items).map((g) => ({ type: g.type, count: g.count }));
}

/** La portada elegida, solo si la carta sigue en el mazo; si no, se muestra el dorso. */
export function deckCover<T extends DeckItem>(coverId: number | null | undefined, items: T[]): Printing | null {
  return (coverId && items.find((i) => i.printing.id === coverId)?.printing) || null;
}

/** Texto para WhatsApp: título, total y las cartas agrupadas por tipo. */
export function deckText(name: string, items: DeckItem[]) {
  const lines = [`*${name}* · ${deckCount(items)}/${DECK_SIZE} cartas`];
  for (const g of groupByType(items)) {
    lines.push('', `*${g.type}* (${g.count})`);
    for (const i of g.items) lines.push(`• ${i.quantity}x ${i.printing.name} (${printingRef(i.printing)})`);
  }
  return lines.join('\n');
}

export type ParsedList = { items: DeckItem[]; unknown: string[] };

/**
 * Lee una lista pegada, una carta por línea: "3 Anubis", "3x Anubis", "Anubis x3", "Anubis" (1 copia) o
 * "• 3x Anubis (Dominios de Ra #12)", como la que comparte la app. Con edición y número usa esa impresión;
 * si no, la primera del catálogo con el nombre exacto. Ignora títulos ("*Aliado* (17)") y líneas vacías.
 */
export function parseDeckList(text: string, printings: Printing[]): ParsedList {
  const byKey = new Map<string, Printing[]>();
  for (const p of printings) {
    const key = cardKey(p.name);
    byKey.set(key, [...(byKey.get(key) ?? []), p]);
  }
  const totals = new Map<number, DeckItem>();
  const unknown: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s•·*\-–]+/, '').trim();
    if (!line || /^\*.*\*/.test(raw.trim()) || /\(\d+\)$/.test(line)) continue;
    // "47 Ronin" es una carta: primero se prueba la línea entera, después con la cantidad adelante o atrás.
    const lead = /^(\d+)\s*x?\s+(.+)$/i.exec(line);
    const trail = /^(.+?)\s+x\s*(\d+)$/i.exec(line);
    const readings: [number, string][] = [[1, line]];
    if (lead) readings.push([Number(lead[1]), lead[2]]);
    if (trail) readings.push([Number(trail[2]), trail[1]]);
    let found: DeckItem | undefined;
    for (const [quantity, rest] of readings) {
      const ref = /^(.+?)\s*\((.+)\)$/.exec(rest);
      const name = ref ? ref[1] : rest;
      const same = byKey.get(cardKey(name)) ?? [];
      // Mismo nombre escrito igual primero: "X carta texturizada" elige la texturizada.
      const printing =
        (ref && byRef(same, ref[2])) ||
        same.find((p) => normalize(p.name) === normalize(name)) ||
        same[0];
      if (printing) {
        found = { printing, quantity };
        break;
      }
    }
    if (!found || found.quantity <= 0) {
      unknown.push(raw.trim());
      continue;
    }
    const { printing, quantity } = found;
    const prev = totals.get(printing.id);
    totals.set(printing.id, { printing, quantity: (prev?.quantity ?? 0) + quantity });
  }
  return { items: [...totals.values()], unknown };
}

const looseRef = (ref: string) => normalize(ref).replace(/\b0+(\d)/g, '$1');

/**
 * La impresión de la referencia "Edición #N": exacta, después sin importar mayúsculas ni ceros y, si el número
 * no está, alguna de esa edición (la de título más largo, así "Espada Sagrada Aniversario" no cae en "Espada Sagrada").
 */
function byRef(same: Printing[], ref: string) {
  const want = looseRef(ref);
  return (
    same.find((p) => printingRef(p) === ref.trim()) ||
    same.find((p) => looseRef(printingRef(p)) === want) ||
    same
      .filter((p) => want.startsWith(normalize(p.editionTitle)))
      .sort((a, b) => b.editionTitle.length - a.editionTitle.length)[0]
  );
}
