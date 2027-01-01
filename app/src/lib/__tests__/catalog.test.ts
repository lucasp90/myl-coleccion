import type { CompactCatalog } from '../matcher';

const mockDisk: { text: string | null; full: boolean } = { text: null, full: false };

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.32.0' } } }));
jest.mock('../supabase', () => ({}));
jest.mock('expo-file-system', () => ({
  Paths: { document: '' },
  File: class {
    get exists() {
      return mockDisk.text !== null;
    }
    textSync() {
      return mockDisk.text;
    }
    async write(text: string) {
      if (mockDisk.full) throw new Error('Sin espacio');
      mockDisk.text = text;
    }
  },
}));

const withCard = (id: number, name: string): CompactCatalog => ({
  editions: [[1, 'Producto', 1, null, 'PB']],
  races: {},
  rarities: {},
  types: {},
  printings: [[id, 1, '1', name, null, null, null, null, null, '', '']],
});

/** Como abrir la app de nuevo: el módulo arranca sin nada en memoria. */
function openApp() {
  jest.resetModules();
  return require('../catalog') as typeof import('../catalog');
}

const online = (catalog: CompactCatalog, etag: string) => {
  global.fetch = jest.fn(async () => ({ status: 200, ok: true, headers: { get: () => etag }, json: async () => catalog })) as never;
};
const offline = () => {
  global.fetch = jest.fn(async () => {
    throw new TypeError('Network request failed');
  }) as never;
};

beforeEach(() => {
  mockDisk.text = null;
  mockDisk.full = false;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

it('aplica el catálogo bajado y lo usa sin conexión en la próxima apertura', async () => {
  online(withCard(-7, 'Carta de prueba'), '"b"');
  let app = openApp();
  expect(app.getPrinting(-7)).toBeUndefined();
  await app.refreshCatalog();
  expect(app.getPrinting(-7)?.name).toBe('Carta de prueba');

  offline();
  app = openApp();
  await app.refreshCatalog();
  expect(app.getPrinting(-7)?.name).toBe('Carta de prueba');
});

it('sin conexión ni copia guardada usa el catálogo del APK, y reintenta después', async () => {
  offline();
  const app = openApp();
  await app.refreshCatalog();
  expect(app.getMatcher().printings.length).toBeGreaterThan(8000);
  online(withCard(-7, 'Carta de prueba'), '"b"');
  await app.refreshCatalog();
  expect(app.getPrinting(-7)).toBeDefined();
});

it('no vuelve a consultar enseguida', async () => {
  online(withCard(-7, 'Carta de prueba'), '"b"');
  const app = openApp();
  await app.refreshCatalog();
  await app.refreshCatalog();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

it('si no pudo guardar la copia, la vuelve a bajar y la guarda', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000_000);
  online(withCard(-7, 'Carta de prueba'), '"b"');
  mockDisk.full = true;
  const app = openApp();
  await app.refreshCatalog();
  expect(app.getPrinting(-7)).toBeDefined();
  expect(mockDisk.text).toBeNull();

  mockDisk.full = false;
  now.mockReturnValue(1_000_000_000 + 10 * 60_000);
  await app.refreshCatalog();
  expect(mockDisk.text).toContain('Carta de prueba');
  now.mockRestore();
});
