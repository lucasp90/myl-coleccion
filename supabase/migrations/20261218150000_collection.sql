-- Esquema de la colección. Ejecutar una vez en Supabase → SQL Editor.
-- El catálogo de cartas no vive en la base: la app y la web usan catalog.json
-- y la colección solo guarda el id de impresión (printing_id) de api.myl.cl.

create table if not exists public.collection (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  printing_id integer not null,
  quantity integer not null default 1 check (quantity >= 0),
  for_trade integer not null default 0 check (for_trade >= 0),
  price numeric(10, 2),
  notes text,
  updated_at timestamptz not null default now(),
  primary key (owner, printing_id)
);

alter table public.collection enable row level security;

grant select on public.collection to anon, authenticated;
grant insert, update, delete on public.collection to authenticated;

drop policy if exists "Colección visible públicamente" on public.collection;
create policy "Colección visible públicamente" on public.collection
  for select using (true);

drop policy if exists "El dueño modifica su colección" on public.collection;
create policy "El dueño modifica su colección" on public.collection
  for all to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid());

-- Suma cantidades en lote (usado por el escáner).
-- items: [{"printing_id": 123, "quantity": 2}, ...]
create or replace function public.add_to_collection(items jsonb)
returns void
language sql
security invoker
as $$
  insert into public.collection (owner, printing_id, quantity)
  select auth.uid(), (i ->> 'printing_id')::integer, sum((i ->> 'quantity')::integer)
  from jsonb_array_elements(items) as i
  group by 2
  on conflict (owner, printing_id)
  do update set quantity = public.collection.quantity + excluded.quantity,
                updated_at = now();
$$;

grant execute on function public.add_to_collection(jsonb) to authenticated;
