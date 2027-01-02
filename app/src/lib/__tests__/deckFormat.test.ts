import {
  basicGoldsInDeck,
  copiesLeft,
  defaultDeckName,
  errorsForItem,
  filterPoolPrintings,
  isPrintingLegalInFormat,
  legalPoolPrintings,
  maxCopiesForCard,
  nextFormatPatch,
  raceMatches,
  shortFormatName,
  validateDeck,
  type CatalogRules,
} from '../deckFormat';
import { Matcher, type Banlist, type CompactCatalog, type Format, type Printing } from '../matcher';

let nextId = 1;
const card = (p: Partial<Printing> = {}): Printing => ({
  id: nextId++,
  editionId: 19,
  editionTitle: 'Espada Sagrada',
  block: 'PB',
  saga: 'Espada Sagrada',
  number: '1',
  name: 'Sir Lancelot',
  rarity: 'Real',
  race: 'Caballero',
  type: 'Aliado',
  cost: 3,
  damage: 3,
  ability: '',
  flavour: '',
  image: '',
  thumb: '',
  unique: false,
  basicGold: false,
  ...p,
});

const pbEdicion: Format = {
  id: 'pb-racial-edicion',
  name: 'Primer Bloque — Racial Edición',
  block: 'PB',
  mode: 'racial-edicion',
  deckSize: 50,
  defaultMaxCopies: 3,
  minAllies: 16,
  initialGold: { required: true, mustBeBasic: true, includedInDeckSize: true },
  reworksReplaceOriginal: true,
  allowedSagas: ['Espada Sagrada', 'Helénica', 'Hijos de Daana', 'Dominios de Ra'],
  races: ['Caballero', 'Faerie', 'Héroe', 'Defensor', 'Faraón'],
  raceToSaga: {
    Caballero: 'Espada Sagrada',
    Faerie: 'Espada Sagrada',
    Héroe: 'Helénica',
    Defensor: 'Hijos de Daana',
    Faraón: 'Dominios de Ra',
  },
  banlistId: 'pb-ed-test',
};

const peLibre: Format = {
  id: 'pe-racial-libre',
  name: 'Primera Era — Racial Libre',
  block: 'PE',
  mode: 'racial-libre',
  deckSize: 50,
  defaultMaxCopies: 3,
  maxCopiesByType: { Talismán: 1, Tótem: 1, Arma: 1, Oro: 1 },
  minAllies: 16,
  initialGold: { required: true, mustBeBasic: true, includedInDeckSize: true },
  reworksReplaceOriginal: true,
  allowedSagas: ['El Reto', 'Mundo Gótico', 'Espíritu de Dragón'],
  races: ['Caballero', 'Campeón'],
  banlistId: 'pe-libre-test',
};

const pbBanlist: Banlist = {
  id: 'pb-ed-test',
  formatId: 'pb-racial-edicion',
  name: 'Test PB',
  effectiveFrom: '2026-12-03',
  source: 'oficial',
  sourceUrl: 'https://blog.myl.cl/test/',
  limits: {
    'PB|felipe ii': 0,
    'PB|melchor': 2,
  },
  byRace: {
    Faerie: { 'PB|taliesin': 1 },
  },
  allowedExtra: {
    bySaga: { 'Espada Sagrada': ['PB|carta extra'] },
  },
};

const emptyRules: CatalogRules = { reworks: {}, sagasByCardKey: new Map() };

/** Arma un mazo legal de 50 cartas (16 Aliados Caballero + 1 Oro Inicial + 33 Oros básicos). */
function legalDeck() {
  const gold = card({ name: 'Oro Básico', type: 'Oro', race: '', rarity: 'Oro Básico', basicGold: true });
  const allies = Array.from({ length: 6 }, (_, i) => ({
    printing: card({ name: `Caballero ${i + 1}`, race: 'Caballero' }),
    quantity: i < 5 ? 3 : 1, // 5*3 + 1 = 16
  }));
  return {
    gold,
    deck: {
      items: [{ printing: gold, quantity: 34 }, ...allies],
      race: 'Caballero',
      initialGoldPrintingId: gold.id,
    },
  };
}

describe('raceMatches', () => {
  it('soporta raza simple, multi-raza y rechaza Sin Raza o vacío', () => {
    expect(raceMatches('Caballero', 'Caballero')).toBe(true);
    expect(raceMatches('Caballero/Héroe', 'Caballero')).toBe(true);
    expect(raceMatches('Campeón / Samurái', 'Campeón')).toBe(true);
    expect(raceMatches('Bestia Faerie', 'Faerie')).toBe(true);
    expect(raceMatches('Sin Raza', 'Caballero')).toBe(false);
    expect(raceMatches('', 'Caballero')).toBe(false);
  });
});

describe('validateDeck', () => {
  it('acepta un mazo legal de 50 cartas con Oro Inicial sin habilidad y 16 Aliados', () => {
    const { deck } = legalDeck();
    const res = validateDeck(deck, pbEdicion, pbBanlist, emptyRules);
    expect(res.legal).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.stats).toEqual({ total: 50, allies: 16, initialGoldValid: true });
  });

  it('exige tamaño exacto de 50, raza válida y Oro Inicial sin habilidad dentro del mazo', () => {
    const { gold, deck } = legalDeck();
    const abilityGold = card({ name: 'Gaitas', type: 'Oro', race: '', basicGold: false });

    const r1 = validateDeck({ ...deck, race: null }, pbEdicion, pbBanlist, emptyRules);
    expect(r1.errors.map((e) => e.code)).toContain('missing_race');

    const r2 = validateDeck({ ...deck, items: [{ printing: gold, quantity: 49 }] }, pbEdicion, pbBanlist, emptyRules);
    expect(r2.errors.map((e) => e.code)).toContain('deck_size');
    expect(r2.errors.map((e) => e.code)).toContain('min_allies');

    const r3 = validateDeck(
      { ...deck, items: [...deck.items, { printing: abilityGold, quantity: 1 }], initialGoldPrintingId: abilityGold.id },
      pbEdicion,
      pbBanlist,
      emptyRules,
    );
    expect(r3.errors.map((e) => e.code)).toContain('initial_gold_not_basic');
    expect(r3.stats.initialGoldValid).toBe(false);

    const r4 = validateDeck({ ...deck, initialGoldPrintingId: 999999 }, pbEdicion, pbBanlist, emptyRules);
    expect(r4.errors.map((e) => e.code)).toContain('initial_gold_not_in_deck');
  });

  it('valida banlist, byRace (Taliesin Faerie vs Defensor), Carta Única y suma de reimpresiones', () => {
    const { gold, deck } = legalDeck();
    const felipe = card({ name: 'Felipe II', race: 'Caballero' });
    const melchorA = card({ name: 'Melchor', race: 'Caballero' });
    const melchorB = card({ name: 'Melchor', race: 'Caballero', editionTitle: 'Aniversario' });
    const uniqueCard = card({ name: 'Carta Única', type: 'Talismán', race: '', unique: true });

    const r = validateDeck(
      {
        ...deck,
        items: [
          { printing: gold, quantity: 28 },
          ...deck.items.slice(1),
          { printing: felipe, quantity: 1 },
          { printing: melchorA, quantity: 2 },
          { printing: melchorB, quantity: 1 },
          { printing: uniqueCard, quantity: 2 },
        ],
      },
      pbEdicion,
      pbBanlist,
      emptyRules,
    );
    const codes = r.errors.map((e) => `${e.code}:${e.cardKey}`);
    expect(codes).toContain('banned:PB|felipe ii');
    expect(codes).toContain('too_many_copies:PB|melchor');
    expect(codes).toContain('too_many_copies:PB|carta unica');

    // Taliesin: limitado a 1 en Faerie, libre (hasta 3) en Defensor
    const taliesinFaerie = card({ name: 'Taliesin', race: 'Faerie', saga: 'Espada Sagrada' });
    const taliesinDefensor = card({ name: 'Taliesin', race: 'Defensor', saga: 'Hijos de Daana' });
    expect(maxCopiesForCard(taliesinFaerie, pbEdicion, pbBanlist, 'Faerie')).toBe(1);
    expect(maxCopiesForCard(taliesinDefensor, pbEdicion, pbBanlist, 'Defensor')).toBe(3);
  });

  it('rechaza versiones obsoletas cuando existe rework vigente y acepta el rework', () => {
    const { gold, deck } = legalDeck();
    const oldVersion = card({ name: 'Tártaro', type: 'Tótem', race: '' });
    const rework = card({ name: 'Tártaro', type: 'Tótem', race: '', rarity: 'Reworks' });
    const rules: CatalogRules = { reworks: { 'PB|tartaro': [rework.id] }, sagasByCardKey: new Map() };

    const rOld = validateDeck(
      { ...deck, items: [{ printing: gold, quantity: 33 }, ...deck.items.slice(1), { printing: oldVersion, quantity: 1 }] },
      pbEdicion,
      pbBanlist,
      rules,
    );
    expect(rOld.errors.map((e) => e.code)).toContain('obsolete_version');

    const rNew = validateDeck(
      { ...deck, items: [{ printing: gold, quantity: 33 }, ...deck.items.slice(1), { printing: rework, quantity: 1 }] },
      pbEdicion,
      pbBanlist,
      rules,
    );
    expect(rNew.legal).toBe(true);
  });

  it('valida pool de edición, reprints por sagasByCardKey y allowedExtra en Racial Edición', () => {
    const { gold, deck } = legalDeck();
    const helenicaTalisman = card({ name: 'Rayo', type: 'Talismán', race: '', saga: 'Helénica' });
    const ariadna = card({ name: 'Ariadna', type: 'Aliado', race: 'Caballero', saga: 'Helénica' });
    const cofradiaReprint = card({ name: 'Plaga', type: 'Talismán', race: '', saga: 'Halloween' });
    const extraCard = card({ name: 'Carta Extra', type: 'Talismán', race: '', saga: 'Halloween' });
    const rules: CatalogRules = {
      reworks: {},
      sagasByCardKey: new Map([['PB|plaga', new Set(['Espada Sagrada', 'Halloween'])]]),
    };

    expect(isPrintingLegalInFormat(helenicaTalisman, pbEdicion, pbBanlist, 'Caballero', rules)).toBe(false);
    expect(isPrintingLegalInFormat(helenicaTalisman, pbEdicion, pbBanlist, null, rules)).toBe(true);
    expect(isPrintingLegalInFormat(ariadna, pbEdicion, pbBanlist, null, rules)).toBe(false);
    expect(isPrintingLegalInFormat(cofradiaReprint, pbEdicion, pbBanlist, 'Caballero', rules)).toBe(true);
    expect(isPrintingLegalInFormat(extraCard, pbEdicion, pbBanlist, 'Caballero', rules)).toBe(true);
    expect(isPrintingLegalInFormat(extraCard, pbEdicion, pbBanlist, null, rules)).toBe(true);

    const r = validateDeck(
      { ...deck, items: [{ printing: gold, quantity: 33 }, ...deck.items.slice(1), { printing: helenicaTalisman, quantity: 1 }] },
      pbEdicion,
      pbBanlist,
      rules,
    );
    expect(r.errors.map((e) => e.code)).toContain('outside_pool');
  });

  it('aplica maxCopiesByType en PE Racial Libre manteniendo Oros básicos ilimitados y multi-raza Campeón', () => {
    const basicGold = card({ block: 'PE', saga: 'Espíritu de Dragón', name: 'Oro PE', type: 'Oro', race: '', basicGold: true });
    const abilityGold = card({ block: 'PE', saga: 'El Reto', name: 'Oro Habil', type: 'Oro', race: '', basicGold: false });
    const talisman = card({ block: 'PE', saga: 'El Reto', name: 'Bola', type: 'Talismán', race: '' });
    const samurai = card({ block: 'PE', saga: 'Espíritu de Dragón', name: 'Samurai', type: 'Aliado', race: 'Campeón / Samurái' });

    expect(maxCopiesForCard(basicGold, peLibre, undefined, 'Campeón')).toBe(Infinity);
    expect(maxCopiesForCard(abilityGold, peLibre, undefined, 'Campeón')).toBe(1);
    expect(maxCopiesForCard(talisman, peLibre, undefined, 'Campeón')).toBe(1);
    expect(maxCopiesForCard(samurai, peLibre, undefined, 'Campeón')).toBe(3);

    const r = validateDeck(
      {
        items: [
          { printing: basicGold, quantity: 31 },
          { printing: samurai, quantity: 3 },
          ...Array.from({ length: 5 }, (_, i) => ({
            printing: card({ block: 'PE', saga: 'Espíritu de Dragón', name: `Camp ${i}`, race: 'Campeón' }),
            quantity: i < 4 ? 3 : 1, // 3 + 12 + 1 = 16
          })),
          { printing: talisman, quantity: 2 },
          { printing: abilityGold, quantity: 1 },
        ],
        race: 'Campeón',
        initialGoldPrintingId: basicGold.id,
      },
      peLibre,
      undefined,
      emptyRules,
    );
    expect(r.errors.map((e) => e.code)).toEqual(['too_many_copies']);
    expect(r.stats.allies).toBe(16);
  });

  it('no cuenta un Oro sin habilidad homónimo contra el límite de copias de un Arma con el mismo nombre', () => {
    const { deck } = legalDeck();
    const goldCimitarra = card({ name: 'Cimitarra Dorada', type: 'Oro', race: '', rarity: 'Oro Básico', basicGold: true });
    const weaponCimitarra = card({ name: 'Cimitarra Dorada', type: 'Arma', race: '', basicGold: false });
    const r = validateDeck(
      {
        ...deck,
        items: [
          { printing: goldCimitarra, quantity: 32 },
          { printing: weaponCimitarra, quantity: 2 },
          ...deck.items.slice(1),
        ],
        initialGoldPrintingId: goldCimitarra.id,
      },
      pbEdicion,
      pbBanlist,
      emptyRules,
    );
    expect(r.legal).toBe(true);
  });

  it('prohíbe impresiones puntuales en bannedPrintings sin prohibir otras impresiones con el mismo nombre', () => {
    const { gold, deck } = legalDeck();
    const cofradia = card({ name: 'Espada Real', editionTitle: 'Cofradía', type: 'Oro', race: '', saga: 'Espada Sagrada' });
    const elReto = card({ name: 'Espada Real', editionTitle: 'El Reto', type: 'Oro', race: '', saga: 'Espada Sagrada' });
    const ban = { ...pbBanlist, bannedPrintings: [cofradia.id] };

    expect(isPrintingLegalInFormat(cofradia, pbEdicion, ban, 'Caballero', emptyRules)).toBe(false);
    expect(isPrintingLegalInFormat(elReto, pbEdicion, ban, 'Caballero', emptyRules)).toBe(true);

    const bad = validateDeck(
      { ...deck, items: [{ printing: gold, quantity: 33 }, ...deck.items.slice(1), { printing: cofradia, quantity: 1 }] },
      pbEdicion,
      ban,
      emptyRules,
    );
    expect(bad.errors.map((e) => e.code)).toContain('banned');

    const ok = validateDeck(
      { ...deck, items: [{ printing: gold, quantity: 33 }, ...deck.items.slice(1), { printing: elReto, quantity: 1 }] },
      pbEdicion,
      ban,
      emptyRules,
    );
    expect(ok.legal).toBe(true);
  });

  it('helpers de UI: basicGoldsInDeck, errorsForItem y nextFormatPatch', () => {
    const g1 = card({ name: 'Oro', type: 'Oro', race: '', basicGold: true });
    const g2 = card({ name: 'Oro Especial', type: 'Oro', race: '', basicGold: false });
    const ally = card({ name: 'Sir Lancelot' });
    expect(basicGoldsInDeck([{ printing: g1, quantity: 3 }, { printing: g2, quantity: 1 }, { printing: ally, quantity: 2 }])).toEqual([g1]);

    const errs = [
      { code: 'banned' as const, message: 'Prohibida por impresión', cardKey: 'PB|oro especial', printingId: g2.id },
      { code: 'too_many_copies' as const, message: 'Demasiadas copias', cardKey: 'PB|sir lancelot' },
      { code: 'too_many_copies' as const, message: 'Cimitarra arma excedida', cardKey: 'PB|oro' },
    ];
    expect(errorsForItem(g2, errs)).toEqual(['Prohibida por impresión']);
    expect(errorsForItem(ally, errs)).toEqual(['Demasiadas copias']);
    expect(errorsForItem(g1, errs)).toEqual([]);

    const peFmt: Format = { ...pbEdicion, id: 'pe-racial-edicion', block: 'PE', races: ['Bárbaro', 'Eterno'] };
    expect(nextFormatPatch({ race: 'Caballero', initial_gold_printing_id: g1.id }, null, [pbEdicion, peFmt])).toEqual({
      format_id: null,
      race: null,
      initial_gold_printing_id: null,
    });
    expect(nextFormatPatch({ race: 'Caballero', initial_gold_printing_id: g1.id }, 'pe-racial-edicion', [pbEdicion, peFmt])).toEqual({
      format_id: 'pe-racial-edicion',
      race: null,
      initial_gold_printing_id: g1.id,
    });
    expect(nextFormatPatch({ race: 'Caballero', initial_gold_printing_id: g1.id }, 'pb-racial-edicion', [pbEdicion, peFmt])).toEqual({
      format_id: 'pb-racial-edicion',
      race: 'Caballero',
      initial_gold_printing_id: g1.id,
    });
  });

  it('Matcher expande unique, basicGolds, reworks, formats, banlists y sagasByCardKey desde CompactCatalog', () => {
    const raw: CompactCatalog = {
      editions: [[19, 'Espada Sagrada', 2, null, 'PB']],
      races: { '1': 'Caballero' },
      rarities: { '4': 'Real', '13': 'Oro Básico' },
      types: { '1': 'Aliado', '5': 'Oro' },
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
    };
    const m = new Matcher(raw);
    expect(m.printings[0].unique).toBe(true);
    expect(m.printings[1].basicGold).toBe(true);
    expect(m.formats).toHaveLength(1);
    expect(m.banlists['pb-ed-test'].limits['PB|felipe ii']).toBe(0);
    expect(m.reworks['PB|sir lancelot']).toEqual([100]);
    expect(m.sagasByCardKey.get('PB|sir lancelot')?.has('Espada Sagrada')).toBe(true);
  });

  it('defaultDeckName, shortFormatName, legalPoolPrintings y filterPoolPrintings', () => {
    expect(shortFormatName(pbEdicion)).toBe('PB Edición');
    expect(defaultDeckName(pbEdicion, 'Caballero')).toBe('Caballero · PB Edición');
    expect(defaultDeckName(pbEdicion, null)).toBe('PB Edición');
    expect(defaultDeckName(null, null)).toBe('Mazo nuevo');

    const allyCost2 = card({ name: 'Sir Bedivere', type: 'Aliado', race: 'Caballero', cost: 2 });
    const allyCost1 = card({ name: 'Sir Percivale', type: 'Aliado', race: 'Caballero', cost: 1 });
    const wrongRace = card({ name: 'Ramsés II', type: 'Aliado', race: 'Faraón', saga: 'Dominios de Ra', cost: 2 });
    const talisman = card({ name: 'Exilio', type: 'Talismán', race: '', cost: 3 });
    const banned = card({ name: 'Felipe II', type: 'Aliado', race: 'Caballero', cost: 2 });
    const gold = card({ name: 'Oro Básico', type: 'Oro', race: '', basicGold: true, cost: null });

    const pool = legalPoolPrintings(
      [gold, talisman, allyCost2, wrongRace, banned, allyCost1],
      pbEdicion,
      pbBanlist,
      'Caballero',
      emptyRules,
    );
    expect(pool.map((p) => p.name)).toEqual(['Sir Percivale', 'Sir Bedivere', 'Exilio', 'Oro Básico']);

    expect(filterPoolPrintings(pool, { type: 'Aliado' }).map((p) => p.name)).toEqual(['Sir Percivale', 'Sir Bedivere']);
    expect(filterPoolPrintings(pool, { query: 'bedi' }).map((p) => p.name)).toEqual(['Sir Bedivere']);
    const have = new Map([['PB|exilio', 2]]);
    expect(filterPoolPrintings(pool, { ownedOnly: true, haveByKey: have }).map((p) => p.name)).toEqual(['Exilio']);

    const v20 = card({ name: 'Alejo', editionTitle: 'Leyendas 2.0', number: '005' });
    const cruzadas = card({ name: 'Alejo', editionTitle: 'Cruzadas', number: '020' });
    expect(filterPoolPrintings([v20, cruzadas], { query: 'Alejo 2.0' }).map((p) => p.id)).toEqual([v20.id]);
  });

  it('copiesLeft agota todas las impresiones de una carta limitada por banlist (Jeroglíficos a 1)', () => {
    const banlist: Banlist = { ...pbBanlist, limits: { ...pbBanlist.limits, 'PB|jeroglificos': 1 } } as Banlist;
    const ra = card({ name: 'Jeroglíficos', type: 'Oro', race: '', saga: 'Dominios de Ra', editionTitle: 'Dominios de Ra' });
    const reprint = card({ name: 'Jeroglíficos', type: 'Oro', race: '', saga: 'Dominios de Ra', editionTitle: 'Kit Faraón' });
    expect(copiesLeft(reprint, [], pbEdicion, banlist, 'Faraón')).toBe(1);
    expect(copiesLeft(reprint, [{ printing: ra, quantity: 1 }], pbEdicion, banlist, 'Faraón')).toBe(0);
    const lancelot = card();
    expect(copiesLeft(lancelot, [{ printing: card(), quantity: 2 }], pbEdicion, banlist, 'Caballero')).toBe(1);
    expect(copiesLeft(lancelot, [{ printing: lancelot, quantity: 4 }], pbEdicion, banlist, 'Caballero')).toBe(0);
    const gold = card({ name: 'Oro', type: 'Oro', race: '', basicGold: true });
    expect(copiesLeft(gold, [{ printing: gold, quantity: 20 }], pbEdicion, banlist, 'Caballero')).toBe(Infinity);
  });

  it('copiesLeft usa el mismo criterio que validateDeck: Carta Única, Oros ilimitados e impresiones prohibidas', () => {
    const unique = card({ name: 'Excalibur', type: 'Arma', race: '', unique: true });
    const reprint = card({ name: 'Excalibur', type: 'Arma', race: '' });
    expect(copiesLeft(reprint, [{ printing: unique, quantity: 1 }], pbEdicion, pbBanlist, 'Caballero')).toBe(0);

    const basic = card({ name: 'Oro', type: 'Oro', race: '', basicGold: true });
    const withAbility = card({ name: 'Oro', type: 'Oro', race: '' });
    expect(copiesLeft(withAbility, [{ printing: basic, quantity: 10 }], pbEdicion, pbBanlist, 'Caballero')).toBe(3);

    const banned = card({ name: 'Percival' });
    const legal = card({ name: 'Percival' });
    const banlist = { ...pbBanlist, bannedPrintings: [banned.id] } as Banlist;
    expect(copiesLeft(legal, [{ printing: banned, quantity: 3 }], pbEdicion, banlist, 'Caballero')).toBe(3);
  });
});
