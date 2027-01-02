import { optionState } from '../CardPicker';
import type { Printing } from '../../lib/matcher';

const printing = { id: 1, name: 'Jeroglíficos' } as Printing;

describe('optionState', () => {
  it('sin tope se puede sumar y no se grisa', () => {
    expect(optionState({ printing })).toEqual({ canAdd: true, grayed: false });
    expect(optionState({ printing, max: 2, count: 1 })).toEqual({ canAdd: true, grayed: false });
  });

  it('al máximo y sin copias de esta impresión queda grisada', () => {
    expect(optionState({ printing, max: 0 })).toEqual({ canAdd: false, grayed: true });
    expect(optionState({ printing, max: 0, count: 0 })).toEqual({ canAdd: false, grayed: true });
  });

  it('al máximo pero con copias de esta impresión no se grisa, para poder sacarlas', () => {
    expect(optionState({ printing, max: 0, count: 1 })).toEqual({ canAdd: false, grayed: false });
  });
});
