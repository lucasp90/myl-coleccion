/**
 * Identifica una carta a partir del texto reconocido por OCR.
 *
 * Combina tres señales:
 *  - palabras del nombre y la habilidad (ponderadas por rareza, estilo TF-IDF)
 *  - el nombre completo apareciendo en el texto
 *  - el número de colección impreso ("12 - 236"), que identifica la impresión exacta
 *  - la leyenda "JUEGO ORGANIZADO" / "EDICIÓN LIMITADA JO" de las promos, que no tienen número
 */

export type Format = {
  id: string;
  name: string;
  block: 'PB' | 'PE';
  mode: 'racial-edicion' | 'racial-libre';
  deckSize: number;
  defaultMaxCopies: number;
  maxCopiesByType?: Record<string, number>;
  minAllies: number;
  initialGold: { required: boolean; mustBeBasic: boolean; includedInDeckSize: boolean };
  reworksReplaceOriginal: boolean;
  allowedSagas: string[];
  races: string[];
  raceToSaga?: Record<string, string>;
  banlistId: string;
};

export type Banlist = {
  id: string;
  formatId: string;
  name: string;
  effectiveFrom: string;
  source: 'oficial';
  sourceUrl: string;
  limits: Record<string, 0 | 1 | 2>;
  bannedPrintings?: number[];
  byRace?: Record<string, Record<string, 0 | 1 | 2>>;
  allowedExtra?: {
    global?: string[];
    bySaga?: Record<string, string[]>;
    byRace?: Record<string, string[]>;
  };
  unimported?: string[];
  notes?: string[];
};

export type CompactCatalog = {
  editions: [id: number, title: string, cardCount: number, printedTotal: number | null, block: string | null][];
  races: Record<string, string>;
  rarities: Record<string, string>;
  types: Record<string, string>;
  /** Total impreso de las impresiones cuyo pie no usa el de su producto: id → total. */
  totals?: Record<string, number>;
  /** Saga (Primer Bloque y Primera Era) → ids de impresión. */
  sagas?: Record<string, number[]>;
  /** Ids de impresiones que son Carta Única (máximo 1 copia). */
  unique?: number[];
  /** Ids de impresiones de Oro sin habilidad (ilimitados, válidos como Oro Inicial). */
  basicGolds?: number[];
  /** `block|nombre` → ids de impresiones Rework vigentes (reemplazan a la versión anterior). */
  reworks?: Record<string, number[]>;
  formats?: Format[];
  banlists?: Record<string, Banlist>;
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
    ability: string | null,
    flavour: string | null,
    /** Solo si no es la URL derivable de api.myl.cl; "" si no hay imagen. */
    image?: string,
    /** Número de api.myl.cl y del espejo, cuando difiere del impreso. */
    key?: string,
  ][];
  /** Cartas sacadas del catálogo: no se buscan ni se escanean, pero se ven si están en la colección o un mazo. */
  hidden?: CompactCatalog['printings'];
};

export type Printing = {
  id: number;
  editionId: number;
  editionTitle: string;
  block: string | null;
  /** Saga: Espada Sagrada…Halloween en Primer Bloque, El Reto…Espíritu de Dragón en Primera Era. */
  saga: string | null;
  /** Sagas por las que se encuentra esta impresión (incluye ediciones raciales donde entra una carta Halloween). */
  sagas?: string[];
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
  /** WebP de 360 px en el espejo (lucasp90/mitos-y-leyendas-cards); puede no existir todavía. */
  thumb: string;
  unique: boolean;
  basicGold: boolean;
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

const MIRROR_CDN = 'https://cdn.jsdelivr.net/gh/lucasp90/mitos-y-leyendas-cards@main/';
const MIRROR_RAW = 'https://raw.githubusercontent.com/lucasp90/mitos-y-leyendas-cards/main/';

export function thumbUrl(editionId: number, number: string): string {
  return `${MIRROR_CDN}webp/${editionId}/${number}.webp`;
}

/** El mismo archivo del espejo desde GitHub: jsDelivr rechaza (403) lo que no tiene en caché porque el repo pasa los 50 MB. */
export function rawMirrorUrl(url: string): string {
  return url.startsWith(MIRROR_CDN) ? MIRROR_RAW + url.slice(MIRROR_CDN.length) : '';
}

/**
 * Busca "12 - 236" / "12/236" y devuelve [número, total, variante?].
 * La variante es la letra de los artes alternativos: "15A - 15" o "57-25 A".
 */
export function parseCollectorNumber(text: string): [number, number, string?] | null {
  // El número no puede ser parte del código de edición ("LPB4 - 355/320" no es 4/355)
  // y el total no puede ser el comienzo de otro par.
  const re =
    /(?<![\dA-Za-z])(\d{1,3})([A-Ca-c])?\s*[-–—/:.]\s*(?=(\d{2,3})(?!\d)(?!\s*[-–—/:.]\s*\d)(?: ?([A-Ca-c])(?![A-Za-z]))?)/g;
  let best: [number, number, string?] | null = null;
  let extra: [number, number, string?] | null = null;
  for (const m of text.matchAll(re)) {
    const n = Number(m[1]);
    const total = Number(m[3]);
    if (total < 10) continue;
    const found: [number, number, string?] = m[2] || m[4] ? [n, total, (m[2] || m[4]).toUpperCase()] : [n, total];
    // Algunas ediciones numeran desde 000 o tienen cartas extra por encima del total ("380 - 364").
    if (n <= total) best = found;
    else extra = found;
  }
  return best ?? extra;
}

const isOrganizedPlay = (p: Printing) => p.editionTitle.startsWith('Juego Organizado');

/** Números con prefijo de letras ("SM 01", "TKPB26 S01", "ESPECIAL HE 07"), normalizados como "sm 01". */
function prefixedNumbers(flat: string): Set<string> {
  const found = new Set<string>();
  for (const m of flat.matchAll(/(?<![a-z0-9])([a-z]{1,2}) ?(\d{2})(?![a-z0-9])/g)) found.add(`${m[1]} ${m[2]}`);
  return found;
}

/** Las impresiones que no cumplen `preferred` quedan por debajo de la mejor que sí, entre las de la misma carta. */
/** Misma carta aunque cambie la escritura o el catálogo marque la versión ("Draig ifanc carta texturizada"). */
export const cardKey = (name: string) => normalize(name).replace(/ carta texturizada$/, '');

function capOthers(results: Match[], preferred: (p: Printing) => boolean) {
  const best = new Map<string, number>();
  for (const r of results) {
    if (!preferred(r.printing)) continue;
    const key = cardKey(r.printing.name);
    best.set(key, Math.max(best.get(key) ?? 0, r.score));
  }
  for (const r of results) {
    const top = best.get(cardKey(r.printing.name));
    if (top !== undefined && !preferred(r.printing)) r.score = Math.min(r.score, top * 0.95);
  }
}

export function printingSagas(p: Pick<Printing, 'saga' | 'sagas'>): string[] {
  if (p.sagas?.length) return p.sagas;
  return p.saga ? [p.saga] : [];
}

export function matchesSaga(p: Pick<Printing, 'saga' | 'sagas'>, saga: string): boolean {
  return !saga || printingSagas(p).includes(saga);
}

export class Matcher {
  readonly printings: Printing[];
  readonly hidden: Printing[];
  readonly formats: Format[];
  readonly banlists: Record<string, Banlist>;
  readonly reworks: Record<string, number[]>;
  readonly sagasByCardKey: Map<string, Set<string>>;
  private nameKeys: string[];
  private tokenSets: Set<string>[];
  private index = new Map<string, number[]>();
  private idf = new Map<string, number>();
  private editionCount = new Map<number, number>();
  private totals = new Map<number, number>();
  private numberParts: [number, string][] = [];
  private prefixed = new Map<string, number[]>();

  constructor(catalog: CompactCatalog) {
    const editions = new Map(catalog.editions.map(([id, title, , , block]) => [id, { title, block }]));
    // Sin total impreso se usa la cantidad de cartas; ocultar una no cambia lo que dice el pie de las demás.
    const hiddenCount = new Map<number, number>();
    for (const [, edition] of catalog.hidden ?? []) hiddenCount.set(edition, (hiddenCount.get(edition) ?? 0) + 1);
    catalog.editions.forEach(([id, , count, printed]) => this.editionCount.set(id, printed ?? count + (hiddenCount.get(id) ?? 0)));
    for (const [id, total] of Object.entries(catalog.totals ?? {})) this.totals.set(Number(id), total);
    const sagas = new Map<number, string>();
    for (const [saga, ids] of Object.entries(catalog.sagas ?? {})) for (const id of ids) sagas.set(id, saga);
    const uniqueIds = new Set(catalog.unique ?? []);
    const basicGoldIds = new Set(catalog.basicGolds ?? []);
    this.formats = catalog.formats ?? [];
    this.banlists = catalog.banlists ?? {};
    this.reworks = catalog.reworks ?? {};
    const expand = (p: CompactCatalog['printings'][number]): Printing => ({
      id: p[0],
      editionId: p[1],
      editionTitle: editions.get(p[1])?.title ?? '',
      block: editions.get(p[1])?.block ?? null,
      saga: sagas.get(p[0]) ?? null,
      number: p[2],
      name: p[3],
      rarity: catalog.rarities[String(p[4])] ?? '',
      race: catalog.races[String(p[5])] ?? '',
      type: catalog.types[String(p[6])] ?? '',
      cost: p[7],
      damage: p[8],
      ability: p[9] ?? '',
      flavour: p[10] ?? '',
      image: p[11] ?? imageUrl(p[1], p[2]),
      thumb: thumbUrl(p[1], p[12] ?? p[2]),
      unique: uniqueIds.has(p[0]),
      basicGold: basicGoldIds.has(p[0]),
    });
    this.printings = catalog.printings.map(expand);
    this.hidden = (catalog.hidden ?? []).map(expand);
    this.sagasByCardKey = new Map();
    for (const p of this.printings) {
      if (!p.saga || !p.block) continue;
      const key = `${p.block}|${cardKey(p.name)}`;
      let set = this.sagasByCardKey.get(key);
      if (!set) this.sagasByCardKey.set(key, (set = new Set()));
      set.add(p.saga);
    }
    const extraSagasByCardKey = new Map<string, Set<string>>();
    for (const b of Object.values(this.banlists)) {
      for (const [saga, keys] of Object.entries(b.allowedExtra?.bySaga ?? {})) {
        for (const key of keys) {
          let set = extraSagasByCardKey.get(key);
          if (!set) extraSagasByCardKey.set(key, (set = new Set()));
          set.add(saga);
        }
      }
    }
    for (const p of [...this.printings, ...this.hidden]) {
      if (!p.saga) {
        p.sagas = [];
      } else if (p.saga !== 'Halloween' || !p.block) {
        p.sagas = [p.saga];
      } else {
        const key = `${p.block}|${cardKey(p.name)}`;
        p.sagas = [...new Set([p.saga, ...(this.sagasByCardKey.get(key) ?? []), ...(extraSagasByCardKey.get(key) ?? [])])];
      }
    }
    this.nameKeys = this.printings.map((p) => normalize(p.name));
    this.tokenSets = this.printings.map((p) => new Set([...tokens(p.name), ...tokens(p.ability), ...tokens(p.flavour)]));
    this.tokenSets.forEach((set, i) => {
      for (const t of set) {
        let list = this.index.get(t);
        if (!list) this.index.set(t, (list = []));
        list.push(i);
      }
    });
    this.printings.forEach((p, i) => {
      const m = /^(\d+)([A-Z]?)$/.exec(p.number);
      this.numberParts.push(m ? [Number(m[1]), m[2]] : [NaN, '']);
      const code = /^([A-Z]{1,2})(\d{2})$/.exec(p.number);
      if (code) {
        const key = `${code[1].toLowerCase()} ${code[2]}`;
        let list = this.prefixed.get(key);
        if (!list) this.prefixed.set(key, (list = []));
        list.push(i);
      }
    });
    const n = this.printings.length;
    for (const [t, list] of this.index) this.idf.set(t, Math.log(n / list.length));
  }

  /**
   * Búsqueda manual (sin acentos): primero por nombre (prefijo/subcadena); después, las impresiones en las
   * que cada palabra está en el nombre, el producto o la saga, o es el número ("zaliki shogun",
   * "bola de fuego 002", "shogun"), de la más precisa a la menos. Una versión como "4.5" o "4,5" tiene que estar
   * en el producto ("cáliz maldito 4.5" es de Leyendas PB 4.5, no la #005 de 4.0).
   */
  search(query: string, limit = 30): Printing[] {
    const q = normalize(query);
    if (!q) return [];
    const versions = (query.match(/\d+\.\d+|\b\d,\d\b/g) ?? []).map((v) => ` ${normalize(v)} `);
    const words = normalize(query.replace(/\d+\.\d+|\b\d,\d\b/g, ' ')).split(' ').filter(Boolean);
    const starts: Printing[] = [];
    const contains: Printing[] = [];
    const described: [Printing, number][] = [];
    this.printings.forEach((p, i) => {
      const key = this.nameKeys[i];
      if (key.startsWith(q)) starts.push(p);
      else if (key.includes(q)) contains.push(p);
      else {
        const score = this.describes(i, q, versions, words);
        if (score) described.push([p, score]);
      }
    });
    described.sort((x, y) => y[1] - x[1]);
    return [...starts, ...contains, ...described.map(([p]) => p)].slice(0, limit);
  }

  private searchWords: string[][] | null = null;

  /** 0 si alguna palabra no está; si no, más puntos cuanto más exacta es cada coincidencia. */
  private describes(i: number, query: string, versions: string[], words: string[]): number {
    this.searchWords ??= this.printings.map((p) => normalize(`${p.name} ${p.editionTitle} ${printingSagas(p).join(' ')}`).split(' '));
    const hay = this.searchWords[i];
    const p = this.printings[i];
    const title = normalize(p.editionTitle);
    if (!versions.every((v) => ` ${title} `.includes(v))) return 0;
    const number = normalize(p.number).replace(/^0+(?=.)/, '');
    const isNumber = (word: string) => !!number && word.replace(/^0+(?=.)/, '') === number;
    let score = (title === query ? 100 : 0) + versions.length * 3;
    for (const word of words) {
      if (/^\d+$/.test(word)) {
        // "espada sagrada 4" busca la #004, antes que las de Leyendas PB 4.0
        if (isNumber(word)) score += 4;
        else if (hay.includes(word)) score += 3;
        else return 0;
      } else if (hay.includes(word)) score += 3;
      else if (hay.some((w) => w.startsWith(word))) score += 2;
      else if (isNumber(word)) score += 1;
      else return 0;
    }
    return score;
  }

  /** Recibe las líneas de texto del OCR (de una o varias rotaciones) y devuelve candidatas. */
  match(lines: string[], limit = 5): Match[] {
    const text = lines.join('\n');
    const flat = ` ${normalize(text)} `;
    const ocrTokens = new Set(tokens(text));
    const collector = parseCollectorNumber(text);
    const organizedPlay = / juego organizado | limitada jo | torneo premier /.test(flat);

    const scores = new Map<number, number>();
    const numberHits = new Set<number>(); // ids de impresión
    for (const t of ocrTokens) {
      const list = this.index.get(t);
      const idf = this.idf.get(t);
      if (!list || !idf) continue;
      for (const i of list) scores.set(i, (scores.get(i) ?? 0) + idf);
    }

    if (collector) {
      const [num, total, variant] = collector;
      this.printings.forEach((p, i) => {
        const [n, letter] = this.numberParts[i];
        if (n !== num || (this.totals.get(p.id) ?? this.editionCount.get(p.editionId)) !== total) return;
        if (variant && letter && letter !== variant) return;
        scores.set(i, (scores.get(i) ?? 0) + 8);
        numberHits.add(this.printings[i].id);
      });
    }
    for (const code of prefixedNumbers(flat)) {
      for (const i of this.prefixed.get(code) ?? []) {
        scores.set(i, (scores.get(i) ?? 0) + 8);
        numberHits.add(this.printings[i].id);
      }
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
    if (organizedPlay) {
      // Solo la promo mejor puntuada: si no, "Novias de Drácula" también empujaría a Drácula JO.
      const jo = results.filter((r) => isOrganizedPlay(r.printing));
      const best = Math.max(...jo.map((r) => r.score));
      for (const r of jo) if (r.score === best) r.score += 8;
    }
    // Si el pie leído coincide con una impresión, las otras de la misma carta no pueden superarla
    // aunque cubran mejor el texto (p. ej. un reprint sin ambientación: Thor 202 vs 003 de Furia).
    capOthers(results, (p) => numberHits.has(p.id));
    // Las promos de JO no tienen número: las identifica la leyenda. Sin ella, gana la impresión común.
    capOthers(results, (p) => isOrganizedPlay(p) === organizedPlay);
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }
}
