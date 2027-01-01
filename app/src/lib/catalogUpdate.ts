import { Matcher, type CompactCatalog } from './matcher';

export const CATALOG_URL = 'https://raw.githubusercontent.com/lucasp90/mitos-y-leyendas-cards/main/catalog.json';

const TIMEOUT_MS = 30_000;

/** Copia bajada del catálogo. Va en un solo archivo: si se corta al escribirlo, se descarta entero y se vuelve a bajar. */
export type SavedCatalog = { appVersion: string; etag: string | null; catalog: CompactCatalog };

/** La copia guardada, o null si no sirve. La de otra versión de la app se descarta: el APK nuevo trae un catálogo más reciente. */
export function parseSaved(text: string | null, appVersion: string): SavedCatalog | null {
  if (!text) return null;
  try {
    const saved = JSON.parse(text) as SavedCatalog;
    return saved.appVersion === appVersion && saved.catalog?.printings?.length ? saved : null;
  } catch {
    return null;
  }
}

/** Baja el catálogo si cambió desde `etag`; null si es el mismo. Falla si lo bajado no se puede usar. */
export async function downloadCatalog(
  etag: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<{ etag: string | null; catalog: CompactCatalog; matcher: Matcher } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(CATALOG_URL, { headers: etag ? { 'If-None-Match': etag } : {}, signal: controller.signal });
    if (res.status === 304) return null;
    if (!res.ok) throw new Error(`El catálogo respondió ${res.status}`);
    const next = res.headers.get('etag');
    // Algunas capas de red responden 200 desde su caché en lugar de 304.
    if (etag && next === etag) return null;
    const catalog = (await res.json()) as CompactCatalog;
    const matcher = new Matcher(catalog);
    if (!matcher.printings.length) throw new Error('El catálogo llegó vacío');
    return { etag: next, catalog, matcher };
  } finally {
    clearTimeout(timer);
  }
}
