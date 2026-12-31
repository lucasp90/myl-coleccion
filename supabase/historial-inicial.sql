-- Se corre una sola vez en el SQL Editor, antes de activar "Deploy to production" en la integración de GitHub.
-- Registra como aplicadas las migraciones que ya se corrieron a mano, para que la integración no las vuelva a ejecutar.
-- No está en migrations/, así que la integración no lo aplica.
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text not null primary key,
  statements text[],
  name text
);

insert into supabase_migrations.schema_migrations (version, name) values
  ('20261218150000', 'collection'),
  ('20261219150000', 'remove_from_collection'),
  ('20261219160000', 'wishlist'),
  ('20261221150000', 'change_printing'),
  ('20261222150000', 'reserved'),
  ('20261223150000', 'reservations'),
  ('20261224150000', 'trades'),
  ('20261231150000', 'decks')
on conflict (version) do nothing;

-- Tiene que mostrar las 8.
select version, name from supabase_migrations.schema_migrations order by version;
