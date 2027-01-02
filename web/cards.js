// Reglas para editar las cartas de mitos-y-leyendas-cards (data/). Sin DOM ni red, para poder testearlas.
import { matchesSaga, norm } from './catalog.js';

const FIELDS = ['id', 'number', 'name', 'type', 'race', 'rarity', 'saga', 'cost', 'damage', 'ability', 'flavour', 'total', 'image', 'key', 'hidden'];
export const EDITABLE = ['name', 'number', 'type', 'race', 'rarity', 'saga', 'cost', 'damage', 'ability', 'flavour', 'hidden'];

// La app espera texto en estos campos; `image: ''` significa "sin original".
const KEEP_EMPTY = ['number', 'ability', 'flavour', 'image'];
const isEmpty = (v) => v == null || v === '' || v === false;

/** Orden fijo y sin campos vacíos, así el diff de cada commit muestra solo lo que cambió. */
export function tidyCard(card) {
  return Object.fromEntries(FIELDS
    .filter((f) => (KEEP_EMPTY.includes(f) ? card[f] != null : !isEmpty(card[f])))
    .map((f) => [f, card[f]]));
}

/** Mismo formato que importar/datos.py: una fila por línea. */
export const serializeRows = (rows) => `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`;

/** Lo que cambió entre la carta que se mostró y el formulario. */
export function changedFields(before, after) {
  const same = (a, b) => (isEmpty(a) && isEmpty(b)) || a === b;
  return Object.fromEntries(EDITABLE.filter((f) => f in after && !same(before[f], after[f])).map((f) => [f, after[f]]));
}

export function cardErrors(card) {
  const errors = [];
  if (!card.name?.trim()) errors.push('Falta el nombre.');
  for (const [f, label] of [['cost', 'El coste'], ['damage', 'La fuerza']]) {
    if (card[f] != null && !(Number.isInteger(card[f]) && card[f] >= 0)) errors.push(`${label} tiene que ser un número entero.`);
  }
  return errors;
}

const fileOf = (card) => card.key ?? card.number;

/** Nombre nuevo en cada subida: jsDelivr y el navegador guardan por días la imagen del nombre anterior. */
export const uploadKey = (id, now = Date.now()) => `u${id}-${now.toString(36)}`;

/** Aplica `changes` a la carta `id`. Devuelve filas nuevas; no toca las demás cartas. */
export function editCard(rows, id, changes, imageKey = null) {
  const current = rows.find((c) => c.id === id);
  if (!current) throw new Error('La carta ya no está en ese producto. Recargá la página.');
  const next = { ...current, ...changes };
  // La imagen se busca por número: al corregirlo hay que conservar la que ya tenía.
  if (next.number !== current.number) next.key = fileOf(current);
  if (imageKey) Object.assign(next, { key: imageKey, image: '' });
  // Al mostrar una oculta, otra carta puede haber tomado su archivo.
  if (current.hidden && !next.hidden && rows.some((c) => c !== current && !c.hidden && fileOf(c) === fileOf(next))) next.key = `p${id}`;
  return rows.map((c) => (c === current ? tidyCard(next) : c));
}

/** Los ids de las fuentes no llegan a 1500 millones; el máximo de la columna (int4) es 2147 millones. */
export function newCardId(used, random = Math.random) {
  let id;
  do id = 1_500_000_000 + Math.floor(random() * 600_000_000); while (used.has(id));
  return id;
}

export function addCard(rows, id, card, imageKey = null) {
  const number = card.number?.trim() ?? '';
  const repeated = rows.find((c) => !c.hidden && number && c.number === number && norm(c.name) === norm(card.name));
  if (repeated) throw new Error(`${repeated.name} #${number} ya está en ese producto.`);
  // Nunca el número: ese archivo puede ser de otra carta, o haber quedado de una imagen reemplazada.
  return [...rows, tidyCard({ ...card, id, number, image: '', key: imageKey ?? `p${id}` })];
}

export function addProduct(products, { title, block }) {
  if (!title?.trim()) throw new Error('Falta el nombre del producto.');
  if (products.some((p) => norm(p.title) === norm(title.trim()))) throw new Error('Ya hay un producto con ese nombre.');
  const id = Math.max(9999, ...products.map((p) => p.id)) + 1;
  return { id, products: [...products, { id, title: title.trim(), block }] };
}

export function filterCards(cards, { q = '', block = '', saga = '', product = '', type = '', status = '' }, files = null) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  return cards.filter((p) =>
    (status === 'ocultas' ? p.hidden : !p.hidden) &&
    (status !== 'sin-imagen' || (files && !files.has(p.file))) &&
    (!block || p.edition.block === block) && matchesSaga(p, saga) &&
    (!product || p.edition.id === Number(product)) && (!type || p.type === type) &&
    words.every((w) => norm(`${p.name} ${p.number}`).includes(w)));
}
