// @ts-check
/**
 * Acceso a datos de la app y la web: son las únicas consultas a la base. Recibe un cliente de Supabase ya creado,
 * así cada plataforma decide cómo guardar la sesión. Para cambiar de fuente de datos (por ejemplo, una API propia)
 * alcanza con reescribir este archivo manteniendo las mismas funciones.
 */

/** @typedef {any} Client Cliente de `@supabase/supabase-js`. */
/** @typedef {{ user: { id: string; email?: string } }} Session */

/**
 * @typedef {object} CollectionRow
 * @property {number} printing_id
 * @property {number} quantity
 * @property {number} for_trade
 * @property {number | null} price
 * @property {string | null} notes
 * @property {number} reserved Copias ofrecidas apartadas para alguien (suma de `reservations`); no cuentan como disponibles.
 */

/**
 * @typedef {object} Reservation
 * @property {number} id
 * @property {number} printing_id
 * @property {string} person
 * @property {number} quantity
 * @property {number | null} trade_id Si es parte de un cambio pendiente: las cartas que doy.
 */

/** @typedef {{ printing_id: number; quantity: number; notes: string | null }} WishlistRow */
/** @typedef {{ id: number; printing_id: number; direction: 'get' | 'give'; quantity: number }} TradeItem */

/**
 * Cambio con otra persona. `money` > 0: me pagan; < 0: pago yo. Las cartas que doy de un cambio
 * pendiente son reservas con `trade_id`; al concretarlo pasan a `items` con `direction: 'give'`.
 * @typedef {object} Trade
 * @property {number} id
 * @property {string} person
 * @property {number} money
 * @property {boolean} paid
 * @property {string} created_at
 * @property {string | null} done_at
 * @property {TradeItem[]} trade_items
 */

/** @typedef {{ printing_id: number; quantity: number }} DeckCard */

/**
 * @typedef {object} DeckRow
 * @property {number} id
 * @property {string} name
 * @property {string} updated_at
 * @property {number | null} cover_printing_id
 * @property {string | null} format_id
 * @property {string | null} race
 * @property {number | null} initial_gold_printing_id
 */

/** @typedef {DeckRow & { deck_cards: DeckCard[] }} Deck */

/** @typedef {{ format_id?: string | null; race?: string | null; initial_gold_printing_id?: number | null }} DeckFormatPatch */

const DECK_COLS = 'id, name, updated_at, cover_printing_id, format_id, race, initial_gold_printing_id';
const DECK_SELECT = `${DECK_COLS}, deck_cards(printing_id, quantity)`;
const PAGE = 1000;
const BATCH = 200;

/**
 * @template T
 * @param {{ data: T; error: unknown }} result
 * @returns {T}
 */
function check({ data, error }) {
  if (error) throw error;
  return data;
}

const now = () => new Date().toISOString();

/** @param {Client} sb */
export function createData(sb) {
  /** Sesión guardada en el dispositivo: no consulta al servidor de auth (RLS igual filtra por dueño). */
  async function ownerId() {
    const { data } = await sb.auth.getSession();
    return /** @type {string} */ (data.session?.user.id ?? '');
  }

  /**
   * Trae todas las filas de a 1000.
   * @param {(from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>} query
   */
  async function allPages(query) {
    /** @type {any[]} */
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const data = check(await query(from, from + PAGE - 1)) ?? [];
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    return rows;
  }

  return {
    // --- Sesión

    /** @returns {Promise<Session | null>} */
    async getSession() {
      const { data } = await sb.auth.getSession();
      return data.session;
    },

    /**
     * Avisa cada vez que se entra o se sale. Devuelve la función para dejar de escuchar.
     * @param {(session: Session | null) => void} listener
     */
    onSessionChange(listener) {
      const { data } = sb.auth.onAuthStateChange((/** @type {unknown} */ _event, /** @type {Session | null} */ s) => listener(s));
      return () => data.subscription.unsubscribe();
    },

    /**
     * @param {string} email
     * @param {string} password
     * @returns {Promise<Session>}
     */
    async signIn(email, password) {
      return check(await sb.auth.signInWithPassword({ email: email.trim(), password })).session;
    },

    async signOut() {
      await sb.auth.signOut();
    },

    // --- Colección

    /** @param {{ printing_id: number; quantity: number }[]} items */
    async addToCollection(items) {
      check(await sb.rpc('add_to_collection', { items }));
    },

    /**
     * Resta del lote lo que haya; devuelve lo que no estaba en la colección.
     * @param {{ printing_id: number; quantity: number }[]} items
     * @returns {Promise<{ printing_id: number; missing: number }[]>}
     */
    async removeFromCollection(items) {
      return check(await sb.rpc('remove_from_collection', { items })) ?? [];
    },

    /**
     * Pasa `quantity` copias de una impresión a otra de la colección.
     * @param {number} fromId
     * @param {number} toId
     * @param {number} quantity
     */
    async changePrinting(fromId, toId, quantity) {
      check(await sb.rpc('change_printing', { from_id: fromId, to_id: toId, copies: quantity }));
    },

    /** @returns {Promise<CollectionRow[]>} */
    async fetchCollection() {
      const owner = await ownerId();
      return allPages((from, to) =>
        sb.from('collection')
          .select('printing_id, quantity, for_trade, price, notes, reserved')
          .eq('owner', owner)
          .gt('quantity', 0)
          .range(from, to));
    },

    /**
     * Ofrece todas las copias de esas cartas. Agrupa por cantidad para no hacer un pedido por carta.
     * @param {{ printing_id: number; quantity: number }[]} rows
     */
    async offerAll(rows) {
      const owner = await ownerId();
      /** @type {Map<number, number[]>} */
      const byQuantity = new Map();
      for (const r of rows) byQuantity.set(r.quantity, [...(byQuantity.get(r.quantity) ?? []), r.printing_id]);
      for (const [quantity, ids] of byQuantity) {
        for (let i = 0; i < ids.length; i += BATCH) {
          check(await sb.from('collection')
            .update({ for_trade: quantity, updated_at: now() })
            .eq('owner', owner)
            // Si la cantidad cambió en otro dispositivo, esa carta no se toca.
            .eq('quantity', quantity)
            .in('printing_id', ids.slice(i, i + BATCH)));
        }
      }
    },

    /**
     * Mismo precio a muchas cartas, en tandas para no hacer un pedido por carta.
     * @param {number[]} printingIds
     * @param {number | null} price
     */
    async setPrices(printingIds, price) {
      const owner = await ownerId();
      for (let i = 0; i < printingIds.length; i += BATCH) {
        check(await sb.from('collection')
          .update({ price, updated_at: now() })
          .eq('owner', owner)
          .in('printing_id', printingIds.slice(i, i + BATCH)));
      }
    },

    /**
     * @param {number} printingId
     * @param {Partial<CollectionRow>} patch
     */
    async updateRow(printingId, patch) {
      check(await sb.from('collection')
        .update({ ...patch, updated_at: now() })
        .eq('owner', await ownerId())
        .eq('printing_id', printingId));
    },

    /** @param {number} printingId */
    async deleteRow(printingId) {
      check(await sb.from('collection').delete().eq('owner', await ownerId()).eq('printing_id', printingId));
    },

    // --- Carpeta pública (sin login)

    /**
     * Cartas con al menos una copia, de la colección o de deseados de un dueño (o de todos, sin `owner`).
     * @param {'collection' | 'wishlist'} table
     * @param {string} columns
     * @param {string} [owner]
     * @returns {Promise<any[]>}
     */
    async fetchPublicRows(table, columns, owner) {
      return allPages((from, to) => {
        let q = sb.from(table).select(columns).gt('quantity', 0).range(from, to);
        if (owner) q = q.eq('owner', owner);
        return q;
      });
    },

    // --- Reservas

    /**
     * Solo el dueño ve sus reservas (RLS).
     * @returns {Promise<Reservation[]>}
     */
    async fetchReservations() {
      return check(await sb.from('reservations')
        .select('id, printing_id, person, quantity, trade_id')
        .eq('owner', await ownerId())
        .order('created_at')) ?? [];
    },

    /**
     * Reservas con el precio que tiene la carta en la colección, en un solo pedido.
     * @returns {Promise<(Reservation & { price: number | null })[]>}
     */
    async fetchReservationsWithPrice() {
      /** @type {(Reservation & { collection: { price: number | null } | null })[]} */
      const rows = check(await sb.from('reservations')
        .select('id, printing_id, person, quantity, trade_id, collection(price)')
        .eq('owner', await ownerId())
        .order('created_at')) ?? [];
      return rows.map(({ collection, ...r }) => ({ ...r, price: collection?.price ?? null }));
    },

    /**
     * Aparta copias para una persona (o para un cambio pendiente); si hace falta, sube las ofrecidas.
     * @param {number} printingId
     * @param {string} person
     * @param {number} quantity
     * @param {number} [tradeId]
     */
    async reserve(printingId, person, quantity, tradeId) {
      check(await sb.rpc('reserve', {
        p_printing_id: printingId,
        p_person: person,
        p_quantity: quantity,
        ...(tradeId != null ? { p_trade_id: tradeId } : {}),
      }));
    },

    /** @param {number} id */
    async releaseReservation(id) {
      check(await sb.from('reservations').delete().eq('id', id));
    },

    /**
     * Borra la reserva y descuenta esas copias de la colección.
     * @param {number} id
     * @param {number} quantity
     */
    async deliverReservation(id, quantity) {
      check(await sb.rpc('deliver_reservation', { p_id: id, p_quantity: quantity }));
    },

    // --- Deseados

    /** @returns {Promise<WishlistRow[]>} */
    async fetchWishlist() {
      const owner = await ownerId();
      return allPages((from, to) =>
        sb.from('wishlist').select('printing_id, quantity, notes').eq('owner', owner).range(from, to));
    },

    /**
     * Agrega la impresión a deseados; si ya estaba, la deja como está.
     * @param {number} printingId
     */
    async addToWishlist(printingId) {
      check(await sb.from('wishlist')
        .upsert({ printing_id: printingId }, { onConflict: 'owner,printing_id', ignoreDuplicates: true }));
    },

    /**
     * @param {number} printingId
     * @param {number} quantity
     */
    async setWishlistQuantity(printingId, quantity) {
      const owner = await ownerId();
      const query = quantity > 0 ? sb.from('wishlist').update({ quantity }) : sb.from('wishlist').delete();
      check(await query.eq('owner', owner).eq('printing_id', printingId));
    },

    // --- Cambios

    /** @returns {Promise<Trade[]>} */
    async fetchTrades() {
      /** @type {Trade[]} */
      const rows = check(await sb.from('trades')
        .select('id, person, money, paid, created_at, done_at, trade_items(id, printing_id, direction, quantity)')
        .eq('owner', await ownerId())
        .order('created_at', { ascending: false })) ?? [];
      return rows.map((t) => ({ ...t, money: Number(t.money) }));
    },

    /**
     * @param {string} person
     * @returns {Promise<number>}
     */
    async createTrade(person) {
      return check(await sb.from('trades').insert({ person }).select('id').single()).id;
    },

    /**
     * @param {number} id
     * @param {Partial<Pick<Trade, 'person' | 'money' | 'paid'>>} patch
     */
    async updateTrade(id, patch) {
      check(await sb.from('trades').update(patch).eq('id', id));
    },

    /**
     * Borra el cambio; si estaba pendiente, libera las cartas que iba a dar.
     * @param {number} id
     */
    async deleteTrade(id) {
      check(await sb.from('trades').delete().eq('id', id));
    },

    /**
     * Fija cuántas copias de una carta recibo en el cambio (0 la quita). Devuelve la fila guardada, o null si se borró.
     * @param {number} tradeId
     * @param {Pick<TradeItem, 'id'> | undefined} item
     * @param {number} printingId
     * @param {number} quantity
     * @returns {Promise<{ id: number; quantity: number } | null>}
     */
    async setTradeGet(tradeId, item, printingId, quantity) {
      if (item && quantity <= 0) {
        check(await sb.from('trade_items').delete().eq('id', item.id));
        return null;
      }
      return check(item
        ? await sb.from('trade_items').update({ quantity }).eq('id', item.id).select('id, quantity').single()
        : await sb.from('trade_items')
          .insert({ trade_id: tradeId, printing_id: printingId, quantity })
          .select('id, quantity')
          .single());
    },

    /**
     * Entrega las cartas que doy y suma a la colección las que recibo (descontándolas de deseados).
     * @param {number} id
     */
    async completeTrade(id) {
      check(await sb.rpc('complete_trade', { p_id: id }));
    },

    // --- Mazos

    /** @returns {Promise<Deck[]>} */
    async fetchDecks() {
      return check(await sb.from('decks')
        .select(DECK_SELECT)
        .eq('owner', await ownerId())
        .order('updated_at', { ascending: false })) ?? [];
    },

    /**
     * @param {number} id
     * @returns {Promise<Deck>}
     */
    async fetchDeck(id) {
      return check(await sb.from('decks').select(DECK_SELECT).eq('id', id).single());
    },

    /**
     * Crea el mazo vacío y lo devuelve.
     * @param {string} name
     * @param {{ format_id?: string | null; race?: string | null }} [config]
     * @returns {Promise<Deck>}
     */
    async createDeck(name, config) {
      /** @type {{ name: string; format_id?: string; race?: string }} */
      const row = { name };
      if (config?.format_id) row.format_id = config.format_id;
      if (config?.race) row.race = config.race;
      /** @type {DeckRow} */
      const deck = check(await sb.from('decks').insert(row).select(DECK_COLS).single());
      return { ...deck, deck_cards: [] };
    },

    /**
     * @param {number} id
     * @param {string} name
     */
    async renameDeck(id, name) {
      check(await sb.from('decks').update({ name, updated_at: now() }).eq('id', id));
    },

    /**
     * Elige la carta de portada (o ninguna, con `null`).
     * @param {number} id
     * @param {number | null} printingId
     */
    async setDeckCover(id, printingId) {
      check(await sb.from('decks').update({ cover_printing_id: printingId }).eq('id', id));
    },

    /**
     * Configura formato, raza y/o Oro Inicial del mazo.
     * @param {number} id
     * @param {DeckFormatPatch} patch
     */
    async setDeckFormat(id, patch) {
      check(await sb.from('decks').update({ ...patch, updated_at: now() }).eq('id', id));
    },

    /** @param {number} id */
    async deleteDeck(id) {
      check(await sb.from('decks').delete().eq('id', id));
    },

    /**
     * Deja cada impresión con esa cantidad en el mazo; con 0 la saca. No toca la colección.
     * @param {number} deckId
     * @param {DeckCard[]} cards
     */
    async setDeckCards(deckId, cards) {
      const keep = cards.filter((c) => c.quantity > 0).map((c) => ({ deck_id: deckId, ...c }));
      const drop = cards.filter((c) => c.quantity <= 0).map((c) => c.printing_id);
      if (keep.length) check(await sb.from('deck_cards').upsert(keep, { onConflict: 'deck_id,printing_id' }));
      if (drop.length) check(await sb.from('deck_cards').delete().eq('deck_id', deckId).in('printing_id', drop));
    },
  };
}
