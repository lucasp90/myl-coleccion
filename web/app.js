import { config } from './config.js';

const PER_PAGE = 9;
const $ = (s) => document.querySelector(s);
const state = { entries: [], filtered: [], page: 0, view: 'binder', catalog: null };

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const imageUrl = (ed, num) => `https://api.myl.cl/static/cards/${ed}/${num}.png`;

async function loadCatalog() {
  const c = await (await fetch('catalog.json')).json();
  const editions = new Map(c.editions.map(([id, title], order) => [id, { id, title, order }]));
  const printings = new Map();
  for (const p of c.printings) {
    const [id, ed, number, name, rarity, race, type, , , , , image] = p;
    printings.set(id, {
      id, number, name,
      edition: editions.get(ed),
      rarity: c.rarities[rarity] ?? '', race: c.races[race] ?? '', type: c.types[type] ?? '',
      image: image ?? imageUrl(ed, number),
    });
  }
  return { editions, printings };
}

async function loadCollection(catalog) {
  if (!config.supabaseUrl || !config.supabaseAnonKey) return demoCollection(catalog);
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const sb = createClient(config.supabaseUrl, config.supabaseAnonKey);
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from('collection').select('printing_id, quantity, for_trade, price').gt('quantity', 0).range(from, from + 999);
    if (config.ownerId) q = q.eq('owner', config.ownerId);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

function demoCollection(catalog) {
  $('#demo').hidden = false;
  const ids = [...catalog.printings.keys()];
  const rows = [];
  let seed = 42;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 60; i++) {
    rows.push({ printing_id: ids[Math.floor(rand() * ids.length)], quantity: 1 + Math.floor(rand() * 3), for_trade: rand() > 0.7 ? 1 : 0 });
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
  const ed = $('#edition').value, type = $('#type').value, race = $('#race').value, rarity = $('#rarity').value;
  const trade = $('#trade').checked;
  state.filtered = state.entries.filter(({ p, for_trade }) =>
    (!q || norm(p.name).includes(q)) &&
    (!ed || p.edition.title === ed) && (!type || p.type === type) &&
    (!race || p.race === race) && (!rarity || p.rarity === rarity) && (!trade || for_trade > 0));
  state.page = 0;
  render();
}

function slot(e) {
  const div = document.createElement('div');
  div.className = 'slot';
  if (!e) return div;
  div.innerHTML = `<img alt="">${e.quantity > 1 ? `<span class="badge">x${e.quantity}</span>` : ''}${e.for_trade ? '<span class="trade">Ofrece</span>' : ''}`;
  // blog.myl.cl no manda CORS: con crossorigin la imagen no carga (y queda fuera del PNG exportado).
  if (e.p.image.startsWith('https://api.myl.cl/')) div.querySelector('img').crossOrigin = 'anonymous';
  div.querySelector('img').src = e.p.image;
  div.querySelector('img').alt = e.p.name;
  div.title = `${e.p.name} — ${e.p.edition.title} #${e.p.number}`;
  div.onclick = () => {
    const d = $('#zoom');
    d.querySelector('img').src = e.p.image;
    d.querySelector('p').textContent = `${e.p.name} · ${e.p.edition.title} #${e.p.number} · x${e.quantity}`;
    d.showModal();
  };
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
  $('#stats').textContent = `${total} cartas · ${state.filtered.length} distintas · ${new Set(state.filtered.map((e) => e.p.edition.id)).size} ediciones`;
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
    for (const [v, cls] of [[e.p.name], [e.p.edition.title], [e.p.number], [e.p.type], [e.p.race], [e.p.rarity], [e.quantity, 'num'], [e.for_trade || '', 'num']]) {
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
    Carta: e.p.name, Edición: e.p.edition.title, Número: e.p.number, Tipo: e.p.type, Raza: e.p.race,
    Rareza: e.p.rarity, Cantidad: e.quantity, 'Para cambio': e.for_trade || 0, Precio: e.price ?? '', Imagen: e.p.image,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 28 }, { wch: 28 }, { wch: 8 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 9 }, { wch: 11 }, { wch: 8 }, { wch: 50 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Colección');
  XLSX.writeFile(wb, `coleccion-myl-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

async function exportPng() {
  const { toPng } = await import('https://esm.sh/html-to-image@1.11.11');
  const frame = document.createElement('div');
  frame.className = 'export-frame';
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:620px';
  frame.innerHTML = `<h2>${config.title} — página ${state.page + 1}</h2>`;
  frame.append(binderPage(state.page));
  document.body.append(frame);
  await Promise.all([...frame.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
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
  const rows = await loadCollection(catalog);
  state.entries = rows
    .map((r) => ({ ...r, p: catalog.printings.get(r.printing_id) }))
    .filter((e) => e.p)
    .sort((a, b) => a.p.edition.order - b.p.edition.order || a.p.number.localeCompare(b.p.number));

  fillSelect($('#edition'), new Set(state.entries.map((e) => e.p.edition.title)));
  fillSelect($('#type'), new Set(state.entries.map((e) => e.p.type)));
  fillSelect($('#race'), new Set(state.entries.map((e) => e.p.race)));
  fillSelect($('#rarity'), new Set(state.entries.map((e) => e.p.rarity)));
  for (const id of ['#q', '#edition', '#type', '#race', '#rarity', '#trade']) $(id).addEventListener('input', applyFilters);
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    state.view = b.dataset.view;
    render();
  }));
  $('#prev').onclick = () => { state.page -= window.innerWidth > 1150 ? 2 : 1; render(); };
  $('#next').onclick = () => { state.page += window.innerWidth > 1150 ? 2 : 1; render(); };
  $('#export-xlsx').onclick = exportXlsx;
  $('#export-png').onclick = exportPng;
  $('#zoom').onclick = () => $('#zoom').close();
  window.addEventListener('resize', render);
  applyFilters();
}

main().catch((e) => {
  $('#stats').textContent = `Error: ${e.message}`;
  console.error(e);
});
