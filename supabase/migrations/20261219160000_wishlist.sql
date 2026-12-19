-- Lista de deseados: cartas (impresión puntual) que el dueño busca.
-- Misma seguridad que "collection": lectura pública (la web la muestra), escritura solo del dueño.
create table if not exists public.wishlist (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  printing_id integer not null,
  quantity integer not null default 1 check (quantity > 0),
  notes text,
  created_at timestamptz not null default now(),
  primary key (owner, printing_id)
);

alter table public.wishlist enable row level security;

grant select on public.wishlist to anon, authenticated;
grant insert, update, delete on public.wishlist to authenticated;

drop policy if exists "Deseados visibles públicamente" on public.wishlist;
create policy "Deseados visibles públicamente" on public.wishlist
  for select using (true);

drop policy if exists "El dueño modifica sus deseados" on public.wishlist;
create policy "El dueño modifica sus deseados" on public.wishlist
  for all to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid());
