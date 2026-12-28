import { formatPrice } from '../components/CardDetail';
import type { Printing } from './matcher';

export type LotSource = { printing: Printing; price: number | null; available: number };
export type LotItem = LotSource;

const EXTRAS = new Set(['Arma', 'Tótem', 'Talismán']);

/** Razas de los aliados disponibles, con cuántas copias hay de cada una. Raza exacta: "Héroe/Sacerdote" es otra. */
export function lotRaces(rows: LotSource[]) {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const { type, race } = r.printing;
    if (r.available > 0 && type === 'Aliado' && race && race !== 'Sin Raza') counts.set(race, (counts.get(race) ?? 0) + r.available);
  }
  return [...counts].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([race, copies]) => ({ race, copies }));
}

/** Aliados de la raza y las armas, tótems y talismanes de las sagas de esos aliados. */
export function proposeLot(rows: LotSource[], race: string): LotItem[] {
  const available = rows.filter((r) => r.available > 0);
  const allies = available.filter((r) => r.printing.type === 'Aliado' && r.printing.race === race);
  const sagas = new Set(allies.map((r) => r.printing.saga).filter(Boolean));
  const extras = available.filter((r) => EXTRAS.has(r.printing.type) && r.printing.saga && sagas.has(r.printing.saga));
  return [...allies, ...extras];
}

export function lotTotals(items: LotItem[]) {
  let sum = 0;
  let copies = 0;
  let unpriced = 0;
  for (const i of items) {
    copies += i.available;
    if (i.price == null) unpriced += i.available;
    else sum += i.price * i.available;
  }
  // Redondeo a centavos: 0,1 × 3 no debe quedar por encima de 0,3.
  return { sum: Math.round(sum * 100) / 100, copies, unpriced };
}

/** Línea de la suma de precios sueltos: tachada si el precio por todo es menor; aclara si quedan copias sin precio. */
export function lotSum({ sum, copies, unpriced }: ReturnType<typeof lotTotals>, bulkPrice: number | null) {
  if (!sum || (bulkPrice != null && bulkPrice >= sum)) return null;
  const label = unpriced ? `Suma de ${copies - unpriced} con precio` : bulkPrice == null ? 'Total' : 'Suma';
  return { text: `${label}: ${formatPrice(sum)}`, struck: bulkPrice != null };
}

export function lotText(title: string, items: LotItem[], bulkPrice: number | null, showPrices: boolean) {
  const totals = lotTotals(items);
  const { copies } = totals;
  const sumLine = lotSum(totals, bulkPrice);
  const line = (i: LotItem) =>
    `• ${i.available}x ${i.printing.name} (${i.printing.editionTitle} #${i.printing.number})` +
    (showPrices && i.price != null ? ` — ${formatPrice(i.price)}${i.available > 1 ? ' c/u' : ''}` : '');
  const allies = items.filter((i) => i.printing.type === 'Aliado');
  const others = items.filter((i) => i.printing.type !== 'Aliado');
  return [
    `*${title}* · ${copies} ${copies === 1 ? 'carta' : 'cartas'}`,
    ...(allies.length ? ['', '*Aliados*', ...allies.map(line)] : []),
    ...(others.length ? ['', '*Armas, tótems y talismanes*', ...others.map(line)] : []),
    '',
    ...(sumLine ? [sumLine.struck ? `~${sumLine.text}~` : sumLine.text] : []),
    ...(bulkPrice != null ? [`*Precio por todo: ${formatPrice(bulkPrice)}*`] : []),
  ].join('\n');
}
