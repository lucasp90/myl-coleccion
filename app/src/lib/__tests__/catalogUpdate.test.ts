import { downloadCatalog, parseSaved } from '../catalogUpdate';
import type { CompactCatalog } from '../matcher';

const catalog: CompactCatalog = {
  editions: [[1022, 'Juego Organizado PB', 1, null, 'PB']],
  races: {},
  rarities: {},
  types: {},
  printings: [[7, 1022, '', 'Hesat', null, null, null, 3, 4, '', '']],
};

const reply = (status: number, body: unknown = null, etag: string | null = '"b"') =>
  jest.fn(async () => ({
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => etag },
    json: async () => {
      if (body instanceof Error) throw body;
      return body;
    },
  })) as unknown as jest.MockedFunction<typeof fetch>;

describe('downloadCatalog', () => {
  it('baja el catálogo nuevo listo para buscar', async () => {
    const fetchFn = reply(200, catalog);
    const next = await downloadCatalog('"a"', fetchFn);
    expect(fetchFn.mock.calls[0][1]?.headers).toEqual({ 'If-None-Match': '"a"' });
    expect(next?.etag).toBe('"b"');
    expect(next?.matcher.search('hesat').map((p) => p.id)).toEqual([7]);
  });

  it('sin copia previa no manda etag', async () => {
    const fetchFn = reply(200, catalog);
    await downloadCatalog(null, fetchFn);
    expect(fetchFn.mock.calls[0][1]?.headers).toEqual({});
  });

  it('no cambia nada si es el mismo', async () => {
    expect(await downloadCatalog('"b"', reply(304))).toBeNull();
    expect(await downloadCatalog('"b"', reply(200, catalog))).toBeNull();
  });

  it('rechaza respuestas que dejarían la app sin cartas', async () => {
    await expect(downloadCatalog(null, reply(500))).rejects.toThrow('500');
    await expect(downloadCatalog(null, reply(200, new SyntaxError('cortado')))).rejects.toThrow('cortado');
    await expect(downloadCatalog(null, reply(200, {}))).rejects.toThrow();
    await expect(downloadCatalog(null, reply(200, { ...catalog, printings: [] }))).rejects.toThrow('vacío');
  });
});

describe('parseSaved', () => {
  const saved = { appVersion: '0.32.0', etag: '"b"', catalog };

  it('usa la copia de la misma versión de la app', () => {
    expect(parseSaved(JSON.stringify(saved), '0.32.0')).toEqual(saved);
  });

  it('descarta la de otra versión, la cortada y la que falta', () => {
    expect(parseSaved(JSON.stringify(saved), '0.33.0')).toBeNull();
    expect(parseSaved(JSON.stringify(saved).slice(0, -20), '0.32.0')).toBeNull();
    expect(parseSaved(null, '0.32.0')).toBeNull();
  });
});
