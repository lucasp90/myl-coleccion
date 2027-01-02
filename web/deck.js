// Mazos: misma lógica que app/src/lib/deck.ts, sobre las impresiones de catalog.js
// ({ name, number, type, rarity, edition: { title, block } }).

export const DECK_SIZE = 50;

export const normalize = (text) =>
  text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim();
export const cardKey = (name) => normalize(name).replace(/ carta texturizada$/, '');

/** Misma carta para el mazo: mismo bloque y mismo nombre, en cualquier producto (todavía sin distinguir reworks). */
export const deckKey = (p) => `${p.edition?.block ?? ''}|${cardKey(p.name)}`;

/** Edición y número; las de Juego Organizado sin número se distinguen por la frecuencia. */
export const printingRef = (p) => (p.number ? `${p.edition.title} #${p.number}` : [p.edition.title, p.rarity].filter(Boolean).join(' · '));

/** Copias de la carta que ya lleva el mazo, en cualquier versión: "2 en el mazo (1 de esta versión)". `null` si no está. */
export function inDeckLabel(p, items) {
  const key = deckKey(p);
  let total = 0;
  let same = 0;
  for (const i of items) {
    if (deckKey(i.p) !== key) continue;
    total += i.quantity;
    if (i.p.id === p.id) same += i.quantity;
  }
  if (!total) return null;
  return same === total ? `${total} en el mazo` : `${total} en el mazo (${same} de esta versión)`;
}

export const deckCount = (items) => items.reduce((n, i) => n + i.quantity, 0);

/**
 * Por carta del mazo (`deckKey`): copias que pide, las que tengo sin ofrecer, las ofrecidas y las que faltan.
 * `items`: [{ p, quantity }]; `owned`: [{ p, quantity, for_trade }].
 */
export function deckStatus(items, owned) {
  const status = new Map();
  for (const i of items) {
    const key = deckKey(i.p);
    const s = status.get(key) ?? { need: 0, have: 0, offered: 0, missing: 0 };
    s.need += i.quantity;
    status.set(key, s);
  }
  for (const r of owned) {
    const s = status.get(deckKey(r.p));
    if (!s) continue;
    const offered = Math.min(r.quantity, Math.max(0, r.for_trade ?? 0));
    s.have += r.quantity - offered;
    s.offered += offered;
  }
  for (const s of status.values()) s.missing = Math.max(0, s.need - s.have);
  return status;
}

export const deckMissing = (status) => [...status.values()].reduce((n, s) => n + s.missing, 0);

export function statusLabel(s) {
  const offered = s.offered ? ` · ${s.offered} ${s.offered === 1 ? 'ofrecida' : 'ofrecidas'}` : '';
  if (!s.missing) return `✓ Tenés ${s.have}${offered}`;
  return `${s.missing === 1 ? 'Falta 1' : `Faltan ${s.missing}`}${offered}`;
}

const TYPE_ORDER = ['Oro', 'Aliado', 'Talismán', 'Arma', 'Tótem', 'Monumento'];

export function groupByType(items) {
  const groups = new Map();
  for (const i of items) {
    const type = i.p.type || 'Otras';
    groups.set(type, [...(groups.get(type) ?? []), i]);
  }
  const rank = (t) => (TYPE_ORDER.includes(t) ? TYPE_ORDER.indexOf(t) : TYPE_ORDER.length);
  return [...groups]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'es'))
    .map(([type, list]) => ({ type, items: [...list].sort((a, b) => a.p.name.localeCompare(b.p.name, 'es')), count: deckCount(list) }));
}

export const COST_BUCKETS = ['0', '1', '2', '3', '4', '5', '6+'];

/** Curva de coste del mazo: copias por coste, sin el Oro. Las cartas sin coste cargado van aparte en `noCost`. */
export function costCurve(items) {
  const counts = COST_BUCKETS.map(() => 0);
  let noCost = 0;
  for (const i of items) {
    if (i.p.type === 'Oro') continue;
    if (i.p.cost == null) noCost += i.quantity;
    else counts[Math.min(Math.max(0, i.p.cost), COST_BUCKETS.length - 1)] += i.quantity;
  }
  return { buckets: COST_BUCKETS.map((label, n) => ({ label, count: counts[n] })), noCost };
}

export const typeCounts = (items) => groupByType(items).map((g) => ({ type: g.type, count: g.count }));

/** La portada elegida, solo si la carta sigue en el mazo; si no, se muestra el dorso. */
export const deckCover = (coverId, items) => (coverId && items.find((i) => i.p.id === coverId)?.p) || null;

export function deckText(name, items) {
  const lines = [`*${name}* · ${deckCount(items)}/${DECK_SIZE} cartas`];
  for (const g of groupByType(items)) {
    lines.push('', `*${g.type}* (${g.count})`);
    for (const i of g.items) lines.push(`• ${i.quantity}x ${i.p.name} (${printingRef(i.p)})`);
  }
  return lines.join('\n');
}

const looseRef = (ref) => normalize(ref).replace(/\b0+(\d)/g, '$1');

/**
 * La impresión de la referencia "Edición #N": exacta, después sin importar mayúsculas ni ceros y, si el número
 * no está, alguna de esa edición (la de título más largo, así "Espada Sagrada Aniversario" no cae en "Espada Sagrada").
 */
function byRef(same, ref) {
  const want = looseRef(ref);
  return same.find((x) => printingRef(x) === ref.trim())
    || same.find((x) => looseRef(printingRef(x)) === want)
    || same.filter((x) => want.startsWith(normalize(x.edition.title)))
      .sort((a, b) => b.edition.title.length - a.edition.title.length)[0];
}

/** Impresiones cuyo nombre empieza con o contiene el texto, primero las que empiezan. */
export function searchPrintings(printings, query, limit = 40) {
  const q = normalize(query);
  if (q.length < 2) return [];
  const starts = [];
  const contains = [];
  for (const p of printings) {
    const key = normalize(p.name);
    if (key.startsWith(q)) starts.push(p);
    else if (key.includes(q) || normalize(`${p.edition.title} ${p.number}`).includes(q)) contains.push(p);
  }
  return [...starts, ...contains].slice(0, limit);
}

/**
 * Lee una lista pegada, una carta por línea: "3 Anubis", "3x Anubis", "Anubis x3", "Anubis" (1 copia) o
 * "• 3x Anubis (Dominios de Ra #12)". Con edición y número usa esa impresión; si no, la primera con el nombre exacto.
 */
export function parseDeckList(text, printings) {
  const byKey = new Map();
  for (const p of printings) {
    const key = cardKey(p.name);
    byKey.set(key, [...(byKey.get(key) ?? []), p]);
  }
  const totals = new Map();
  const unknown = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s•·*\-–]+/, '').trim();
    if (!line || /^\*.*\*/.test(raw.trim()) || /\(\d+\)$/.test(line)) continue;
    // "47 Ronin" es una carta: primero se prueba la línea entera, después con la cantidad adelante o atrás.
    const lead = /^(\d+)\s*x?\s+(.+)$/i.exec(line);
    const trail = /^(.+?)\s+x\s*(\d+)$/i.exec(line);
    const readings = [[1, line]];
    if (lead) readings.push([Number(lead[1]), lead[2]]);
    if (trail) readings.push([Number(trail[2]), trail[1]]);
    let found;
    for (const [quantity, rest] of readings) {
      const ref = /^(.+?)\s*\((.+)\)$/.exec(rest);
      const name = ref ? ref[1] : rest;
      const same = byKey.get(cardKey(name)) ?? [];
      // Mismo nombre escrito igual primero: "X carta texturizada" elige la texturizada.
      const p = (ref && byRef(same, ref[2]))
        || same.find((x) => normalize(x.name) === normalize(name)) || same[0];
      if (p) {
        found = { p, quantity };
        break;
      }
    }
    if (!found || found.quantity <= 0) {
      unknown.push(raw.trim());
      continue;
    }
    const { p, quantity } = found;
    totals.set(p.id, { p, quantity: (totals.get(p.id)?.quantity ?? 0) + quantity });
  }
  return { items: [...totals.values()], unknown };
}
