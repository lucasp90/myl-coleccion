import { Matcher, normalize, type CompactCatalog, type Printing } from './matcher';

let matcher: Matcher | null = null;
let byId: Map<number, Printing> | null = null;

/** Construye el índice la primera vez que se usa (~1 s en el teléfono). */
export function getMatcher(): Matcher {
  if (!matcher) {
    const catalog = require('../../assets/catalog.json') as CompactCatalog;
    matcher = new Matcher(catalog);
  }
  return matcher;
}

export function getPrinting(id: number): Printing | undefined {
  if (!byId) byId = new Map(getMatcher().printings.map((p) => [p.id, p]));
  return byId.get(id);
}

/** Todas las impresiones (ediciones) de una carta con el mismo nombre. */
export function otherPrintings(p: Printing): Printing[] {
  const key = normalize(p.name);
  return getMatcher().printings.filter((x) => normalize(x.name) === key);
}
