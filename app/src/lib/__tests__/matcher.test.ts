import { cardKey, normalize, parseCollectorNumber } from '../matcher';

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
