import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { downloadCatalog, parseSaved, type SavedCatalog } from './catalogUpdate';
import { Matcher, normalize, type Banlist, type CompactCatalog, type Format, type Printing } from './matcher';
import { fetchCollection, type CollectionRow } from './supabase';

const appVersion = Constants.expoConfig?.version ?? '';
const CHECK_EVERY_MS = 5 * 60_000;

let matcher: Matcher | null = null;
let byId: Map<number, Printing> | null = null;
let etag: string | null = null;
let version = 0;
let checkedAt = 0;
let checking = false;
const listeners = new Set<() => void>();

const savedFile = () => new File(Paths.document, 'catalog.json');

function readSaved(): Matcher | null {
  try {
    const file = savedFile();
    const saved = parseSaved(file.exists ? file.textSync() : null, appVersion);
    if (!saved) return null;
    const built = new Matcher(saved.catalog);
    etag = saved.etag;
    return built;
  } catch {
    return null;
  }
}

/** Construye el índice la primera vez que se usa (~1 s en el teléfono), con la última copia bajada o la del APK. */
export function getMatcher(): Matcher {
  matcher ??= readSaved() ?? new Matcher(require('../../assets/catalog.json') as CompactCatalog);
  return matcher;
}

/** Baja el catálogo si cambió y lo deja para las próximas aperturas. Sin conexión, sigue con el que hay. */
export async function refreshCatalog(): Promise<void> {
  if (checking || Date.now() - checkedAt < CHECK_EVERY_MS) return;
  checking = true;
  try {
    getMatcher();
    const next = await downloadCatalog(etag);
    checkedAt = Date.now();
    if (!next) return;
    matcher = next.matcher;
    byId = null;
    version++;
    listeners.forEach((l) => l());
    const saved: SavedCatalog = { appVersion, etag: next.etag, catalog: next.catalog };
    await savedFile().write(JSON.stringify(saved));
    // Recién con la copia guardada: si falla la escritura, la próxima consulta lo vuelve a bajar.
    etag = next.etag;
  } catch (e) {
    console.warn('No se pudo actualizar el catálogo', e);
  } finally {
    checking = false;
  }
}

/** Cambia cuando se actualiza el catálogo, para recalcular lo que ya está en pantalla. */
export function useCatalogVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
  );
}

export function getPrinting(id: number): Printing | undefined {
  if (!byId) byId = new Map([...getMatcher().printings, ...getMatcher().hidden].map((p) => [p.id, p]));
  return byId.get(id);
}

export function getFormats(): Format[] {
  return getMatcher().formats;
}

export function getBanlist(id: string): Banlist | undefined {
  return getMatcher().banlists[id];
}

/** Todas las impresiones (ediciones) de una carta con el mismo nombre. */
export function otherPrintings(p: Printing): Printing[] {
  const key = normalize(p.name);
  return getMatcher().printings.filter((x) => normalize(x.name) === key);
}

export type Entry = CollectionRow & { printing: Printing };

/** Toda la colección con su impresión, ordenada por nombre. */
export async function fetchEntries(): Promise<Entry[]> {
  return (await fetchCollection())
    .map((r) => ({ ...r, printing: getPrinting(r.printing_id) }))
    .filter((r): r is Entry => Boolean(r.printing))
    .sort((a, b) => a.printing.name.localeCompare(b.printing.name, 'es'));
}
