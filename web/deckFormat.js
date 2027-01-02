// Validador de formatos y banlists para la web: misma lógica que app/src/lib/deckFormat.ts.
import { deckCount, deckKey, normalize } from './deck.js';

/** Verdadero si la raza de la carta incluye `deckRace` (soporta multi-raza como "Caballero/Héroe" o "Campeón / Samurái"). */
export function raceMatches(printingRace, deckRace) {
  const normCard = normalize(printingRace ?? '');
  const normDeck = normalize(deckRace ?? '');
  if (!normCard || !normDeck || normCard === 'sin raza') return false;
  if (normCard === normDeck) return true;
  return normCard.split(/[\s/]+/).includes(normDeck);
}

function isExtraAllowed(key, format, banlist, deckRace) {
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
export function maxCopiesForCard(p, format, banlist, deckRace) {
  const key = deckKey(p);
  const globalBan = banlist?.limits?.[key];
  const raceBan = deckRace ? banlist?.byRace?.[deckRace]?.[key] : undefined;
  const banLimit =
    globalBan !== undefined && raceBan !== undefined ? Math.min(globalBan, raceBan) : (globalBan ?? raceBan);

  if (p.basicGold) return banLimit ?? Infinity;

  const baseLimit = format.maxCopiesByType?.[p.type] ?? format.defaultMaxCopies;
  const uniqueCap = p.unique ? 1 : Infinity;
  return Math.min(baseLimit, uniqueCap, banLimit ?? Infinity);
}

/** Copias que todavía se pueden sumar de una carta, contando todas sus impresiones ya incluidas en el mazo. */
export function copiesLeft(p, items, format, banlist, deckRace) {
  const key = deckKey(p);
  let limit = maxCopiesForCard(p, format, banlist, deckRace);
  if (p.basicGold && limit === Infinity) return Infinity;
  let used = 0;
  // Mismo criterio que validateDeck: no cuentan Fichas, impresiones prohibidas ni Oros sin habilidad ilimitados.
  for (const i of items) {
    if (i.quantity <= 0 || deckKey(i.p) !== key || i.p.rarity === 'Ficha') continue;
    if (banlist?.bannedPrintings?.includes(i.p.id)) continue;
    const itemLimit = maxCopiesForCard(i.p, format, banlist, deckRace);
    if (i.p.basicGold && itemLimit === Infinity) continue;
    used += i.quantity;
    limit = Math.min(limit, itemLimit);
  }
  return Math.max(0, limit - used);
}

function isInEditionPool(p, format, banlist, deckRace, rules) {
  if (p.basicGold) return true;
  const key = deckKey(p);
  if (isExtraAllowed(key, format, banlist, deckRace)) return true;
  const cardSagas = rules.sagasByCardKey.get(key);

  if (format.mode === 'racial-edicion') {
    const targetSaga = deckRace ? format.raceToSaga?.[deckRace] : undefined;
    if (!targetSaga) return false;
    return p.saga === targetSaga || Boolean(cardSagas?.has(targetSaga));
  }

  if (p.saga) return format.allowedSagas.includes(p.saga);
  if (cardSagas?.size) return [...cardSagas].some((s) => format.allowedSagas.includes(s));
  return true;
}

/** Indica si una impresión puntual puede entrar en el mazo. */
export function isPrintingLegalInFormat(p, format, banlist, deckRace, rules) {
  if (!deckRace) {
    return format.races.some((r) => isPrintingLegalInFormat(p, format, banlist, r, rules));
  }
  if (p.rarity === 'Ficha') return false;
  if (p.edition?.block !== format.block) return false;
  if (banlist?.bannedPrintings?.includes(p.id)) return false;
  const key = deckKey(p);
  if (format.reworksReplaceOriginal) {
    const activeReworks = rules.reworks[key];
    if (activeReworks?.length && !activeReworks.includes(p.id)) return false;
  }
  if (p.type === 'Aliado' && deckRace && !raceMatches(p.race, deckRace)) return false;
  if (maxCopiesForCard(p, format, banlist, deckRace) <= 0) return false;
  if (!isInEditionPool(p, format, banlist, deckRace, rules)) return false;
  return true;
}

/**
 * Valida un mazo contra un formato oficial y su banlist.
 * `deck`: { items: [{ p, quantity }], race, initialGoldPrintingId }.
 */
export function validateDeck(deck, format, banlist, rules) {
  const errors = [];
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
      const goldItem = deck.items.find((i) => i.p.id === deck.initialGoldPrintingId && i.quantity > 0);
      if (!goldItem) {
        errors.push({
          code: 'initial_gold_not_in_deck',
          message: 'El Oro Inicial elegido tiene que estar incluido en el mazo.',
          printingId: deck.initialGoldPrintingId,
        });
      } else if (format.initialGold.mustBeBasic && !goldItem.p.basicGold) {
        errors.push({
          code: 'initial_gold_not_basic',
          message: `${goldItem.p.name} no es un Oro sin habilidad.`,
          cardKey: deckKey(goldItem.p),
          printingId: goldItem.p.id,
        });
      } else {
        initialGoldValid = true;
      }
    }
  }

  let allies = 0;
  const byCard = new Map();

  for (const item of deck.items) {
    if (item.quantity <= 0) continue;
    const p = item.p;
    const key = deckKey(p);

    if (p.rarity === 'Ficha') {
      errors.push({ code: 'not_playable', message: `${p.name} es una Ficha y no puede ir en el mazo.`, cardKey: key, printingId: p.id });
      continue;
    }
    if (p.edition?.block !== format.block) {
      errors.push({ code: 'wrong_block', message: `${p.name} no pertenece a ${format.block}.`, cardKey: key, printingId: p.id });
      continue;
    }
    if (banlist?.bannedPrintings?.includes(p.id)) {
      errors.push({
        code: 'banned',
        message: `${p.name} (${p.edition?.title ?? ''}) está prohibida en ${format.name}.`,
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
export function basicGoldsInDeck(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (item.p.basicGold && !seen.has(item.p.id)) {
      seen.add(item.p.id);
      out.push(item.p);
    }
  }
  return out;
}

/** Errores de validación asociados a una fila concreta del mazo. */
export function errorsForItem(p, errors) {
  const key = deckKey(p);
  return errors
    .filter((e) => {
      if (e.printingId != null) return e.printingId === p.id;
      if (p.basicGold && e.code === 'too_many_copies') return false;
      return e.cardKey === key;
    })
    .map((e) => e.message);
}

/** Calcula el patch de formato al cambiar el formato activo, limpiando raza/Oro si dejan de aplicar. */
export function nextFormatPatch(current, nextFormatId, formats) {
  if (!nextFormatId) {
    return { format_id: null, race: null, initial_gold_printing_id: null };
  }
  const format = formats.find((f) => f.id === nextFormatId);
  const keepRace = format && current.race && format.races.includes(current.race) ? current.race : null;
  return {
    format_id: nextFormatId,
    race: keepRace,
    initial_gold_printing_id: current.initial_gold_printing_id ?? null,
  };
}

const SHORT_FORMAT_NAMES = {
  'pb-racial-edicion': 'PB Edición',
  'pb-racial-libre': 'PB Libre',
  'pe-racial-edicion': 'PE Edición',
  'pe-racial-libre': 'PE Libre',
};

/** Etiqueta corta de un formato para tarjetas y nombres sugeridos. */
export function shortFormatName(format) {
  return SHORT_FORMAT_NAMES[format.id] ?? format.name;
}

/** Nombre por defecto al crear un mazo desde el flujo Formato → Raza. */
export function defaultDeckName(format, race) {
  if (race && format) return `${race} · ${shortFormatName(format)}`;
  if (format) return shortFormatName(format);
  return 'Mazo nuevo';
}

const POOL_TYPE_ORDER = ['Aliado', 'Talismán', 'Arma', 'Tótem', 'Oro'];

function poolTypeRank(type) {
  const i = POOL_TYPE_ORDER.indexOf(type);
  return i === -1 ? POOL_TYPE_ORDER.length : i;
}

/** Impresiones legales para construir un mazo de un formato y raza dados, ordenadas por tipo, coste y nombre. */
export function legalPoolPrintings(printings, format, banlist, deckRace, rules) {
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

/** Filtra un pool de cartas legales por tipo, texto (nombre/edición/número) y opcionalmente solo las que tenés. */
export function filterPoolPrintings(pool, opts = {}) {
  const raw = opts.query ?? '';
  const versions = (raw.match(/\d+\.\d+|\b\d,\d\b/g) ?? []).map((v) => ` ${normalize(v)} `);
  const tokens = normalize(raw.replace(/\d+\.\d+|\b\d,\d\b/g, ' '))
    .split(' ')
    .filter(Boolean);
  return pool.filter((p) => {
    if (opts.type && p.type !== opts.type) return false;
    if (opts.ownedOnly && !(opts.haveByKey?.get(deckKey(p)) ?? 0)) return false;
    if (versions.length) {
      const title = ` ${normalize(p.edition?.title ?? '')} `;
      if (!versions.every((v) => title.includes(v))) return false;
    }
    if (tokens.length) {
      const haystack = normalize(`${p.name} ${p.edition?.title ?? ''} ${p.number ?? ''}`);
      if (!tokens.every((t) => haystack.includes(t))) return false;
    }
    return true;
  });
}
