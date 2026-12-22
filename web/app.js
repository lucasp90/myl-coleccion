import { config } from './config.js';

const PER_PAGE = 9;
const $ = (s) => document.querySelector(s);
const state = { entries: [], filtered: [], page: 0, view: 'binder', source: 'collection', sources: {} };

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const price = (e) => (e.price != null ? `$ ${Number(e.price).toLocaleString('es-AR')}` : '');
const imageUrl = (ed, num) => `https://api.myl.cl/static/cards/${ed}/${num}.png`;
// WebP de 360 px en el espejo; mientras no esté copiada se usa la original.
const thumbUrl = (ed, num) => `https://cdn.jsdelivr.net/gh/lucasp90/mitos-y-leyendas-cards@main/webp/${ed}/${num}.webp`;
// El mismo archivo desde GitHub: jsDelivr rechaza (403) lo que no tiene en caché porque el repo pasa los 50 MB.
const thumbRawUrl = (ed, num) => `https://raw.githubusercontent.com/lucasp90/mitos-y-leyendas-cards/main/webp/${ed}/${num}.webp`;

async function loadCatalog() {
  const c = await (await fetch('catalog.json')).json();
  const editions = new Map(c.editions.map(([id, title], order) => [id, { id, title, order }]));
  const sagas = new Map(Object.entries(c.sagas ?? {}).flatMap(([saga, ids]) => ids.map((id) => [id, saga])));
  const printings = new Map();
  for (const p of c.printings) {
    const [id, ed, number, name, rarity, race, type, , , , , image, key] = p;
    printings.set(id, {
      id, number, name,
      edition: editions.get(ed),
      saga: sagas.get(id) ?? '',
      rarity: c.rarities[rarity] ?? '', race: c.races[race] ?? '', type: c.types[type] ?? '',
      image: image ?? imageUrl(ed, number),
      thumb: thumbUrl(ed, key ?? number),
      thumbRaw: thumbRawUrl(ed, key ?? number),
    });
  }
  return { editions, printings };
}

let client;
async function supabaseClient() {
  if (!client) {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    client = createClient(config.supabaseUrl, config.supabaseAnonKey);
  }
  return client;
}

async function loadRows(catalog, table, columns) {
  if (!config.supabaseUrl || !config.supabaseAnonKey) return demoCollection(catalog, table === 'wishlist' ? 15 : 60);
  const sb = await supabaseClient();
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select(columns).gt('quantity', 0).range(from, from + 999);
    if (config.ownerId) q = q.eq('owner', config.ownerId);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

function demoCollection(catalog, count) {
  $('#demo').hidden = false;
  const ids = [...catalog.printings.keys()];
  const rows = [];
  let seed = 42 + count;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    rows.push({ printing_id: ids[Math.floor(rand() * ids.length)], quantity: 1 + Math.floor(rand() * 3), for_trade: rand() > 0.7 ? 1 : 0, reserved: rand() > 0.5 ? 1 : 0 });
  }
  return rows;
}

function fillSelect(sel, values) {
  for (const v of [...values].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'))) {
    sel.append(new Option(v, v));
  }
}

function applyFilters() {
  const q = norm($('#q').value.trim());
  const saga = $('#saga').value, ed = $('#edition').value, type = $('#type').value, race = $('#race').value, rarity = $('#rarity').value;
  const trade = state.source === 'collection' && $('#trade').checked;
  state.filtered = state.entries.filter(({ p, for_trade, reserved }) =>
    (!q || norm(p.name).includes(q)) &&
    (!saga || p.saga === saga) && (!ed || p.edition.title === ed) && (!type || p.type === type) &&
    (!race || p.race === race) && (!rarity || p.rarity === rarity) && (!trade || for_trade > 0 || reserved > 0));
  state.page = 0;
  syncUrl();
  render();
}

// Los filtros viajan en la URL, así el link compartido abre la carpeta igual que se ve.
const PARAMS = [['q', '#q'], ['edicion', '#saga'], ['producto', '#edition'], ['tipo', '#type'], ['raza', '#race'], ['rareza', '#rarity']];

function syncUrl() {
  const params = new URLSearchParams();
  if (state.source === 'wishlist') params.set('ver', 'deseados');
  for (const [key, sel] of PARAMS) if ($(sel).value) params.set(key, $(sel).value);
  if (state.source === 'collection' && $('#trade').checked) params.set('ofrece', '1');
  history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`);
}

function readUrl() {
  const params = new URLSearchParams(location.search);
  const source = params.get('ver') === 'deseados' ? 'wishlist' : 'collection';
  document.querySelectorAll('.tabs button[data-source]').forEach((x) => x.classList.toggle('active', x.dataset.source === source));
  setSource(source);
  for (const [key, sel] of PARAMS) if (params.has(key)) $(sel).value = params.get(key);
  // Links viejos: "edicion" era el producto.
  if (params.has('edicion') && !$('#saga').value && !params.has('producto')) $('#edition').value = params.get('edicion');
  $('#trade').checked = params.get('ofrece') === '1';
  applyFilters();
}

function slot(e) {
  const div = document.createElement('div');
  div.className = 'slot';
  if (!e) return div;
  div.innerHTML = `<img alt="">${e.quantity > 1 ? `<span class="badge">x${e.quantity}</span>` : ''}${e.for_trade ? `<span class="trade">${price(e) || 'Ofrece'}</span>` : ''}${e.reserved ? `<span class="reserved">Reservada${e.reserved > 1 ? ` x${e.reserved}` : ''}</span>` : ''}`;
  div.title = `${e.p.name} — ${e.p.edition.title} #${e.p.number}`;
  div.onclick = () => {
    const d = $('#zoom');
    const big = d.querySelector('img');
    big.hidden = false;
    const sources = [e.p.image, e.p.thumb, e.p.thumbRaw].filter(Boolean);
    big.onerror = () => {
      sources.shift();
      if (sources.length) big.src = sources[0];
      else big.hidden = true;
    };
    big.src = sources[0];
    d.querySelector('p').textContent = [`${e.p.name} · ${e.p.edition.title} #${e.p.number} · x${e.quantity}`, price(e)].filter(Boolean).join(' · ');
    d.showModal();
  };
  const img = div.querySelector('img');
  img.crossOrigin = 'anonymous';
  let triedRaw = false, fellBack = false;
  // Se resuelve cuando la imagen final (espejo u original) cargó o falló: exportPng espera esto.
  img.settled = new Promise((resolve) => {
    img.onload = resolve;
    img.onerror = () => {
      if (!triedRaw) {
        triedRaw = true;
        img.src = e.p.thumbRaw;
        return;
      }
      // Sin espejo ni imagen usable (las que solo están en myl.cl): queda el nombre.
      if (fellBack || !e.p.image) {
        const noimg = document.createElement('span');
        noimg.className = 'noimg';
        noimg.textContent = `${e.p.name} #${e.p.number}`;
        img.replaceWith(noimg);
        return resolve();
      }
      fellBack = true;
      // blog.myl.cl no manda CORS: con crossorigin la imagen no carga (y queda fuera del PNG exportado).
      if (!e.p.image.startsWith('https://api.myl.cl/')) img.removeAttribute('crossorigin');
      img.src = e.p.image;
    };
  });
  img.src = e.p.thumb;
  img.alt = e.p.name;
  return div;
}

function binderPage(index) {
  const page = document.createElement('div');
  page.className = 'page';
  for (let i = 0; i < PER_PAGE; i++) page.append(slot(state.filtered[index * PER_PAGE + i]));
  return page;
}

function render() {
  const total = state.filtered.reduce((n, e) => n + e.quantity, 0);
  const what = state.source === 'wishlist' ? 'cartas buscadas' : 'cartas';
  $('#stats').textContent = `${total} ${what} · ${state.filtered.length} distintas · ${new Set(state.filtered.map((e) => e.p.edition.id)).size} productos`;
  $('#binder-view').hidden = state.view !== 'binder';
  $('#list-view').hidden = state.view !== 'list';

  const pages = Math.max(1, Math.ceil(state.filtered.length / PER_PAGE));
  const spread = window.innerWidth > 1150 ? 2 : 1;
  state.page = Math.min(state.page, pages - 1);
  state.page -= state.page % spread;
  const binder = $('#binder');
  binder.replaceChildren();
  for (let i = state.page; i < Math.min(pages, state.page + spread); i++) binder.append(binderPage(i));
  $('#page-label').textContent = spread === 2 && state.page + 1 < pages
    ? `Páginas ${state.page + 1}–${state.page + 2} de ${pages}` : `Página ${state.page + 1} de ${pages}`;
  $('#prev').disabled = state.page === 0;
  $('#next').disabled = state.page + spread >= pages;

  const tbody = $('#list');
  tbody.replaceChildren(...state.filtered.map((e) => {
    const tr = document.createElement('tr');
    for (const [v, cls] of [[e.p.name], [e.p.saga], [e.p.edition.title], [e.p.number], [e.p.type], [e.p.race], [e.p.rarity], [e.quantity, 'num'], [e.for_trade || '', 'num'], [e.reserved || '', 'num'], [price(e), 'num']]) {
      const td = document.createElement('td');
      td.textContent = v;
      if (cls) td.className = cls;
      tr.append(td);
    }
    return tr;
  }));
}

async function exportXlsx() {
  const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
  const rows = state.filtered.map((e) => ({
    Carta: e.p.name, Edición: e.p.saga, Producto: e.p.edition.title, Número: e.p.number, Tipo: e.p.type, Raza: e.p.race,
    Rareza: e.p.rarity, Cantidad: e.quantity, 'Para cambio': e.for_trade || 0, Reservadas: e.reserved || 0, Precio: e.price ?? '', Imagen: e.p.image,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 28 }, { wch: 8 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 9 }, { wch: 11 }, { wch: 11 }, { wch: 8 }, { wch: 50 }];
  const wb = XLSX.utils.book_new();
  const wishlist = state.source === 'wishlist';
  XLSX.utils.book_append_sheet(wb, ws, wishlist ? 'Deseados' : 'Colección');
  XLSX.writeFile(wb, `${wishlist ? 'deseados' : 'coleccion'}-myl-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

async function share() {
  const wishlist = state.source === 'wishlist';
  const MAX = 40;
  const lines = state.filtered.slice(0, MAX).map((e) =>
    `• ${e.p.name} (${e.p.edition.title} #${e.p.number})${e.quantity > 1 ? ` x${e.quantity}` : ''}${e.price != null ? ` — ${price(e)}` : ''}`);
  if (state.filtered.length > MAX) lines.push(`…y ${state.filtered.length - MAX} más`);
  const text = [
    wishlist ? 'Busco estas cartas de Mitos y Leyendas:' : `${config.title} (${$('#stats').textContent}):`,
    ...lines, '', `Mirá la carpeta: ${location.href}`,
  ].join('\n');
  if (navigator.share) {
    try {
      await navigator.share({ title: config.title, text });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}

// Convierte la imagen a JPEG chico para que el PDF no pese de más. Las del blog no mandan CORS
// y no se pueden leer: quedan como un recuadro con el nombre.
function cardImage(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 360;
        c.height = Math.round((360 * img.naturalHeight) / img.naturalWidth);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.85));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function exportPdf() {
  const entries = state.filtered;
  const wishlist = state.source === 'wishlist';
  if (!entries.length) return;
  if (entries.length > 300 && !confirm(`Son ${entries.length} cartas: el PDF puede tardar y pesar bastante. Podés filtrar antes. ¿Seguir?`)) return;
  const button = $('#export-pdf');
  const label = button.textContent;
  button.disabled = true;
  try {
    const { jsPDF } = await import('https://esm.sh/jspdf@3.0.1');
    const images = new Array(entries.length);
    let next = 0, done = 0;
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (next < entries.length) {
        const i = next++;
        images[i] = (await cardImage(entries[i].p.thumb)) ?? (await cardImage(entries[i].p.thumbRaw)) ?? (await cardImage(entries[i].p.image));
        button.textContent = `PDF ${++done}/${entries.length}`;
      }
    }));

    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 58, H = 81, GAP = 4, ROW = H + 11, X0 = (210 - 3 * W - 2 * GAP) / 2, Y0 = 18;
    const pages = Math.ceil(entries.length / PER_PAGE);
    const title = wishlist ? `${config.title} — Deseados` : config.title;
    for (let page = 0; page < pages; page++) {
      if (page) doc.addPage();
      doc.setFontSize(12).setTextColor(40).text(title, X0, 11);
      doc.setFontSize(9).setTextColor(120).text(`Página ${page + 1} de ${pages}`, 210 - X0, 11, { align: 'right' });
      for (let slot = 0; slot < PER_PAGE; slot++) {
        const i = page * PER_PAGE + slot;
        const e = entries[i];
        if (!e) break;
        const x = X0 + (slot % 3) * (W + GAP), y = Y0 + Math.floor(slot / 3) * ROW;
        if (images[i]) doc.addImage(images[i], 'JPEG', x, y, W, H);
        else {
          doc.setDrawColor(170).roundedRect(x, y, W, H, 3, 3);
          doc.setFontSize(10).setTextColor(60).text(doc.splitTextToSize(e.p.name, W - 8), x + W / 2, y + H / 2, { align: 'center' });
        }
        doc.setFontSize(7.5).setTextColor(40).text(doc.splitTextToSize(e.p.name, W)[0], x, y + H + 3.3);
        doc.setTextColor(110).text(doc.splitTextToSize(`#${e.p.number} · ${e.p.edition.title}`, W)[0], x, y + H + 6.3);
        const info = [`x${e.quantity}`, e.for_trade ? `Ofrece ${e.for_trade}` : '', e.reserved ? `Reservada ${e.reserved}` : '', price(e)].filter(Boolean).join(' · ');
        doc.text(info, x, y + H + 9.3);
      }
    }
    doc.save(`${wishlist ? 'deseados' : 'carpeta'}-myl-${new Date().toISOString().slice(0, 10)}.pdf`);
  } catch (e) {
    alert(`No se pudo generar el PDF: ${e.message}`);
  } finally {
    button.textContent = label;
    button.disabled = false;
  }
}

// Deseados: imágenes con todas las cartas filtradas (hasta 30 por imagen), con nombre y producto,
// para mandar a grupos. En el celular se comparten directo; si no, se descargan.
const SHARE_PER_IMAGE = 30;

function shareCell(e) {
  const cell = document.createElement('div');
  cell.className = 'share-cell';
  const s = slot(e);
  s.onclick = null;
  const name = document.createElement('b');
  name.textContent = e.p.name;
  const info = document.createElement('span');
  info.textContent = `${e.p.edition.title} #${e.p.number}`;
  cell.append(s, name, info);
  return cell;
}

async function exportWishlistPng() {
  const entries = state.filtered;
  if (!entries.length) return;
  const button = $('#export-png');
  const label = button.textContent;
  button.disabled = true;
  try {
    const { toBlob } = await import('https://esm.sh/html-to-image@1.11.11');
    const parts = Math.ceil(entries.length / SHARE_PER_IMAGE);
    const total = entries.reduce((n, e) => n + e.quantity, 0);
    const files = [];
    for (let part = 0; part < parts; part++) {
      button.textContent = `Imagen ${part + 1}/${parts}`;
      const frame = document.createElement('div');
      frame.className = 'export-frame';
      frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px';
      const h2 = document.createElement('h2');
      h2.textContent = `${config.title} — Busco ${total} ${total === 1 ? 'carta' : 'cartas'}${parts > 1 ? ` (${part + 1}/${parts})` : ''}`;
      const grid = document.createElement('div');
      grid.className = 'share-grid';
      grid.append(...entries.slice(part * SHARE_PER_IMAGE, (part + 1) * SHARE_PER_IMAGE).map(shareCell));
      frame.append(h2, grid);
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
      try {
        const blob = await toBlob(frame, { pixelRatio: 2, cacheBust: false, style: { position: 'static', left: '0', top: '0' } });
        files.push(new File([blob], `deseados-myl${parts > 1 ? `-${part + 1}` : ''}.png`, { type: 'image/png' }));
      } finally {
        frame.remove();
      }
    }
    const canShare = navigator.canShare?.({ files });
    if (canShare) {
      try {
        await navigator.share({ files, title: `${config.title} — Deseados` });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    // Si armar las imágenes tardó, el navegador ya no acepta compartir sin un toque nuevo:
    // se ofrecen en un diálogo, con un link de descarga por imagen.
    showPngDialog(files, canShare);
  } catch (e) {
    alert(`No se pudo generar la imagen: ${e.message}`);
  } finally {
    button.textContent = label;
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
  share.onclick = () => navigator.share({ files, title: `${config.title} — Deseados` })
    .then(() => d.close(), (e) => e.name === 'AbortError' || alert(`No se pudo compartir: ${e.message}`));
  d.querySelector('#png-close').onclick = () => d.close();
  d.onclose = () => urls.forEach((u) => URL.revokeObjectURL(u));
  d.showModal();
}

async function exportPng() {
  if (state.source === 'wishlist') return exportWishlistPng();
  const { toPng } = await import('https://esm.sh/html-to-image@1.11.11');
  const frame = document.createElement('div');
  frame.className = 'export-frame';
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:620px';
  frame.innerHTML = `<h2>${state.source === 'wishlist' ? 'Busco' : config.title} — página ${state.page + 1}</h2>`;
  frame.append(binderPage(state.page));
  document.body.append(frame);
  await Promise.all([...frame.querySelectorAll('img')].map((img) => img.settled.then(() => img.decode()).catch(() => {})));
  try {
    const url = await toPng(frame, { pixelRatio: 2, cacheBust: false, style: { position: 'static', left: '0', top: '0' } });
    const a = document.createElement('a');
    a.href = url;
    a.download = `carpeta-pagina-${state.page + 1}.png`;
    a.click();
  } finally {
    frame.remove();
  }
}

async function main() {
  document.title = config.title;
  $('#title').textContent = config.title;
  const catalog = await loadCatalog();
  const toEntries = (rows) => rows
    .map((r) => ({ ...r, p: catalog.printings.get(r.printing_id) }))
    .filter((e) => e.p)
    .sort((a, b) => a.p.edition.order - b.p.edition.order || a.p.number.localeCompare(b.p.number));
  const [collection, wishlist] = await Promise.all([
    // Sin la migración de reservas, la columna "reserved" no existe: se carga sin ella.
    loadRows(catalog, 'collection', 'printing_id, quantity, for_trade, price, reserved')
      .catch(() => loadRows(catalog, 'collection', 'printing_id, quantity, for_trade, price')),
    // Si la tabla todavía no existe (migración sin aplicar), la colección se muestra igual.
    loadRows(catalog, 'wishlist', 'printing_id, quantity').catch((e) => { console.warn(e); return []; }),
  ]);
  // Las reservadas se descuentan de las ofrecidas: "for_trade" pasa a ser lo disponible.
  const withReserved = (r) => {
    const offered = Math.max(0, Math.min(r.for_trade || 0, r.quantity));
    const reserved = Math.max(0, Math.min(r.reserved || 0, offered));
    return { ...r, for_trade: offered - reserved, reserved };
  };
  state.sources = { collection: toEntries(collection.map(withReserved)), wishlist: toEntries(wishlist.map((r) => ({ ...r, for_trade: 0 }))) };

  for (const id of ['#q', '#saga', '#edition', '#type', '#race', '#rarity', '#trade']) $(id).addEventListener('input', applyFilters);
  document.querySelectorAll('.tabs button[data-source]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button[data-source]').forEach((x) => x.classList.toggle('active', x === b));
    setSource(b.dataset.source);
  }));
  document.querySelectorAll('.tabs button[data-view]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button[data-view]').forEach((x) => x.classList.toggle('active', x === b));
    state.view = b.dataset.view;
    render();
  }));
  $('#prev').onclick = () => { state.page -= window.innerWidth > 1150 ? 2 : 1; render(); };
  $('#next').onclick = () => { state.page += window.innerWidth > 1150 ? 2 : 1; render(); };
  $('#export-xlsx').onclick = exportXlsx;
  $('#export-png').onclick = exportPng;
  $('#export-pdf').onclick = exportPdf;
  $('#share').onclick = share;
  $('#zoom').onclick = () => $('#zoom').close();
  window.addEventListener('resize', render);
  readUrl();
}

function setSource(source) {
  state.source = source;
  state.entries = state.sources[source];
  $('#trade-filter').hidden = source !== 'collection';
  $('#export-png').textContent = source === 'wishlist' ? 'Imagen de deseados' : 'Imagen de la página';
  for (const [sel, key] of [['#saga', (p) => p.saga], ['#edition', (p) => p.edition.title], ['#type', (p) => p.type], ['#race', (p) => p.race], ['#rarity', (p) => p.rarity]]) {
    const el = $(sel);
    const current = el.value;
    el.replaceChildren(el.options[0]);
    fillSelect(el, new Set(state.entries.map((e) => key(e.p))));
    el.value = [...el.options].some((o) => o.value === current) ? current : '';
  }
  applyFilters();
}

main().catch((e) => {
  $('#stats').textContent = `Error: ${e.message}`;
  console.error(e);
});
