import type { Printing } from './matcher';

export type WantedItem = { printing: Printing; quantity: number };

export function wantedCopies(items: WantedItem[]) {
  return items.reduce((n, i) => n + i.quantity, 0);
}

/** Texto para WhatsApp con las cartas buscadas elegidas. */
export function wantedText(title: string, items: WantedItem[]) {
  const copies = wantedCopies(items);
  return [
    `*${title}* · ${copies} ${copies === 1 ? 'carta' : 'cartas'}`,
    '',
    ...items.map((i) => `• ${i.quantity}x ${i.printing.name} (${i.printing.editionTitle} #${i.printing.number})`),
  ].join('\n');
}
