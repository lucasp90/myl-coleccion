-- Formato, raza y Oro Inicial de cada mazo. Todos opcionales para no romper mazos libres ya cargados.
alter table public.decks
  add column if not exists format_id text,
  add column if not exists race text,
  add column if not exists initial_gold_printing_id integer;
