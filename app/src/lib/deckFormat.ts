import { deckCount, deckKey, type DeckItem } from './deck';
import { normalize, type Banlist, type Format, type Printing } from './matcher';

export type CatalogRules = {
  reworks: Record<string, number[]>;
  sagasByCardKey: Map<string, Set<string>>;
};

export type DeckInput = {
  items: DeckItem[];
  race: string | null;
  initialGoldPrintingId: number | null;
};

export type DeckErrorCode =
  | 'missing_race'
  | 'invalid_race'
  | 'deck_size'
  | 'missing_initial_gold'
  | 'initial_gold_not_in_deck'
  | 'initial_gold_not_basic'
  | 'not_playable'
  | 'wrong_block'
  | 'obsolete_version'
  | 'wrong_race'
  | 'min_allies'
  | 'outside_pool'
  | 'banned'
  | 'too_many_copies';

export type DeckValidationError = {
  code: DeckErrorCode;
  message: string;
  cardKey?: string;
  printingId?: number;
};

export type DeckValidationResult = {
  legal: boolean;
  errors: DeckValidationError[];
  stats: {
    total: number;
    allies: number;
    initialGoldValid: boolean;
  };
};

/** Verdadero si la raza de la carta incluye `deckRace` (soporta multi-raza como "Caballero/Héroe" o "Campeón / Samurái"). */
export function raceMatches(printingRace: string, deckRace: string): boolean {
  const normCard = normalize(printingRace);
  const normDeck = normalize(deckRace);
  if (!normCard || !normDeck || normCard === 'sin raza') return false;
  if (normCard === normDeck) return true;
  return normCard.split(/[\s/]+/).includes(normDeck);
}

function isExtraAllowed(key: string, format: Format, banlist: Banlist | undefined, deckRace: string | null): boolean {
  const extra = banlist?.allowedExtra;
  if (!extra) return false;
  if (extra.global?.includes(key)) return true;
  if (deckRace) {
    if (extra.byRace?.[deckRace]?.includes(key)) return true;
    const saga = format.raceToSaga?.[deckRace];
    if (saga && extra.bySaga?.[saga]?.includes(key)) return true;
  }
  return false;
}

/** Límite efectivo de copias para una impresión según formato, Carta Única, Oro sin habilidad y banlist. */
export function maxCopiesForCard(
  printing: Printing,
  format: Format,
  banlist: Banlist | undefined,
  deckRace: string | null,
): number {
  const key = deckKey(printing);
  const globalBan = banlist?.limits?.[key];
  const raceBan = deckRace ? banlist?.byRace?.[deckRace]?.[key] : undefined;
  const banLimit =
    globalBan !== undefined && raceBan !== undefined
      ? Math.min(globalBan, raceBan)
      : (globalBan ?? raceBan);

  if (printing.basicGold) return banLimit ?? Infinity;

  const baseLimit = format.maxCopiesByType?.[printing.type] ?? format.defaultMaxCopies;
  const uniqueCap = printing.unique ? 1 : Infinity;
  return Math.min(baseLimit, uniqueCap, banLimit ?? Infinity);
}

/** Copias que todavía se pueden sumar de una carta, contando todas sus impresiones ya incluidas en el mazo. */
export function copiesLeft(
  printing: Printing,
  items: DeckItem[],
  format: Format,
  banlist: Banlist | undefined,
  deckRace: string | null,
): number {
  const key = deckKey(printing);
  let limit = maxCopiesForCard(printing, format, banlist, deckRace);
  if (printing.basicGold && limit === Infinity) return Infinity;
  let used = 0;
  // Mismo criterio que validateDeck: no cuentan Fichas, impresiones prohibidas ni Oros sin habilidad ilimitados.
  for (const i of items) {
    const p = i.printing;
    if (i.quantity <= 0 || deckKey(p) !== key || p.rarity === 'Ficha') continue;
    if (banlist?.bannedPrintings?.includes(p.id)) continue;
    const itemLimit = maxCopiesForCard(p, format, banlist, deckRace);
    if (p.basicGold && itemLimit === Infinity) continue;
    used += i.quantity;
    limit = Math.min(limit, itemLimit);
  }
  return Math.max(0, limit - used);
}

function isInEditionPool(
  printing: Printing,
  format: Format,
  banlist: Banlist | undefined,
  deckRace: string | null,
  rules: CatalogRules,
): boolean {
  if (printing.basicGold) return true;
  const key = deckKey(printing);
  if (isExtraAllowed(key, format, banlist, deckRace)) return true;
  const cardSagas = rules.sagasByCardKey.get(key);

  if (format.mode === 'racial-edicion') {
    const targetSaga = deckRace ? format.raceToSaga?.[deckRace] : undefined;
    if (!targetSaga) return false;
    return printing.saga === targetSaga || Boolean(cardSagas?.has(targetSaga));
  }

  // Racial Libre: cualquier edición habilitada del bloque (si una promo no tiene saga cargada, pasa por bloque).
  if (printing.saga) return format.allowedSagas.includes(printing.saga);
  if (cardSagas?.size) return [...cardSagas].some((s) => format.allowedSagas.includes(s));
  return true;
}

/** Indica si una impresión puntual puede entrar en el mazo (útil para filtrar el buscador de cartas). */
export function isPrintingLegalInFormat(
  printing: Printing,
  format: Format,
  banlist: Banlist | undefined,
  deckRace: string | null,
  rules: CatalogRules,
): boolean {
  if (!deckRace) {
    return format.races.some((r) => isPrintingLegalInFormat(printing, format, banlist, r, rules));
  }
  if (printing.rarity === 'Ficha') return false;
  if (printing.block !== format.block) return false;
  if (banlist?.bannedPrintings?.includes(printing.id)) return false;
  const key = deckKey(printing);
  if (format.reworksReplaceOriginal) {
    const activeReworks = rules.reworks[key];
    if (activeReworks?.length && !activeReworks.includes(printing.id)) return false;
  }
  if (printing.type === 'Aliado' && deckRace && !raceMatches(printing.race, deckRace)) return false;
  if (maxCopiesForCard(printing, format, banlist, deckRace) <= 0) return false;
  if (!isInEditionPool(printing, format, banlist, deckRace, rules)) return false;
  return true;
}

/** Valida un mazo contra un formato oficial y su banlist. Devuelve errores por regla y carta. */
export function validateDeck(
  deck: DeckInput,
  format: Format,
  banlist: Banlist | undefined,
  rules: CatalogRules,
): DeckValidationResult {
  const errors: DeckValidationError[] = [];
  const total = deckCount(deck.items);
  const validRace = Boolean(deck.race && format.races.includes(deck.race));

  if (!deck.race) {
    errors.push({ code: 'missing_race', message: 'Elegí una raza para validar el mazo.' });
  } else if (!validRace) {
    errors.push({ code: 'invalid_race', message: `La raza "${deck.race}" no pertenece a ${format.name}.` });
  }

  if (total !== format.deckSize) {
    errors.push({ code: 'deck_size', message: `El mazo tiene ${total} cartas (debe tener exactamente ${format.deckSize}).` });
  }

  let initialGoldValid = !format.initialGold.required;
  if (format.initialGold.required) {
    if (deck.initialGoldPrintingId == null) {
      errors.push({ code: 'missing_initial_gold', message: 'Elegí un Oro Inicial sin habilidad.' });
    } else {
      const goldItem = deck.items.find((i) => i.printing.id === deck.initialGoldPrintingId && i.quantity > 0);
      if (!goldItem) {
        errors.push({
          code: 'initial_gold_not_in_deck',
          message: 'El Oro Inicial elegido tiene que estar incluido en el mazo.',
          printingId: deck.initialGoldPrintingId,
        });
      } else if (format.initialGold.mustBeBasic && !goldItem.printing.basicGold) {
        errors.push({
          code: 'initial_gold_not_basic',
          message: `${goldItem.printing.name} no es un Oro sin habilidad.`,
          cardKey: deckKey(goldItem.printing),
          printingId: goldItem.printing.id,
        });
      } else {
        initialGoldValid = true;
      }
    }
  }

  let allies = 0;
  const byCard = new Map<string, { name: string; quantity: number; limit: number }>();

  for (const item of deck.items) {
    if (item.quantity <= 0) continue;
    const p = item.printing;
    const key = deckKey(p);

    if (p.rarity === 'Ficha') {
      errors.push({ code: 'not_playable', message: `${p.name} es una Ficha y no puede ir en el mazo.`, cardKey: key, printingId: p.id });
      continue;
    }
    if (p.block !== format.block) {
      errors.push({ code: 'wrong_block', message: `${p.name} no pertenece a ${format.block}.`, cardKey: key, printingId: p.id });
      continue;
    }
    if (banlist?.bannedPrintings?.includes(p.id)) {
      errors.push({
        code: 'banned',
        message: `${p.name} (${p.editionTitle}) está prohibida en ${format.name}.`,
        cardKey: key,
        printingId: p.id,
      });
      continue;
    }
    if (format.reworksReplaceOriginal) {
      const activeReworks = rules.reworks[key];
      if (activeReworks?.length && !activeReworks.includes(p.id)) {
        errors.push({
          code: 'obsolete_version',
          message: `${p.name} tiene rework vigente; la versión anterior quedó obsoleta.`,
          cardKey: key,
          printingId: p.id,
        });
      }
    }
    if (p.type === 'Aliado') {
      if (validRace && deck.race) {
        if (raceMatches(p.race, deck.race)) allies += item.quantity;
        else {
          errors.push({
            code: 'wrong_race',
            message: `${p.name} (${p.race || 'Sin Raza'}) no es de raza ${deck.race}.`,
            cardKey: key,
            printingId: p.id,
          });
        }
      }
    }
    if (validRace && !isInEditionPool(p, format, banlist, deck.race, rules)) {
      const target = format.mode === 'racial-edicion' && deck.race ? format.raceToSaga?.[deck.race] : format.name;
      errors.push({
        code: 'outside_pool',
        message: `${p.name} no pertenece al pool de ${target}.`,
        cardKey: key,
        printingId: p.id,
      });
    }

    const limit = maxCopiesForCard(p, format, banlist, validRace ? deck.race : null);
    if (p.basicGold && limit === Infinity) continue;
    const prev = byCard.get(key);
    byCard.set(key, {
      name: p.name,
      quantity: (prev?.quantity ?? 0) + item.quantity,
      limit: prev ? Math.min(prev.limit, limit) : limit,
    });
  }

  if (validRace && allies < format.minAllies) {
    errors.push({
      code: 'min_allies',
      message: `El mazo tiene ${allies} Aliados de raza ${deck.race} (mínimo ${format.minAllies}).`,
    });
  }

  for (const [key, info] of byCard) {
    if (info.limit <= 0) {
      errors.push({ code: 'banned', message: `${info.name} está prohibida en ${format.name}.`, cardKey: key });
    } else if (info.quantity > info.limit) {
      errors.push({
        code: 'too_many_copies',
        message: `${info.name}: llevás ${info.quantity} copias (máximo ${info.limit}).`,
        cardKey: key,
      });
    }
  }

  return {
    legal: errors.length === 0,
    errors,
    stats: { total, allies, initialGoldValid },
  };
}

/** Oros sin habilidad presentes en el mazo, para ofrecer en el selector de Oro Inicial. */
export function basicGoldsInDeck(items: DeckItem[]): Printing[] {
  const seen = new Set<number>();
  const out: Printing[] = [];
  for (const item of items) {
    if (item.printing.basicGold && !seen.has(item.printing.id)) {
      seen.add(item.printing.id);
      out.push(item.printing);
    }
  }
  return out;
}

/** Errores de validación asociados a una fila concreta del mazo. */
export function errorsForItem(printing: Printing, errors: DeckValidationError[]): string[] {
  const key = deckKey(printing);
  return errors
    .filter((e) => {
      if (e.printingId != null) return e.printingId === printing.id;
      if (printing.basicGold && e.code === 'too_many_copies') return false;
      return e.cardKey === key;
    })
    .map((e) => e.message);
}

/** Calcula el patch de formato al cambiar el formato activo, limpiando raza/Oro si dejan de aplicar. */
export function nextFormatPatch(
  current: { race: string | null; initial_gold_printing_id: number | null },
  nextFormatId: string | null,
  formats: Format[],
): { format_id: string | null; race: string | null; initial_gold_printing_id: number | null } {
  if (!nextFormatId) {
    return { format_id: null, race: null, initial_gold_printing_id: null };
  }
  const format = formats.find((f) => f.id === nextFormatId);
  const keepRace = format && current.race && format.races.includes(current.race) ? current.race : null;
  return {
    format_id: nextFormatId,
    race: keepRace,
    initial_gold_printing_id: current.initial_gold_printing_id,
  };
}

const SHORT_FORMAT_NAMES: Record<string, string> = {
  'pb-racial-edicion': 'PB Edición',
  'pb-racial-libre': 'PB Libre',
  'pe-racial-edicion': 'PE Edición',
  'pe-racial-libre': 'PE Libre',
};

/** Etiqueta corta de un formato para chips, tarjetas y nombres sugeridos. */
export function shortFormatName(format: Pick<Format, 'id' | 'name'>): string {
  return SHORT_FORMAT_NAMES[format.id] ?? format.name;
}

/** Nombre por defecto al crear un mazo desde el flujo Formato → Raza. */
export function defaultDeckName(format: Pick<Format, 'id' | 'name'> | null, race: string | null): string {
  if (race && format) return `${race} · ${shortFormatName(format)}`;
  if (format) return shortFormatName(format);
  return 'Mazo nuevo';
}

const POOL_TYPE_ORDER = ['Aliado', 'Talismán', 'Arma', 'Tótem', 'Oro'];

function poolTypeRank(type: string): number {
  const i = POOL_TYPE_ORDER.indexOf(type);
  return i === -1 ? POOL_TYPE_ORDER.length : i;
}

/** Impresiones legales para construir un mazo de un formato y raza dados, ordenadas por tipo, coste y nombre. */
export function legalPoolPrintings(
  printings: Printing[],
  format: Format,
  banlist: Banlist | undefined,
  deckRace: string | null,
  rules: CatalogRules,
): Printing[] {
  return printings
    .filter((p) => isPrintingLegalInFormat(p, format, banlist, deckRace, rules))
    .sort((a, b) => {
      const tr = poolTypeRank(a.type) - poolTypeRank(b.type);
      if (tr !== 0) return tr;
      const ca = a.cost ?? 99;
      const cb = b.cost ?? 99;
      if (ca !== cb) return ca - cb;
      return a.name.localeCompare(b.name, 'es');
    });
}

export type PoolFilterOptions = {
  type?: string | null;
  query?: string;
  ownedOnly?: boolean;
  haveByKey?: Map<string, number>;
};

/** Filtra un pool de cartas legales por tipo, texto (nombre/edición/número) y opcionalmente solo las que tenés. */
export function filterPoolPrintings(pool: Printing[], opts: PoolFilterOptions): Printing[] {
  const raw = opts.query ?? '';
  const versions = (raw.match(/\d+\.\d+|\b\d,\d\b/g) ?? []).map((v) => ` ${normalize(v)} `);
  const tokens = normalize(raw.replace(/\d+\.\d+|\b\d,\d\b/g, ' '))
    .split(' ')
    .filter(Boolean);
  return pool.filter((p) => {
    if (opts.type && p.type !== opts.type) return false;
    if (opts.ownedOnly && !(opts.haveByKey?.get(deckKey(p)) ?? 0)) return false;
    if (versions.length) {
      const title = ` ${normalize(p.editionTitle)} `;
      if (!versions.every((v) => title.includes(v))) return false;
    }
    if (tokens.length) {
      const haystack = normalize(`${p.name} ${p.editionTitle} ${p.number}`);
      if (!tokens.every((t) => haystack.includes(t))) return false;
    }
    return true;
  });
}
