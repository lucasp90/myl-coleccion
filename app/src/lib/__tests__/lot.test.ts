import { lotSum, lotTotals, proposeLot, type LotSource } from '../lot';
import type { Printing } from '../matcher';

let nextId = 1;
const row = (p: Partial<Printing>, price: number | null = 100, available = 1): LotSource => ({
  printing: { id: nextId++, name: 'Carta', type: 'Aliado', race: 'Sacerdote', saga: 'Dominios de Ra', ...p } as Printing,
  price,
  available,
});

describe('proposeLot', () => {
  it('suma aliados de la raza exacta y armas, tótems y talismanes de sus sagas', () => {
    const sacerdote = row({ name: 'Anubis' });
    const mixto = row({ name: 'Mixto', race: 'Héroe/Sacerdote' });
    const arma = row({ name: 'Cetro', type: 'Arma' });
    const oro = row({ name: 'Oro', type: 'Oro' });
    const otraSaga = row({ name: 'Espada', type: 'Arma', saga: 'Hijos de Daana' });
    const agotada = row({ name: 'Agotada' }, 100, 0);
    expect(proposeLot([sacerdote, mixto, arma, oro, otraSaga, agotada], 'Sacerdote')).toEqual([sacerdote, arma]);
  });
});

describe('lotTotals / lotSum', () => {
  it('no suma las copias sin precio y lo aclara', () => {
    const totals = lotTotals([row({}, 0.1, 3), row({}, null, 2)]);
    expect(totals).toEqual({ sum: 0.3, copies: 5, unpriced: 2 });
    expect(lotSum(totals, null)?.text).toMatch(/^Suma de 3 con precio: /);
  });

  it('tacha la suma solo si el precio por todo es menor', () => {
    const totals = lotTotals([row({}, 1000, 2)]);
    expect(lotSum(totals, 1500)).toMatchObject({ struck: true });
    expect(lotSum(totals, 2000)).toBeNull();
  });
});
