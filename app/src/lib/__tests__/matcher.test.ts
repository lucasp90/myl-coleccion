import { cardKey, Matcher, matchesSaga, normalize, parseCollectorNumber, printingSagas } from '../matcher';

describe('normalize', () => {
  it('saca acentos (también el de la ñ), mayúsculas y signos', () => {
    expect(normalize('  ¡Ñandú, José!  ')).toBe('nandu jose');
  });
});

describe('cardKey', () => {
  it('junta la versión texturizada con la carta común', () => {
    expect(cardKey('Draig Ifanc Carta Texturizada')).toBe(cardKey('Draig ifanc'));
  });
});

describe('parseCollectorNumber', () => {
  it('lee "12 - 236" y "12/236"', () => {
    expect(parseCollectorNumber('12 - 236')).toEqual([12, 236]);
    expect(parseCollectorNumber('12/236')).toEqual([12, 236]);
  });

  it('lee la variante de los artes alternativos', () => {
    expect(parseCollectorNumber('15A - 15')).toEqual([15, 15, 'A']);
    expect(parseCollectorNumber('57-25 A')).toEqual([57, 25, 'A']);
  });

  it('no toma el número del código de edición', () => {
    expect(parseCollectorNumber('LPB4 - 355/320')).toEqual([355, 320]);
  });

  it('devuelve null si no hay número', () => {
    expect(parseCollectorNumber('Sin número')).toBeNull();
  });
});

describe('cartas ocultas', () => {
  it('no se buscan, pero quedan disponibles con sus datos', () => {
    const matcher = new Matcher({
      editions: [[21, 'Dominios de Ra', 1, null, 'PB']],
      races: {},
      rarities: {},
      types: { '1': 'Aliado' },
      printings: [[5, 21, '1', 'Anubis', null, null, 1, null, null, '', '']],
      hidden: [[6, 21, '2', 'Anubis falso', null, null, 1, null, null, '', '']],
    });
    expect(matcher.search('anubis').map((p) => p.id)).toEqual([5]);
    expect(matcher.hidden).toMatchObject([{ id: 6, name: 'Anubis falso', editionTitle: 'Dominios de Ra', type: 'Aliado' }]);
  });
});

it('una carta sin textos no impide armar el índice', () => {
  const matcher = new Matcher({
    editions: [[21, 'Dominios de Ra', 1, null, 'PB']], races: {}, rarities: {}, types: {},
    printings: [[5, 21, '1', 'Anubis', null, null, null, null, null, null, null]],
  });
  expect(matcher.search('anubis')).toMatchObject([{ id: 5, ability: '', flavour: '' }]);
});

it('ocultar una carta no cambia el total impreso con el que se reconocen las demás', () => {
  const row = (id: number, number: string, name: string) => [id, 21, number, name, null, null, null, null, null, '', ''] as [number, number, string, string, null, null, null, null, null, string, string];
  const matcher = new Matcher({
    editions: [[21, 'Kemet', 11, null, 'PB']], races: {}, rarities: {}, types: {},
    printings: [row(5, '1', 'Anubis')],
    hidden: [row(6, '2', 'Falsa')],
  });
  expect(matcher.match(['1/12'])[0]?.printing.id).toBe(5);
});

describe('sagas de búsqueda en cartas Halloween', () => {
  it('incluye la edición racial para reprints y excepciones sin sacar la carta de Halloween', () => {
    const row = (id: number, ed: number, number: string, name: string) =>
      [id, ed, number, name, null, null, null, null, null, '', ''] as [
        number,
        number,
        string,
        string,
        null,
        null,
        null,
        null,
        null,
        string,
        string,
      ];
    const matcher = new Matcher({
      editions: [
        [19, 'Espada Sagrada', 1, null, 'PB'],
        [111, 'Drácula', 2, null, 'PB'],
        [145, 'Inferno', 1, null, 'PB'],
      ],
      races: {},
      rarities: {},
      types: {},
      sagas: {
        'Espada Sagrada': [1],
        Halloween: [2, 3, 4],
      },
      banlists: {
        'pb-racial-edicion': {
          id: 'pb-racial-edicion',
          formatId: 'pb-racial-edicion',
          name: 'Racial Edición',
          effectiveFrom: '2026-01-01',
          source: 'oficial',
          sourceUrl: 'https://blog.myl.cl/',
          limits: {},
          allowedExtra: { bySaga: { 'Espada Sagrada': ['PB|fenex'] } },
        },
      },
      printings: [
        row(1, 19, '1', 'Capa de Invisibilidad'),
        row(2, 111, '1', 'Capa de Invisibilidad'),
        row(3, 145, '1', 'Fenex'),
        row(4, 111, '2', 'Renfield'),
      ],
    });
    const byId = new Map(matcher.printings.map((p) => [p.id, p]));
    expect(printingSagas(byId.get(1)!)).toEqual(['Espada Sagrada']);
    expect(printingSagas(byId.get(2)!)).toEqual(['Halloween', 'Espada Sagrada']);
    expect(printingSagas(byId.get(3)!)).toEqual(['Halloween', 'Espada Sagrada']);
    expect(printingSagas(byId.get(4)!)).toEqual(['Halloween']);

    expect(matchesSaga(byId.get(2)!, 'Espada Sagrada')).toBe(true);
    expect(matchesSaga(byId.get(2)!, 'Halloween')).toBe(true);
    expect(matchesSaga(byId.get(1)!, 'Halloween')).toBe(false);
    expect(matchesSaga(byId.get(4)!, 'Espada Sagrada')).toBe(false);
    expect(matchesSaga({ saga: 'Helénica' }, 'Helénica')).toBe(true);
    expect(matchesSaga({ saga: null }, '')).toBe(true);

    expect(matcher.search('fenex espada sagrada').map((p) => p.id)).toEqual([3]);
    expect(matcher.search('fenex halloween').map((p) => p.id)).toEqual([3]);
    expect(matcher.search('capa espada sagrada').map((p) => p.id).sort()).toEqual([1, 2]);
    expect(matcher.search('renfield espada sagrada')).toEqual([]);
  });
});
