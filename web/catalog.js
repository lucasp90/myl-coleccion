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
