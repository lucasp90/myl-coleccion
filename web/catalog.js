export const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const imageUrl = (ed, num) => `https://api.myl.cl/static/cards/${ed}/${num}.png`;
// WebP de 360 px en el espejo; mientras no esté copiada se usa la original.
const thumbUrl = (ed, num) => `https://cdn.jsdelivr.net/gh/lucasp90/mitos-y-leyendas-cards@main/webp/${ed}/${num}.webp`;
// El mismo archivo desde GitHub: jsDelivr rechaza (403) lo que no tiene en caché porque el repo pasa los 50 MB.
const thumbRawUrl = (ed, num) => `https://raw.githubusercontent.com/lucasp90/mitos-y-leyendas-cards/main/webp/${ed}/${num}.webp`;

export async function loadCatalog() {
  const c = await (await fetch('catalog.json')).json();
  const editions = new Map(c.editions.map(([id, title, , , block], order) => [id, { id, title, order, block: block ?? null }]));
  const sagas = new Map(Object.entries(c.sagas ?? {}).flatMap(([saga, ids]) => ids.map((id) => [id, saga])));
  const printings = new Map();
  for (const p of c.printings) {
    const [id, ed, number, name, rarity, race, type, cost, , , , image, key] = p;
    printings.set(id, {
      id, number, name,
      edition: editions.get(ed),
      saga: sagas.get(id) ?? '',
      rarity: c.rarities[rarity] ?? '', race: c.races[race] ?? '', type: c.types[type] ?? '', cost: cost ?? null,
      image: image ?? imageUrl(ed, number),
      thumb: thumbUrl(ed, key ?? number),
      thumbRaw: thumbRawUrl(ed, key ?? number),
    });
  }
  return { editions, printings };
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
