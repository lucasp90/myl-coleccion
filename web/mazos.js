import { config } from './config.js';
import { cardImage, loadCatalog } from './catalog.js';
import {
  DECK_SIZE, costCurve, deckCount, deckCover, deckKey, deckMissing, deckStatus, deckText, groupByType, parseDeckList,
  printingRef, searchPrintings, statusLabel, typeCounts,
} from './deck.js';
import {
  basicGoldsInDeck, errorsForItem, isPrintingLegalInFormat, nextFormatPatch, validateDeck,
} from './deckFormat.js';

const $ = (s) => document.querySelector(s);
const state = { catalog: null, printings: [], sb: null, user: null, decks: [], owned: [], deck: null, items: [] };
/** Guardados de a uno, en orden: el último cambio es el que queda. */
let queue = Promise.resolve();

async function supabase() {
  if (!state.sb) {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    state.sb = createClient(config.supabaseUrl, config.supabaseAnonKey);
  }
  return state.sb;
}

const check = ({ data, error }) => {
  if (error) throw error;
  return data;
};

async function loadOwned() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const data = check(await state.sb.from('collection').select('printing_id, quantity, for_trade')
      .eq('owner', state.user.id).gt('quantity', 0).range(from, from + 999));
    rows.push(...data);
    if (data.length < 1000) break;
  }
  state.owned = rows.map((r) => ({ ...r, p: state.catalog.printings.get(r.printing_id) })).filter((r) => r.p);
}

const toItems = (cards) => cards
  .map((c) => ({ p: state.catalog.printings.get(c.printing_id), quantity: c.quantity }))
  .filter((i) => i.p);

const DECK_COLS = 'id, name, updated_at, cover_printing_id, format_id, race, initial_gold_printing_id';

async function loadDecks() {
  state.decks = check(await state.sb.from('decks').select(`${DECK_COLS}, deck_cards(printing_id, quantity)`)
    .eq('owner', state.user.id).order('updated_at', { ascending: false }));
}

function show(section) {
  for (const id of ['login', 'deck-list', 'deck']) $(`#${id}`).hidden = id !== section;
}

function fail(e) {
  console.error(e);
  alert(`No se pudo guardar: ${e.message}`);
}

// ---- Listado ----

/** Portada con proporción de carta; sin portada, un dorso del mismo tamaño con la inicial del mazo. */
function coverEl(p, name) {
  const box = document.createElement('div');
  box.className = 'deck-cover';
  if (p) box.append(cardImage(p, p.name));
  else {
    const back = document.createElement('span');
    back.className = 'back';
    back.textContent = name.trim().charAt(0).toUpperCase() || '?';
    box.append(back);
  }
  return box;
}

/** Curva de coste (sin el Oro) y copias por tipo. */
function statsEl(items) {
  const { buckets, noCost } = costCurve(items);
  const max = Math.max(1, ...buckets.map((b) => b.count));
  const box = document.createElement('div');
  box.className = 'deck-stats';
  const curve = document.createElement('div');
  curve.className = 'curve';
  curve.append(...buckets.map((b) => {
    const col = document.createElement('div');
    col.innerHTML = `<small>${b.count || ''}</small><i style="height:${Math.max(2, (b.count / max) * 64)}px"${b.count ? '' : ' class="empty"'}></i><span>${b.label}</span>`;
    return col;
  }));
  const types = document.createElement('p');
  types.className = 'types';
  const list = typeCounts(items);
  types.innerHTML = list.length ? '' : '<span class="muted">Sin cartas</span>';
  for (const t of list) {
    const span = document.createElement('span');
    span.textContent = `${t.type} `;
    const n = document.createElement('b');
    n.textContent = t.count;
    span.append(n);
    types.append(span);
  }
  const h1 = document.createElement('h4');
  h1.textContent = 'Curva de coste';
  const h2 = document.createElement('h4');
  h2.textContent = 'Por tipo';
  box.append(h1, curve);
  if (noCost) box.insertAdjacentHTML('beforeend', `<small class="muted">${noCost} sin coste cargado</small>`);
  box.append(h2, types);
  return box;
}

function overviewEl(name, items, coverId) {
  const box = document.createElement('div');
  box.className = 'overview';
  box.append(coverEl(deckCover(coverId, items), name), statsEl(items));
  return box;
}

function renderList() {
  show('deck-list');
  $('#stats').textContent = `${state.decks.length} ${state.decks.length === 1 ? 'mazo' : 'mazos'}`;
  $('#decks').replaceChildren(...state.decks.map((d) => {
    const items = toItems(d.deck_cards);
    const missing = deckMissing(deckStatus(items, state.owned));
    const li = document.createElement('li');
    const b = document.createElement('button');
    const name = document.createElement('b');
    name.textContent = d.name;
    const info = document.createElement('span');
    info.className = missing ? 'missing' : 'ok';
    info.textContent = `${deckCount(items)}/${DECK_SIZE}${items.length ? ` · ${missing ? `faltan ${missing}` : '✓ completo'}` : ''}`;
    b.append(coverEl(deckCover(d.cover_printing_id, items), d.name), name, info);
    b.onclick = () => openDeck(d.id);
    li.append(b);
    return li;
  }));
  if (!state.decks.length) $('#decks').innerHTML = '<li class="muted">Todavía no tenés mazos.</li>';
}

// ---- Mazo ----

function openDeck(id) {
  const d = state.decks.find((x) => x.id === id);
  if (!d) return;
  state.deck = d;
  state.items = toItems(d.deck_cards);
  $('#deck-name').value = d.name;
  $('#search').value = '';
  $('#paste').value = '';
  updatePaste();
  renderResults();
  renderDeck();
  show('deck');
  history.replaceState(null, '', `?mazo=${id}`);
}

function closeDeck() {
  state.deck.deck_cards = state.items.map((i) => ({ printing_id: i.p.id, quantity: i.quantity }));
  state.deck = null;
  history.replaceState(null, '', location.pathname);
  renderList();
}

function row(p, extra) {
  const li = document.createElement('div');
  li.className = 'card-row';
  const thumb = document.createElement('div');
  thumb.className = 'thumb';
  thumb.append(cardImage(p, p.name));
  const info = document.createElement('div');
  info.className = 'info';
  const name = document.createElement('b');
  name.textContent = p.name;
  const ref = document.createElement('span');
  ref.textContent = [printingRef(p), p.type].filter(Boolean).join(' · ');
  info.append(name, ref, ...extra.info);
  li.append(thumb, info, ...extra.after);
  return li;
}

function activeFormat() {
  return state.catalog?.formats?.find((f) => f.id === state.deck?.format_id) ?? null;
}

function activeValidation() {
  const format = activeFormat();
  if (!format || !state.deck) return null;
  const banlist = state.catalog.banlists?.[format.banlistId];
  return validateDeck(
    { items: state.items, race: state.deck.race ?? null, initialGoldPrintingId: state.deck.initial_gold_printing_id ?? null },
    format,
    banlist,
    { reworks: state.catalog.reworks ?? {}, sagasByCardKey: state.catalog.sagasByCardKey ?? new Map() },
  );
}

function renderFormatBar(validation) {
  const formats = state.catalog?.formats ?? [];
  $('#format-bar').hidden = !formats.length;
  if (!formats.length) return;

  const format = activeFormat();
  const fmtSel = $('#deck-format');
  fmtSel.replaceChildren(
    new Option('Sin formato', ''),
    ...formats.map((f) => new Option(f.name, f.id)),
  );
  fmtSel.value = format?.id ?? '';

  const raceSel = $('#deck-race');
  raceSel.hidden = !format;
  if (format) {
    raceSel.replaceChildren(
      new Option('Elegir raza…', ''),
      ...format.races.map((r) => new Option(r, r)),
    );
    raceSel.value = state.deck.race ?? '';
  }

  const goldSel = $('#deck-initial-gold');
  goldSel.hidden = !format;
  if (format) {
    const golds = basicGoldsInDeck(state.items);
    goldSel.replaceChildren(
      new Option(golds.length ? 'Oro Inicial…' : 'Sin Oro básico en el mazo', ''),
      ...golds.map((g) => new Option(`${g.name}${g.edition?.title ? ` (${g.edition.title})` : ''}`, String(g.id))),
    );
    goldSel.value = state.deck.initial_gold_printing_id ? String(state.deck.initial_gold_printing_id) : '';
  }

  const badge = $('#deck-legality');
  const errList = $('#deck-errors');
  $('#legal-only-wrap').hidden = !format;
  if (!format || !validation) {
    badge.hidden = true;
    errList.hidden = true;
    return;
  }
  badge.hidden = false;
  if (validation.legal) {
    badge.className = 'pill ok';
    badge.textContent = `✓ Legal · ${validation.stats.allies} Aliados`;
    errList.hidden = true;
  } else {
    badge.className = 'pill bad';
    badge.textContent = `${validation.errors.length} ${validation.errors.length === 1 ? 'pendiente' : 'pendientes'} · ${validation.stats.allies}/${format.minAllies} Aliados`;
    errList.hidden = false;
    errList.replaceChildren(...validation.errors.map((e) => {
      const li = document.createElement('li');
      li.textContent = e.message;
      return li;
    }));
  }
}

async function setFormat(patch) {
  const deck = state.deck;
  const before = {
    format_id: deck.format_id ?? null,
    race: deck.race ?? null,
    initial_gold_printing_id: deck.initial_gold_printing_id ?? null,
  };
  Object.assign(deck, patch);
  renderDeck();
  renderResults();
  const save = queue.then(async () => check(await state.sb.from('decks')
    .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', deck.id)));
  queue = save.catch(() => {});
  try {
    await save;
  } catch (e) {
    Object.assign(deck, before);
    if (state.deck === deck) {
      renderDeck();
      renderResults();
    }
    fail(e);
  }
}

function renderDeck() {
  const status = deckStatus(state.items, state.owned);
  const count = deckCount(state.items);
  const missing = deckMissing(status);
  const validation = activeValidation();
  $('#deck-count').textContent = `${count}/${DECK_SIZE}${count ? ` · ${missing ? `faltan ${missing}` : '✓ lo tenés'}` : ''}`;
  $('#stats').textContent = state.deck.name;
  renderFormatBar(validation);
  updatePaste();
  const coverId = deckCover(state.deck.cover_printing_id, state.items)?.id;
  $('#overview').replaceChildren(overviewEl(state.deck.name, state.items, coverId));
  $('#cover-hint').hidden = !state.items.length || Boolean(coverId);
  const groups = groupByType(state.items);
  if (!groups.length) {
    $('#cards').innerHTML = '<p class="muted">Agregá cartas buscándolas o pegando una lista.</p>';
    return;
  }
  $('#cards').replaceChildren(...groups.flatMap((g) => {
    const h = document.createElement('h3');
    h.textContent = `${g.type} (${g.count})`;
    return [h, ...g.items.map((i) => {
      const s = status.get(deckKey(i.p));
      const cardErrors = validation ? errorsForItem(i.p, validation.errors) : [];
      const infoNodes = [];
      if (state.deck.initial_gold_printing_id === i.p.id) {
        const tag = document.createElement('span');
        tag.className = 'ok';
        tag.textContent = '★ Oro Inicial';
        infoNodes.push(tag);
      }
      const label = document.createElement('span');
      label.className = s.missing ? 'missing' : 'ok';
      label.textContent = statusLabel(s);
      infoNodes.push(label);
      for (const msg of cardErrors) {
        const err = document.createElement('span');
        err.className = 'card-error';
        err.textContent = msg;
        infoNodes.push(err);
      }
      const stepper = document.createElement('div');
      stepper.className = 'stepper';
      const minus = document.createElement('button');
      minus.textContent = '−';
      minus.onclick = () => apply([{ p: i.p, quantity: i.quantity - 1 }]);
      const qty = document.createElement('b');
      qty.textContent = i.quantity;
      const plus = document.createElement('button');
      plus.textContent = '+';
      plus.disabled = count >= DECK_SIZE;
      plus.onclick = () => apply([{ p: i.p, quantity: i.quantity + 1 }]);
      stepper.append(minus, qty, plus);
      const star = document.createElement('button');
      const isCover = coverId === i.p.id;
      star.className = `star${isCover ? ' on' : ''}`;
      star.textContent = isCover ? '★' : '☆';
      star.title = isCover ? 'Quitar portada' : 'Usar como portada';
      star.onclick = () => setCover(isCover ? null : i.p.id);
      return row(i.p, { info: infoNodes, after: [star, stepper] });
    })];
  }));
}

async function setCover(printingId) {
  const deck = state.deck;
  const before = deck.cover_printing_id;
  deck.cover_printing_id = printingId;
  renderDeck();
  const save = queue.then(async () => check(await state.sb.from('decks').update({ cover_printing_id: printingId }).eq('id', deck.id)));
  queue = save.catch(() => {});
  try {
    await save;
  } catch (e) {
    deck.cover_printing_id = before;
    if (state.deck === deck) renderDeck();
    fail(e);
  }
}

/** Cambia cantidades (0 = sacar) y guarda; si falla, vuelve a como estaba. Nunca toca la colección. */
async function apply(changes) {
  const deckId = state.deck.id;
  const before = state.items;
  const byId = new Map(before.map((i) => [i.p.id, i]));
  for (const c of changes) {
    if (c.quantity > 0) byId.set(c.p.id, c);
    else byId.delete(c.p.id);
  }
  state.items = [...byId.values()];
  renderDeck();
  renderResults();
  const keep = changes.filter((c) => c.quantity > 0).map((c) => ({ deck_id: deckId, printing_id: c.p.id, quantity: c.quantity }));
  const drop = changes.filter((c) => c.quantity <= 0).map((c) => c.p.id);
  const save = queue.then(async () => {
    if (keep.length) check(await state.sb.from('deck_cards').upsert(keep, { onConflict: 'deck_id,printing_id' }));
    if (drop.length) check(await state.sb.from('deck_cards').delete().eq('deck_id', deckId).in('printing_id', drop));
  });
  queue = save.catch(() => {});
  try {
    await save;
  } catch (e) {
    if (state.deck?.id === deckId) {
      state.items = before;
      renderDeck();
      renderResults();
    }
    fail(e);
  }
}

/** Suma copias a las que ya tiene el mazo, sin pasar de 50. */
function addCopies(list) {
  const room = DECK_SIZE - deckCount(state.items);
  const adding = deckCount(list);
  if (adding > room) {
    alert(room ? `Solo entran ${room} cartas más (máximo ${DECK_SIZE}).` : `El mazo ya tiene ${DECK_SIZE} cartas.`);
    return false;
  }
  const current = new Map(state.items.map((i) => [i.p.id, i.quantity]));
  apply(list.map((i) => ({ p: i.p, quantity: (current.get(i.p.id) ?? 0) + i.quantity })));
  return true;
}

function ownedLabel(p) {
  const s = deckStatus([{ p, quantity: 1 }], state.owned).get(deckKey(p));
  const span = document.createElement('span');
  span.className = s.have ? 'ok' : 'missing';
  span.textContent = s.have ? `Tenés ${s.have} sin ofrecer` : 'No la tenés';
  return span;
}

function renderResults() {
  const format = activeFormat();
  const banlist = format ? state.catalog.banlists?.[format.banlistId] : undefined;
  const rules = { reworks: state.catalog?.reworks ?? {}, sagasByCardKey: state.catalog?.sagasByCardKey ?? new Map() };
  const legalOnly = format && $('#legal-only')?.checked;
  const pool = legalOnly
    ? state.printings.filter((p) => isPrintingLegalInFormat(p, format, banlist, state.deck?.race ?? null, rules))
    : state.printings;
  const found = searchPrintings(pool, $('#search').value);
  const inDeck = new Map(state.items.map((i) => [i.p.id, i.quantity]));
  $('#results').replaceChildren(...found.map((p) => {
    const add = document.createElement('button');
    add.textContent = inDeck.has(p.id) ? `+ (${inDeck.get(p.id)})` : '+';
    add.onclick = () => addCopies([{ p, quantity: 1 }]);
    const li = document.createElement('li');
    li.append(row(p, { info: [ownedLabel(p)], after: [add] }));
    return li;
  }));
}

function updatePaste() {
  const { items, unknown } = parseDeckList($('#paste').value, state.printings);
  const count = deckCount(items);
  const over = deckCount(state.items) + count > DECK_SIZE;
  const parts = [];
  if (count) parts.push(`${count} ${count === 1 ? 'carta reconocida' : 'cartas reconocidas'}`);
  if (unknown.length) parts.push(`No reconocí: ${unknown.join(', ')}`);
  if (over) parts.push(`Pasa de ${DECK_SIZE} cartas.`);
  $('#paste-summary').textContent = parts.join(' · ');
  $('#paste-add').disabled = !count || over;
  return items;
}

// ---- Compartir ----

async function shareText() {
  const text = deckText(state.deck.name, state.items);
  if (navigator.share) {
    try {
      await navigator.share({ title: state.deck.name, text });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  await navigator.clipboard.writeText(text);
  alert('Copié el mazo al portapapeles.');
}

function shareCell(i) {
  const cell = document.createElement('div');
  cell.className = 'share-cell';
  const s = document.createElement('div');
  s.className = 'slot';
  s.append(cardImage(i.p, i.p.name));
  if (i.quantity > 1) s.insertAdjacentHTML('beforeend', `<span class="badge">x${i.quantity}</span>`);
  const name = document.createElement('b');
  name.textContent = i.p.name;
  const info = document.createElement('span');
  info.textContent = printingRef(i.p);
  cell.append(s, name, info);
  return cell;
}

async function sharePng() {
  if (!state.items.length) return;
  const button = $('#share-png');
  button.disabled = true;
  try {
    const { toBlob } = await import('https://esm.sh/html-to-image@1.11.11');
    const frame = document.createElement('div');
    frame.className = 'export-frame';
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px';
    const h2 = document.createElement('h2');
    h2.textContent = `${state.deck.name} · ${deckCount(state.items)}/${DECK_SIZE} cartas`;
    const grid = document.createElement('div');
    grid.className = 'share-grid';
    grid.append(...groupByType(state.items).flatMap((g) => g.items).map(shareCell));
    frame.append(h2, overviewEl(state.deck.name, state.items, state.deck.cover_printing_id), grid);
    document.body.append(frame);
    // Las imágenes sin CORS (blog.myl.cl) o que no cargaron no se pueden dibujar: van como recuadro con el nombre.
    await Promise.all([...frame.querySelectorAll('img')].map(async (img) => {
      await img.settled;
      await img.decode().catch(() => {});
      if (img.crossOrigin && img.naturalWidth) return;
      const box = document.createElement('span');
      box.className = 'noimg';
      box.textContent = img.alt;
      img.replaceWith(box);
    }));
    let blob;
    try {
      blob = await toBlob(frame, { pixelRatio: 2, cacheBust: false, style: { position: 'static', left: '0', top: '0' } });
    } finally {
      frame.remove();
    }
    const slug = state.deck.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mazo';
    const files = [new File([blob], `mazo-${slug}.png`, { type: 'image/png' })];
    const canShare = navigator.canShare?.({ files });
    if (canShare) {
      try {
        await navigator.share({ files, title: state.deck.name });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    showPngDialog(files, canShare);
  } catch (e) {
    alert(`No se pudo generar la imagen: ${e.message}`);
  } finally {
    button.disabled = false;
  }
}

function showPngDialog(files, canShare) {
  const d = $('#png-dialog');
  const urls = files.map((file) => URL.createObjectURL(file));
  d.querySelector('.png-links').replaceChildren(...files.map((file, i) => {
    const a = document.createElement('a');
    a.href = urls[i];
    a.download = file.name;
    a.textContent = `Descargar ${file.name}`;
    return a;
  }));
  const share = d.querySelector('#png-share');
  share.hidden = !canShare;
  share.onclick = () => navigator.share({ files, title: state.deck.name })
    .then(() => d.close(), (e) => e.name === 'AbortError' || alert(`No se pudo compartir: ${e.message}`));
  d.querySelector('#png-close').onclick = () => d.close();
  d.onclose = () => urls.forEach((u) => URL.revokeObjectURL(u));
  d.showModal();
}

// ---- Inicio ----

async function signedIn(user) {
  state.user = user;
  $('#email').textContent = user.email ?? '';
  $('#account').hidden = false;
  $('#stats').textContent = 'Cargando mazos…';
  await Promise.all([loadDecks(), loadOwned()]);
  const id = Number(new URLSearchParams(location.search).get('mazo'));
  if (id && state.decks.some((d) => d.id === id)) openDeck(id);
  else renderList();
}

function bind() {
  $('#login').onsubmit = async (ev) => {
    ev.preventDefault();
    const button = $('#login button');
    button.disabled = true;
    $('#login-error').hidden = true;
    try {
      const { user } = check(await state.sb.auth.signInWithPassword({ email: $('#login-email').value.trim(), password: $('#login-password').value }));
      await signedIn(user);
    } catch (e) {
      $('#login-error').textContent = e.message === 'Invalid login credentials' ? 'Email o contraseña incorrectos.' : e.message;
      $('#login-error').hidden = false;
    } finally {
      button.disabled = false;
    }
  };
  $('#logout').onclick = async () => {
    await state.sb.auth.signOut();
    location.href = location.pathname;
  };
  $('#new-deck').onsubmit = async (ev) => {
    ev.preventDefault();
    const name = $('#new-name').value.trim();
    if (!name) return;
    try {
      const d = check(await state.sb.from('decks').insert({ name }).select(DECK_COLS).single());
      state.decks.unshift({ ...d, deck_cards: [] });
      $('#new-name').value = '';
      openDeck(d.id);
    } catch (e) {
      fail(e);
    }
  };
  $('#back').onclick = closeDeck;
  $('#deck-name').onchange = async () => {
    const name = $('#deck-name').value.trim();
    if (!name) {
      $('#deck-name').value = state.deck.name;
      return;
    }
    try {
      check(await state.sb.from('decks').update({ name, updated_at: new Date().toISOString() }).eq('id', state.deck.id));
      state.deck.name = name;
      $('#stats').textContent = name;
    } catch (e) {
      $('#deck-name').value = state.deck.name;
      fail(e);
    }
  };
  $('#delete').onclick = async () => {
    if (!confirm(`¿Borrar el mazo "${state.deck.name}"? Tu colección no cambia.`)) return;
    try {
      check(await state.sb.from('decks').delete().eq('id', state.deck.id));
      state.decks = state.decks.filter((d) => d.id !== state.deck.id);
      state.deck = null;
      history.replaceState(null, '', location.pathname);
      renderList();
    } catch (e) {
      fail(e);
    }
  };
  document.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-add]').forEach((x) => x.classList.toggle('active', x === b));
    $('#add-search').hidden = b.dataset.add !== 'search';
    $('#add-paste').hidden = b.dataset.add !== 'paste';
  }));
  $('#search').addEventListener('input', renderResults);
  $('#legal-only').addEventListener('change', renderResults);
  $('#deck-format').addEventListener('change', () => {
    const nextId = $('#deck-format').value || null;
    setFormat(nextFormatPatch(state.deck, nextId, state.catalog.formats ?? []));
  });
  $('#deck-race').addEventListener('change', () => {
    setFormat({ race: $('#deck-race').value || null });
  });
  $('#deck-initial-gold').addEventListener('change', () => {
    const val = $('#deck-initial-gold').value;
    setFormat({ initial_gold_printing_id: val ? Number(val) : null });
  });
  $('#paste').addEventListener('input', updatePaste);
  $('#paste-add').onclick = () => {
    if (addCopies(updatePaste())) {
      $('#paste').value = '';
      updatePaste();
    }
  };
  $('#share-text').onclick = shareText;
  $('#share-png').onclick = sharePng;
}

async function main() {
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    $('#stats').textContent = 'Configurá Supabase en config.js para usar los mazos.';
    return;
  }
  const [catalog] = await Promise.all([loadCatalog(), supabase()]);
  state.catalog = catalog;
  state.printings = [...catalog.printings.values()].filter((p) => !p.hidden);
  bind();
  const { data } = await state.sb.auth.getSession();
  if (data.session) await signedIn(data.session.user);
  else {
    $('#stats').textContent = 'Entrá para ver tus mazos';
    show('login');
  }
}

main().catch((e) => {
  $('#stats').textContent = `Error: ${e.message}`;
  console.error(e);
});
