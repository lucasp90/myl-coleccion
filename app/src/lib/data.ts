import { createData } from '../../../shared/data';
import { supabase, supabaseConfigured } from './supabase';

export type { CollectionRow, Reservation, WishlistRow, TradeItem, Trade, DeckCard, Deck, Session } from '../../../shared/data';

/** `false` si el APK se compiló sin la URL o la clave de la base. */
export const dataConfigured = supabaseConfigured;

export const {
  getSession,
  onSessionChange,
  signIn,
  signOut,
  addToCollection,
  removeFromCollection,
  changePrinting,
  fetchCollection,
  fetchReservations,
  fetchReservationsWithPrice,
  reserve,
  releaseReservation,
  deliverReservation,
  offerAll,
  setPrices,
  updateRow,
  deleteRow,
  fetchWishlist,
  addToWishlist,
  setWishlistQuantity,
  fetchTrades,
  createTrade,
  updateTrade,
  deleteTrade,
  setTradeGet,
  completeTrade,
  fetchDecks,
  fetchDeck,
  createDeck,
  renameDeck,
  setDeckCover,
  setDeckFormat,
  deleteDeck,
  setDeckCards,
} = createData(supabase);
