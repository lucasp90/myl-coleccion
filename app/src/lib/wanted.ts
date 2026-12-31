import type { Printing } from './matcher';

export type WantedItem = { printing: Printing; quantity: number };

/** Edición y número; las de Juego Organizado sin número se distinguen por la frecuencia. */
export function printingRef(p: Printing) {
  return p.number ? `${p.editionTitle} #${p.number}` : [p.editionTitle, p.rarity].filter(Boolean).join(' · ');
}

export function wantedCopies(items: WantedItem[]) {
  return items.reduce((n, i) => n + i.quantity, 0);
}

/** Texto para WhatsApp con las cartas buscadas elegidas. */
export function wantedText(title: string, items: WantedItem[]) {
  const copies = wantedCopies(items);
  return [
    `*${title}* · ${copies} ${copies === 1 ? 'carta' : 'cartas'}`,
    '',
    ...items.map((i) => `• ${i.quantity}x ${i.printing.name} (${printingRef(i.printing)})`),
  ].join('\n');
}
