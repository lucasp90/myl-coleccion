import type { Printing } from './matcher';

const BLOCKS: Record<string, string> = {
  PB: 'MYL - Primer Bloque',
  PE: 'MYL - Primera Era',
  FX: 'MYL - Furia FX',
  IMP: 'MYL - Imperio',
};

/** Búsqueda pública de Tradeck para la carta; null si Tradeck no tiene el bloque. */
export function tradeckUrl(printing: Printing): string | null {
  const block = printing.block && BLOCKS[printing.block];
  if (!block) return null;
  // El buscador de Tradeck no encuentra nombres con tilde ("Helénica"), sí sin ella.
  const name = printing.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return `https://www.tradeck.cl/marketplace?bloque=${encodeURIComponent(block)}&nombre=${encodeURIComponent(name)}`;
}
