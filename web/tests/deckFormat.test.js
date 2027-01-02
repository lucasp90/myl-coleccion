import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { expandCatalog } from '../catalog.js';
import {
  basicGoldsInDeck, copiesLeft, defaultDeckName, errorsForItem, filterPoolPrintings, isPrintingLegalInFormat,
  legalPoolPrintings, maxCopiesForCard, nextFormatPatch, raceMatches, shortFormatName, validateDeck,
} from '../deckFormat.js';

let nextId = 1;
const card = (p = {}) => ({
  id: nextId++,
  name: 'Sir Lancelot',
  edition: { id: 19, title: 'Espada Sagrada', block: 'PB' },
  saga: 'Espada Sagrada',
  number: '1',
  rarity: 'Real',
  race: 'Caballero',
  type: 'Aliado',
  cost: 3,
  unique: false,
  basicGold: false,
  ...p,
});

const pbEdicion = {
  id: 'pb-racial-edicion',
  name: 'Primer Bloque — Racial Edición',
  block: 'PB',
  mode: 'racial-edicion',
  deckSize: 50,
  defaultMaxCopies: 3,
  minAllies: 16,
  initialGold: { required: true, mustBeBasic: true, includedInDeckSize: true },
  reworksReplaceOriginal: true,
  allowedSagas: ['Espada Sagrada', 'Helénica', 'Hijos de Daana'],
  races: ['Caballero', 'Faerie', 'Héroe', 'Defensor'],
  raceToSaga: { Caballero: 'Espada Sagrada', Faerie: 'Espada Sagrada', Héroe: 'Helénica', Defensor: 'Hijos de Daana' },
  banlistId: 'pb-ed-test',
};

const pbBanlist = {
  id: 'pb-ed-test',
  formatId: 'pb-racial-edicion',
  limits: { 'PB|felipe ii': 0, 'PB|melchor': 2 },
  byRace: { Faerie: { 'PB|taliesin': 1 } },
  allowedExtra: { bySaga: { 'Espada Sagrada': ['PB|carta extra'] } },
};

const emptyRules = { reworks: {}, sagasByCardKey: new Map() };

function legalDeck() {
  const gold = card({ name: 'Oro Básico', type: 'Oro', race: '', rarity: 'Oro Básico', basicGold: true });
  const allies = Array.from({ length: 6 }, (_, i) => ({
    p: card({ name: `Caballero ${i + 1}`, race: 'Caballero' }),
    quantity: i < 5 ? 3 : 1,
  }));
  return {
    gold,
    deck: {
      items: [{ p: gold, quantity: 34 }, ...allies],
      race: 'Caballero',
      initialGoldPrintingId: gold.id,
    },
  };
}

describe('web/deckFormat', () => {
  it('acepta un mazo legal y valida multi-raza, banlist, byRace, reworks y pool', () => {
    assert.equal(raceMatches('Caballero/Héroe', 'Caballero'), true);
    assert.equal(raceMatches('Sin Raza', 'Caballero'), false);

    const { gold, deck } = legalDeck();
    const ok = validateDeck(deck, pbEdicion, pbBanlist, emptyRules);
    assert.equal(ok.legal, true);
    assert.deepEqual(ok.stats, { total: 50, allies: 16, initialGoldValid: true });

    const felipe = card({ name: 'Felipe II' });
    const oldTartaro = card({ name: 'Tártaro', type: 'Tótem', race: '' });
    const newTartaro = card({ name: 'Tártaro', type: 'Tótem', race: '', rarity: 'Reworks' });
    const helenica = card({ name: 'Rayo', type: 'Talismán', race: '', saga: 'Helénica' });
    const ariadna = card({ name: 'Ariadna', type: 'Aliado', race: 'Caballero', saga: 'Helénica' });
    const extra = card({ name: 'Carta Extra', type: 'Talismán', race: '', saga: 'Halloween' });
    const rules = { reworks: { 'PB|tartaro': [newTartaro.id] }, sagasByCardKey: new Map() };

    assert.equal(isPrintingLegalInFormat(helenica, pbEdicion, pbBanlist, 'Caballero', rules), false);
    assert.equal(isPrintingLegalInFormat(helenica, pbEdicion, pbBanlist, null, rules), true);
    assert.equal(isPrintingLegalInFormat(ariadna, pbEdicion, pbBanlist, null, rules), false);
    assert.equal(isPrintingLegalInFormat(extra, pbEdicion, pbBanlist, 'Caballero', rules), true);
    assert.equal(isPrintingLegalInFormat(extra, pbEdicion, pbBanlist, null, rules), true);
    assert.equal(maxCopiesForCard(card({ name: 'Taliesin', race: 'Faerie' }), pbEdicion, pbBanlist, 'Faerie'), 1);
    assert.equal(maxCopiesForCard(card({ name: 'Taliesin', race: 'Defensor', saga: 'Hijos de Daana' }), pbEdicion, pbBanlist, 'Defensor'), 3);

    const bad = validateDeck(
      {
        ...deck,
        items: [{ p: gold, quantity: 31 }, ...deck.items.slice(1), { p: felipe, quantity: 1 }, { p: oldTartaro, quantity: 1 }, { p: helenica, quantity: 1 }],
      },
      pbEdicion,
      pbBanlist,
      rules,
    );
    assert.equal(bad.legal, false);
    const codes = bad.errors.map((e) => e.code);
    assert.ok(codes.includes('banned'));
    assert.ok(codes.includes('obsolete_version'));
    assert.ok(codes.includes('outside_pool'));

    // Un Oro sin habilidad homónimo no cuenta contra el límite de copias de un Arma con el mismo nombre
    const goldCimitarra = card({ name: 'Cimitarra Dorada', type: 'Oro', race: '', rarity: 'Oro Básico', basicGold: true });
    const weaponCimitarra = card({ name: 'Cimitarra Dorada', type: 'Arma', race: '', basicGold: false });
    const homonymOk = validateDeck(
      {
        ...deck,
        items: [{ p: goldCimitarra, quantity: 32 }, { p: weaponCimitarra, quantity: 2 }, ...deck.items.slice(1)],
        initialGoldPrintingId: goldCimitarra.id,
      },
      pbEdicion,
      pbBanlist,
      emptyRules,
    );
    assert.equal(homonymOk.legal, true);

    // bannedPrintings prohíbe solo esa impresión puntual
    const cofradia = card({ name: 'Espada Real', edition: { id: 61, title: 'Cofradía', block: 'PB' }, type: 'Oro', race: '' });
    const elReto = card({ name: 'Espada Real', edition: { id: 57, title: 'El Reto', block: 'PB' }, type: 'Oro', race: '' });
    const ban = { ...pbBanlist, bannedPrintings: [cofradia.id] };
    assert.equal(isPrintingLegalInFormat(cofradia, pbEdicion, ban, 'Caballero', emptyRules), false);
    assert.equal(isPrintingLegalInFormat(elReto, pbEdicion, ban, 'Caballero', emptyRules), true);

    // Helpers de UI
    assert.deepEqual(basicGoldsInDeck([{ p: gold, quantity: 3 }, { p: cofradia, quantity: 1 }]), [gold]);
    const errs = [
      { code: 'banned', message: 'Prohibida', cardKey: 'PB|espada real', printingId: cofradia.id },
      { code: 'too_many_copies', message: 'Arma homónima excedida', cardKey: 'PB|oro basico' },
    ];
    assert.deepEqual(errorsForItem(cofradia, errs), ['Prohibida']);
    assert.deepEqual(errorsForItem(elReto, errs), []);
    assert.deepEqual(errorsForItem(gold, errs), []);
    assert.deepEqual(
      nextFormatPatch({ race: 'Caballero', initial_gold_printing_id: gold.id }, null, [pbEdicion]),
      { format_id: null, race: null, initial_gold_printing_id: null },
    );
    assert.deepEqual(
      nextFormatPatch({ race: 'Caballero', initial_gold_printing_id: gold.id }, 'pb-racial-edicion', [pbEdicion]),
      { format_id: 'pb-racial-edicion', race: 'Caballero', initial_gold_printing_id: gold.id },
    );
  });

  it('expandCatalog expone unique, basicGold, formats, banlists, reworks y sagasByCardKey', () => {
    const c = expandCatalog({
      editions: [[19, 'Espada Sagrada', 2, null, 'PB']],
      races: { 1: 'Caballero' },
      rarities: { 4: 'Real', 13: 'Oro Básico' },
      types: { 1: 'Aliado', 5: 'Oro' },
      sagas: { 'Espada Sagrada': [100, 101] },
      unique: [100],
      basicGolds: [101],
      reworks: { 'PB|sir lancelot': [100] },
      formats: [pbEdicion],
      banlists: { [pbBanlist.id]: pbBanlist },
      printings: [
        [100, 19, '001', 'Sir Lancelot', 4, 1, 1, 3, 3, 'Carta Única.', ''],
        [101, 19, '002', 'Oro', 13, null, 5, null, null, '', ''],
      ],
    });
    assert.equal(c.printings.get(100).unique, true);
    assert.equal(c.printings.get(101).basicGold, true);
    assert.equal(c.formats.length, 1);
    assert.equal(c.banlists['pb-ed-test'].limits['PB|felipe ii'], 0);
    assert.ok(c.sagasByCardKey.get('PB|sir lancelot').has('Espada Sagrada'));
  });

  it('defaultDeckName, shortFormatName, legalPoolPrintings y filterPoolPrintings', () => {
    assert.equal(shortFormatName(pbEdicion), 'PB Edición');
    assert.equal(defaultDeckName(pbEdicion, 'Caballero'), 'Caballero · PB Edición');
    assert.equal(defaultDeckName(null, null), 'Mazo nuevo');

    const ally2 = card({ name: 'Sir Bedivere', type: 'Aliado', race: 'Caballero', cost: 2 });
    const ally1 = card({ name: 'Sir Percivale', type: 'Aliado', race: 'Caballero', cost: 1 });
    const other = card({ name: 'Ramsés II', type: 'Aliado', race: 'Faraón', saga: 'Dominios de Ra', cost: 2 });
    const talisman = card({ name: 'Exilio', type: 'Talismán', race: '', cost: 3 });
    const gold = card({ name: 'Oro Básico', type: 'Oro', race: '', basicGold: true, cost: null });

    const pool = legalPoolPrintings([gold, talisman, ally2, other, ally1], pbEdicion, pbBanlist, 'Caballero', emptyRules);
    assert.deepEqual(pool.map((p) => p.name), ['Sir Percivale', 'Sir Bedivere', 'Exilio', 'Oro Básico']);
    assert.deepEqual(filterPoolPrintings(pool, { type: 'Aliado' }).map((p) => p.name), ['Sir Percivale', 'Sir Bedivere']);
    assert.deepEqual(filterPoolPrintings(pool, { query: 'exi' }).map((p) => p.name), ['Exilio']);
    assert.deepEqual(
      filterPoolPrintings(pool, { ownedOnly: true, haveByKey: new Map([['PB|exilio', 1]]) }).map((p) => p.name),
      ['Exilio'],
    );

    const v20 = card({ name: 'Alejo', edition: { id: 20, title: 'Leyendas 2.0', block: 'PB' }, number: '005' });
    const cruzadas = card({ name: 'Alejo', edition: { id: 21, title: 'Cruzadas', block: 'PB' }, number: '020' });
    assert.deepEqual(filterPoolPrintings([v20, cruzadas], { query: 'Alejo 2.0' }).map((p) => p.id), [v20.id]);
  });
});

describe('copiesLeft', () => {
  it('agota todas las impresiones de una carta limitada por banlist (Jeroglíficos a 1)', () => {
    const banlist = { ...pbBanlist, limits: { ...pbBanlist.limits, 'PB|jeroglificos': 1 } };
    const ra = card({ name: 'Jeroglíficos', type: 'Oro', race: '', saga: 'Dominios de Ra' });
    const reprint = card({ name: 'Jeroglíficos', type: 'Oro', race: '', saga: 'Dominios de Ra', number: '7' });
    assert.equal(copiesLeft(reprint, [], pbEdicion, banlist, 'Faraón'), 1);
    assert.equal(copiesLeft(reprint, [{ p: ra, quantity: 1 }], pbEdicion, banlist, 'Faraón'), 0);
    const lancelot = card();
    assert.equal(copiesLeft(lancelot, [{ p: card(), quantity: 2 }], pbEdicion, banlist, 'Caballero'), 1);
    assert.equal(copiesLeft(lancelot, [{ p: lancelot, quantity: 4 }], pbEdicion, banlist, 'Caballero'), 0);
    const gold = card({ name: 'Oro', type: 'Oro', race: '', basicGold: true });
    assert.equal(copiesLeft(gold, [{ p: gold, quantity: 20 }], pbEdicion, banlist, 'Caballero'), Infinity);
  });

  it('usa el mismo criterio que validateDeck: Carta Única, Oros ilimitados e impresiones prohibidas', () => {
    const unique = card({ name: 'Excalibur', type: 'Arma', race: '', unique: true });
    const reprint = card({ name: 'Excalibur', type: 'Arma', race: '' });
    assert.equal(copiesLeft(reprint, [{ p: unique, quantity: 1 }], pbEdicion, pbBanlist, 'Caballero'), 0);

    const basic = card({ name: 'Oro', type: 'Oro', race: '', basicGold: true });
    const withAbility = card({ name: 'Oro', type: 'Oro', race: '' });
    assert.equal(copiesLeft(withAbility, [{ p: basic, quantity: 10 }], pbEdicion, pbBanlist, 'Caballero'), 3);

    const banned = card({ name: 'Percival' });
    const legal = card({ name: 'Percival' });
    const banlist = { ...pbBanlist, bannedPrintings: [banned.id] };
    assert.equal(copiesLeft(legal, [{ p: banned, quantity: 3 }], pbEdicion, banlist, 'Caballero'), 3);
  });
});
