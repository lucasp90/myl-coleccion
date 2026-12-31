-- Portada de cada mazo: la carta que elige el dueño. Si deja de estar en el mazo, la app y la web muestran el dorso.
alter table public.decks add column if not exists cover_printing_id integer;
