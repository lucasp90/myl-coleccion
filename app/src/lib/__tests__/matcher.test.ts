import { cardKey, Matcher, normalize, parseCollectorNumber } from '../matcher';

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
