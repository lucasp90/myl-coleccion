export const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
export const printingSagas = (p) => (p.sagas?.length ? p.sagas : p.saga ? [p.saga] : []);
export const matchesSaga = (p, saga) => !saga || printingSagas(p).includes(saga);
const imageUrl = (ed, num) => `https://api.myl.cl/static/cards/${ed}/${num}.png`;
// WebP de 360 px en el espejo; mientras no esté copiada se usa la original.
const thumbUrl = (ed, num) => `https://cdn.jsdelivr.net/gh/lucasp90/mitos-y-leyendas-cards@main/webp/${ed}/${num}.webp`;
// El mismo archivo desde GitHub: jsDelivr rechaza (403) lo que no tiene en caché porque el repo pasa los 50 MB.
const thumbRawUrl = (ed, num) => `https://raw.githubusercontent.com/lucasp90/mitos-y-leyendas-cards/main/webp/${ed}/${num}.webp`;

// La fuente es mitos-y-leyendas-cards; la copia publicada con la web queda de respaldo.
export const CATALOG_URLS = ['https://raw.githubusercontent.com/lucasp90/mitos-y-leyendas-cards/main/catalog.json', 'catalog.json'];

export async function fetchCatalog(fetchFn = fetch) {
  let error;
  for (const url of CATALOG_URLS) {
    try {
      const res = await fetchFn(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
      return await res.json();
    } catch (e) {
      error = e;
    }
  }
  throw error;
}

export const loadCatalog = async () => expandCatalog(await fetchCatalog());

/** Las cartas ocultas (`hidden`) también están en `printings`, para no perder las que ya se tienen. */
export function expandCatalog(c) {
  const editions = new Map(c.editions.map(([id, title, , , block], order) => [id, { id, title, order, block: block ?? null }]));
  const sagas = new Map(Object.entries(c.sagas ?? {}).flatMap(([saga, ids]) => ids.map((id) => [id, saga])));
  const uniqueIds = new Set(c.unique ?? []);
  const basicGoldIds = new Set(c.basicGolds ?? []);
  const printings = new Map();
  const sagasByCardKey = new Map();
  const cardKey = (name) => norm(name).replace(/[^a-z0-9ñ]+/g, ' ').trim().replace(/ carta texturizada$/, '');
  const add = (p, hidden) => {
    const [id, ed, number, name, rarity, race, type, cost, damage, ability, flavour, image, key] = p;
    const edition = editions.get(ed);
    const saga = sagas.get(id) ?? '';
    printings.set(id, {
      id, number, name, hidden,
      damage: damage ?? null, ability: ability ?? '', flavour: flavour ?? '', file: `${ed}/${key ?? number}`,
      edition,
      saga,
      rarity: c.rarities[rarity] ?? '', race: c.races[race] ?? '', type: c.types[type] ?? '', cost: cost ?? null,
      image: image ?? imageUrl(ed, number),
      thumb: thumbUrl(ed, key ?? number),
      thumbRaw: thumbRawUrl(ed, key ?? number),
      unique: uniqueIds.has(id),
      basicGold: basicGoldIds.has(id),
    });
    if (!hidden && saga && edition?.block) {
      const k = `${edition.block}|${cardKey(name)}`;
      let set = sagasByCardKey.get(k);
      if (!set) sagasByCardKey.set(k, (set = new Set()));
      set.add(saga);
    }
  };
  for (const p of c.printings) add(p, false);
  for (const p of c.hidden ?? []) add(p, true);
  const extraSagasByCardKey = new Map();
  for (const b of Object.values(c.banlists ?? {})) {
    for (const [saga, keys] of Object.entries(b.allowedExtra?.bySaga ?? {})) {
      for (const k of keys) {
        let set = extraSagasByCardKey.get(k);
        if (!set) extraSagasByCardKey.set(k, (set = new Set()));
        set.add(saga);
      }
    }
  }
  for (const p of printings.values()) {
    if (!p.saga) p.sagas = [];
    else if (p.saga !== 'Halloween' || !p.edition?.block) p.sagas = [p.saga];
    else {
      const k = `${p.edition.block}|${cardKey(p.name)}`;
      p.sagas = [...new Set([p.saga, ...(sagasByCardKey.get(k) ?? []), ...(extraSagasByCardKey.get(k) ?? [])])];
    }
  }
  return {
    editions,
    printings,
    formats: c.formats ?? [],
    banlists: c.banlists ?? {},
    reworks: c.reworks ?? {},
    sagasByCardKey,
  };
}

/**
 * Miniatura de la carta: espejo por jsDelivr, después raw de GitHub, después la original. Sin ninguna, queda
 * un recuadro con `fallbackText`. `img.settled` se resuelve cuando terminó (las exportaciones a imagen lo esperan).
 */
export function cardImage(p, fallbackText = `${p.name} #${p.number}`) {
  const img = document.createElement('img');
  img.crossOrigin = 'anonymous';
  let triedRaw = false, fellBack = false;
  img.settled = new Promise((resolve) => {
    img.onload = resolve;
    img.onerror = () => {
      if (!triedRaw) {
        triedRaw = true;
        img.src = p.thumbRaw;
        return;
      }
      // Sin espejo ni imagen usable (las que solo están en myl.cl): queda el nombre.
      if (fellBack || !p.image) {
        const noimg = document.createElement('span');
        noimg.className = 'noimg';
        noimg.textContent = fallbackText;
        img.replaceWith(noimg);
        return resolve();
      }
      fellBack = true;
      // blog.myl.cl no manda CORS: con crossorigin la imagen no carga (y queda fuera del PNG exportado).
      if (!p.image.startsWith('https://api.myl.cl/')) img.removeAttribute('crossorigin');
      img.src = p.image;
    };
  });
  img.src = p.thumb;
  img.alt = p.name;
  return img;
}
