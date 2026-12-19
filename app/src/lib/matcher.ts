/**
 * Identifica una carta a partir del texto reconocido por OCR.
 *
 * Combina tres señales:
 *  - palabras del nombre y la habilidad (ponderadas por rareza, estilo TF-IDF)
 *  - el nombre completo apareciendo en el texto
 *  - el número de colección impreso ("12 - 236"), que identifica la impresión exacta
 */

export type CompactCatalog = {
  editions: [id: number, title: string, cardCount: number, printedTotal?: number][];
  races: Record<string, string>;
  rarities: Record<string, string>;
  types: Record<string, string>;
  printings: [
    id: number,
    editionId: number,
    number: string,
    name: string,
    rarity: number | null,
    race: number | null,
    type: number | null,
    cost: number | null,
    damage: number | null,
    ability: string,
    flavour: string,
    image?: string,
  ][];
};

export type Printing = {
  id: number;
  editionId: number;
  editionTitle: string;
  number: string;
  name: string;
  rarity: string;
  race: string;
  type: string;
  cost: number | null;
  damage: number | null;
  ability: string;
  flavour: string;
  image: string;
};

export type Match = { printing: Printing; score: number };

const STOP = new Set(
  'que por con los las del una uno sus para como esta este cada sea son puede puedes tu tus mas pero sin desde hasta entre cual cuando donde fase carta cartas turno tienes'.split(' '),
);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

function tokens(text: string): string[] {
  return normalize(text)
    .split(' ')
    .filter((t) => t.length >= 3 && !STOP.has(t) && !/^\d+$/.test(t));
}

export function imageUrl(editionId: number, number: string): string {
  return `https://api.myl.cl/static/cards/${editionId}/${number}.png`;
}

/** Busca "12 - 236" / "12/236" y devuelve [número, total]. */
export function parseCollectorNumber(text: string): [number, number] | null {
  // El total no puede ser el comienzo de otro par ("LPB4 - 355/320" no es 4/355).
  const re = /(?<!\d)(\d{1,3})\s*[-–—/:.]\s*(?=(\d{2,3})(?!\d)(?!\s*[-–—/:.]\s*\d))/g;
  let best: [number, number] | null = null;
  let extra: [number, number] | null = null;
  for (const m of text.matchAll(re)) {
    const n = Number(m[1]);
    const total = Number(m[2]);
    if (total < 10) continue;
    // Algunas ediciones numeran desde 000 o tienen cartas extra por encima del total ("380 - 364").
    if (n <= total) best = [n, total];
    else extra = [n, total];
  }
  return best ?? extra;
}

export class Matcher {
  readonly printings: Printing[];
  private nameKeys: string[];
  private tokenSets: Set<string>[];
  private index = new Map<string, number[]>();
  private idf = new Map<string, number>();
  private editionCount = new Map<number, number>();

  constructor(catalog: CompactCatalog) {
    const editions = new Map(catalog.editions.map(([id, title, count]) => [id, title]));
    catalog.editions.forEach(([id, , count, printed]) => this.editionCount.set(id, printed ?? count));
    this.printings = catalog.printings.map((p) => ({
      id: p[0],
      editionId: p[1],
      editionTitle: editions.get(p[1]) ?? '',
      number: p[2],
      name: p[3],
      rarity: catalog.rarities[String(p[4])] ?? '',
      race: catalog.races[String(p[5])] ?? '',
      type: catalog.types[String(p[6])] ?? '',
      cost: p[7],
      damage: p[8],
      ability: p[9],
      flavour: p[10],
      image: p[11] ?? imageUrl(p[1], p[2]),
    }));
    this.nameKeys = this.printings.map((p) => normalize(p.name));
    this.tokenSets = this.printings.map((p) => new Set([...tokens(p.name), ...tokens(p.ability), ...tokens(p.flavour)]));
    this.tokenSets.forEach((set, i) => {
      for (const t of set) {
        let list = this.index.get(t);
        if (!list) this.index.set(t, (list = []));
        list.push(i);
      }
    });
    const n = this.printings.length;
    for (const [t, list] of this.index) this.idf.set(t, Math.log(n / list.length));
  }

  /** Búsqueda manual por nombre (prefijo/subcadena, sin acentos). */
  search(query: string, limit = 30): Printing[] {
    const q = normalize(query);
    if (!q) return [];
    const starts: Printing[] = [];
    const contains: Printing[] = [];
    this.printings.forEach((p, i) => {
      const key = this.nameKeys[i];
      if (key.startsWith(q)) starts.push(p);
      else if (key.includes(q)) contains.push(p);
    });
    return [...starts, ...contains].slice(0, limit);
  }

  /** Recibe las líneas de texto del OCR (de una o varias rotaciones) y devuelve candidatas. */
  match(lines: string[], limit = 5): Match[] {
    const text = lines.join('\n');
    const flat = ` ${normalize(text)} `;
    const ocrTokens = new Set(tokens(text));
    const collector = parseCollectorNumber(text);

    const scores = new Map<number, number>();
    for (const t of ocrTokens) {
      const list = this.index.get(t);
      const idf = this.idf.get(t);
      if (!list || !idf) continue;
      for (const i of list) scores.set(i, (scores.get(i) ?? 0) + idf);
    }

    if (collector) {
      const [num, total] = collector;
      this.printings.forEach((p, i) => {
        if (Number(p.number) === num && this.editionCount.get(p.editionId) === total) {
          scores.set(i, (scores.get(i) ?? 0) + 8);
        }
      });
    }

    const results: Match[] = [];
    for (const [i, raw] of scores) {
      const set = this.tokenSets[i];
      let total = 0;
      for (const t of set) total += this.idf.get(t) ?? 0;
      // Cobertura: qué parte del texto de la carta aparece en el OCR.
      let score = raw * (0.5 + (0.5 * raw) / Math.max(total, 1));
      const key = this.nameKeys[i];
      if (key.length >= 3 && flat.includes(` ${key} `)) score += 3 + key.length / 4;
      results.push({ printing: this.printings[i], score });
    }
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }
}
