import { cardImage, expandCatalog, fetchCatalog } from './catalog.js';
import {
  addCard, addProduct, cardErrors, changedFields, editCard, EDITABLE, filterCards, newCardId, serializeRows, uploadKey,
} from './cards.js';
import { createRepo } from './github.js';

const REPO = 'lucasp90/mitos-y-leyendas-cards';
const TOKEN_KEY = 'myl-github-token';
const PER_PAGE = 60;
const FILTERS = ['q', 'block', 'saga', 'product', 'type', 'status'];
const $ = (s) => document.querySelector(s);
const form = $('#form');
const state = { catalog: null, files: null, shown: PER_PAGE, card: null, original: null, image: null, converting: null, saving: false };

const token = () => localStorage.getItem(TOKEN_KEY);
const repo = () => createRepo(REPO, token());
const cardsPath = (product) => `data/cartas/${product}.json`;

function fillSelect(sel, values) {
  sel.append(...values.map((v) => (Array.isArray(v) ? new Option(v[1], v[0]) : new Option(v, v))));
}

const byName = (a, b) => a.localeCompare(b, 'es');
const products = () => [...state.catalog.editions.values()].sort((a, b) => byName(a.title, b.title)).map((e) => [e.id, e.title]);

function fillProducts() {
  const selected = $('#product').value;
  $('#product').length = 1;
  fillSelect($('#product'), products());
  $('#product').value = selected;
  $('#f-product').replaceChildren();
  fillSelect($('#f-product'), [...products(), ['new', 'Producto nuevo…']]);
}

function currentFilters() {
  return Object.fromEntries(FILTERS.map((f) => [f, $(`#${f}`).value]));
}

function render() {
  const found = filterCards([...state.catalog.printings.values()], currentFilters(), state.files);
  $('#stats').textContent = `${found.length.toLocaleString('es-AR')} cartas`;
  $('#cards').replaceChildren(...found.slice(0, state.shown).map(tile));
  if (!found.length) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent = 'No hay cartas con esos filtros.';
    $('#cards').append(li);
  }
  $('#more').hidden = found.length <= state.shown;
}

function picture(p) {
  if (!p.localImage) return cardImage(p);
  const img = document.createElement('img');
  img.src = p.localImage;
  img.alt = p.name;
  return img;
}

function tile(p) {
  const li = document.createElement('li');
  const button = document.createElement('button');
  const cover = document.createElement('span');
  cover.className = 'deck-cover';
  cover.append(picture(p));
  const name = document.createElement('b');
  name.textContent = p.name;
  const detail = document.createElement('span');
  detail.className = 'muted';
  detail.textContent = `${p.edition.title}${p.number ? ` #${p.number}` : ''}`;
  button.append(cover, name, detail);
  button.onclick = () => openEditor(p);
  li.append(button);
  return li;
}

function applyFilters() {
  state.shown = PER_PAGE;
  render();
}

async function loadFiles() {
  if (state.files) return;
  $('#stats').textContent = 'Buscando cartas sin imagen…';
  const files = await repo().listFiles('webp');
  state.files = new Set(files.map((f) => f.replace(/\.webp$/, '')));
}

function showError(sel, message) {
  $(sel).textContent = message ?? '';
  $(sel).hidden = !message;
}

function setForm(card) {
  for (const f of EDITABLE) {
    const input = form.elements[f];
    if (input.type === 'checkbox') input.checked = Boolean(card[f]);
    else input.value = card[f] ?? '';
  }
}

function readForm() {
  const card = {};
  for (const f of EDITABLE) {
    const input = form.elements[f];
    if (input.type === 'checkbox') card[f] = input.checked;
    else if (input.type === 'number') card[f] = input.value === '' ? null : Number(input.value);
    else card[f] = input.value.trim();
    // Un número mal escrito llega vacío: que no borre el valor en silencio.
    if (input.validity.badInput) card[f] = NaN;
  }
  return card;
}

function setPreview(node) {
  $('#preview').replaceChildren(...(node ? [node] : []));
}

function syncNewProduct() {
  const isNew = !state.card && $('#f-product').value === 'new';
  document.querySelectorAll('[data-new-product]').forEach((el) => { el.hidden = !isNew; });
}

function setBusy(busy, label = 'Guardar') {
  state.saving = busy;
  $('#save').disabled = busy;
  $('#file').disabled = busy;
  $('#cancel').disabled = busy;
  $('#save').textContent = label;
}

async function openEditor(p) {
  state.card = p;
  state.image = null;
  state.converting = null;
  state.original = p ?? {};
  $('#file').value = '';
  showError('#form-error');
  document.querySelectorAll('[data-new]').forEach((el) => { el.hidden = Boolean(p); });
  $('#editor-title').textContent = p ? `${p.edition.title}${p.number ? ` #${p.number}` : ''}` : 'Carta nueva';
  if (!p && $('#product').value) $('#f-product').value = $('#product').value;
  syncNewProduct();
  setForm(state.original);
  setPreview(p && picture(p));
  setBusy(false);
  $('#editor').showModal();
  if (!p || !token()) return;
  // El catálogo publicado puede tener unos minutos de atraso: se edita sobre lo último.
  setBusy(true, 'Cargando…');
  $('#cancel').disabled = false;
  try {
    const fresh = (await repo().readJson(cardsPath(p.edition.id))).find((c) => c.id === p.id);
    if (state.card !== p || !$('#editor').open) return;
    if (!fresh) throw new Error('La carta ya no está en ese producto. Recargá la página.');
    const typed = changedFields(state.original, readForm());
    state.original = fresh;
    setForm({ ...fresh, ...typed });
    setBusy(false);
  } catch (e) {
    if (state.card !== p) return;
    showError('#form-error', e.message);
    setBusy(false);
  }
}

/** WebP de 360 px de ancho, igual que las del espejo. */
async function toWebp(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('No se pudo leer esa imagen.'); });
  const width = Math.min(360, bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round((bitmap.height * width) / bitmap.width);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.75));
  if (blob?.type !== 'image/webp') throw new Error('Este navegador no puede guardar WebP. Usá Chrome o Firefox.');
  return blob;
}

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function pickImage() {
  const file = $('#file').files[0];
  if (!file) return;
  showError('#form-error');
  const converting = toWebp(file);
  state.converting = converting;
  try {
    const image = await converting;
    // Se eligió otra imagen o se abrió otra carta mientras tanto.
    if (state.converting !== converting) return;
    state.image = image;
    const img = document.createElement('img');
    img.src = URL.createObjectURL(state.image);
    img.alt = 'Imagen nueva';
    setPreview(img);
  } catch (e) {
    if (state.converting !== converting) return;
    state.converting = null;
    $('#file').value = '';
    showError('#form-error', e.message);
  }
}

/** Pasa lo guardado a la lista, sin esperar a que se regenere el catálogo. */
function updateLocal(product, card, image) {
  const edition = state.catalog.editions.get(product.id) ?? { ...product, order: state.catalog.editions.size };
  state.catalog.editions.set(edition.id, edition);
  const file = `${edition.id}/${card.key ?? card.number}`;
  const old = state.catalog.printings.get(card.id);
  const mirror = (base) => `${base}/webp/${file}.webp`;
  state.catalog.printings.set(card.id, {
    ...Object.fromEntries(EDITABLE.map((f) => [f, card[f] ?? (['cost', 'damage'].includes(f) ? null : '')])),
    id: card.id, hidden: Boolean(card.hidden), edition, file,
    image: card.image ?? old?.image ?? '',
    thumb: mirror('https://cdn.jsdelivr.net/gh/lucasp90/mitos-y-leyendas-cards@main'),
    thumbRaw: mirror('https://raw.githubusercontent.com/lucasp90/mitos-y-leyendas-cards/main'),
    localImage: image ? URL.createObjectURL(image) : old?.localImage,
  });
  if (image) state.files?.add(file);
}

async function save(event) {
  event.preventDefault();
  if (state.saving) return;
  const values = readForm();
  const errors = cardErrors(values);
  if (errors.length) return showError('#form-error', errors.join(' '));
  if (!token()) return openToken();
  if (state.converting) {
    setBusy(true, 'Preparando imagen…');
    const image = await state.converting.catch(() => null);
    setBusy(false);
    if (!image) return; // pickImage ya mostró el error.
    state.image = image;
  }
  const { card, image, original } = state;
  const changes = card ? changedFields(original, values) : values;
  if (card && !Object.keys(changes).length && !image) return $('#editor').close();

  showError('#form-error');
  setBusy(true, 'Guardando…');
  try {
    const gh = repo();
    const id = card?.id ?? newCardId(state.catalog.printings);
    const imageKey = image && uploadKey(id);
    const sha = image && await gh.uploadBlob(await toBase64(image));
    let product, saved;
    await gh.commit(`${card ? 'Editar' : 'Agregar'} ${values.name}${values.number ? ` #${values.number}` : ''}`, async (read) => {
      const files = [];
      let rows;
      if (!card && $('#f-product').value === 'new') {
        const added = addProduct(await read('data/productos.json'), { title: $('#f-product-title').value, block: $('#f-product-block').value });
        product = added.products.at(-1);
        files.push({ path: 'data/productos.json', content: serializeRows(added.products) });
        rows = [];
      } else {
        product = card?.edition ?? state.catalog.editions.get(Number($('#f-product').value));
        // Un producto sin cartas todavía no tiene archivo.
        rows = await read(cardsPath(product.id)).catch((e) => { if (!card && e.status === 404) return []; throw e; });
      }
      rows = card ? editCard(rows, id, changes, imageKey) : addCard(rows, id, values, imageKey);
      saved = rows.find((c) => c.id === id);
      files.push({ path: cardsPath(product.id), content: serializeRows(rows) });
      if (sha) files.push({ path: `webp/${product.id}/${imageKey}.webp`, sha });
      return files;
    });
    updateLocal(product, saved, image);
    fillProducts();
    $('#editor').close();
    render();
    $('#stats').textContent = `Guardada: ${saved.name}. Las webs la muestran en unos minutos; la app, con el próximo APK.`;
  } catch (e) {
    showError('#form-error', e.message);
  } finally {
    setBusy(false);
  }
}

function openToken() {
  showError('#token-error');
  $('#token').value = '';
  $('#token-forget').hidden = !token();
  $('#token-dialog').showModal();
}

function renderConnection() {
  $('#connect').textContent = token() ? 'GitHub conectado' : 'Conectar GitHub para editar';
}

async function connect(event) {
  event.preventDefault();
  const value = $('#token').value.trim();
  if (!value) return;
  try {
    await createRepo(REPO, value).readJson('data/productos.json');
    localStorage.setItem(TOKEN_KEY, value);
    renderConnection();
    $('#token-dialog').close();
  } catch (e) {
    showError('#token-error', e.message);
  }
}

function bind() {
  let timer;
  $('#q').addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(applyFilters, 200);
  });
  for (const f of ['block', 'saga', 'product', 'type']) $(`#${f}`).addEventListener('change', applyFilters);
  $('#status').addEventListener('change', async () => {
    try {
      if ($('#status').value === 'sin-imagen') await loadFiles();
      applyFilters();
    } catch (e) {
      $('#status').value = '';
      applyFilters();
      $('#stats').textContent = `No se pudo leer la lista de imágenes: ${e.message}`;
    }
  });
  $('#more').onclick = () => { state.shown += PER_PAGE; render(); };
  $('#new').onclick = () => openEditor(null);
  $('#f-product').addEventListener('change', syncNewProduct);
  $('#file').addEventListener('change', pickImage);
  $('#cancel').onclick = () => $('#editor').close();
  $('#editor').addEventListener('cancel', (e) => { if (state.saving && $('#cancel').disabled) e.preventDefault(); });
  form.addEventListener('submit', save);
  $('#connect').onclick = openToken;
  $('#token-form').addEventListener('submit', connect);
  $('#token-cancel').onclick = () => $('#token-dialog').close();
  $('#token-forget').onclick = () => {
    localStorage.removeItem(TOKEN_KEY);
    renderConnection();
    $('#token-dialog').close();
  };
}

async function main() {
  const raw = await fetchCatalog();
  state.catalog = expandCatalog(raw);
  const names = (dict) => [...new Set(Object.values(dict))].sort(byName);
  const sagas = Object.keys(raw.sagas);
  fillSelect($('#saga'), sagas);
  fillSelect($('#type'), names(raw.types));
  for (const [field, values] of [['type', names(raw.types)], ['race', names(raw.races)], ['rarity', names(raw.rarities)], ['saga', sagas]]) {
    fillSelect(form.elements[field], [['', '—'], ...values]);
  }
  fillProducts();
  renderConnection();
  bind();
  render();
}

main().catch((e) => {
  $('#stats').textContent = `Error: ${e.message}`;
  console.error(e);
});
