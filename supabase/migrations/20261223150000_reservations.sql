-- Reservas por persona: cada fila aparta copias de una carta para alguien.
-- "collection.reserved" pasa a ser la suma de las reservas de la carta (lo mantiene un
-- trigger), así la web y myl-binder siguen leyendo lo mismo. Solo el dueño ve las reservas.
create table if not exists public.reservations (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid(),
  printing_id integer not null,
  person text not null check (btrim(person) <> ''),
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  unique (owner, printing_id, person),
  foreign key (owner, printing_id) references public.collection (owner, printing_id) on delete cascade
);

create index if not exists reservations_owner_person on public.reservations (owner, person);

alter table public.reservations enable row level security;

revoke all on public.reservations from anon, authenticated;
grant select, delete on public.reservations to authenticated;

drop policy if exists "El dueño ve y libera sus reservas" on public.reservations;
create policy "El dueño ve y libera sus reservas" on public.reservations
  for all to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid());

-- Reservas que ya existían: una por carta, con el "Para quién" tal cual estaba.
insert into public.reservations (owner, printing_id, person, quantity)
select c.owner, c.printing_id, coalesce(nullif(btrim(c.reserved_for), ''), 'Sin nombre'),
       least(c.reserved, c.for_trade, c.quantity)
from public.collection c
where least(c.reserved, c.for_trade, c.quantity) > 0
on conflict (owner, printing_id, person) do nothing;

-- Mantiene "reserved" (y "reserved_for", para las versiones viejas de la app) al día.
create or replace function public.sync_reserved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select distinct x.owner, x.printing_id
    from (select new.owner, new.printing_id where tg_op <> 'DELETE'
          union all
          select old.owner, old.printing_id where tg_op <> 'INSERT') x
  loop
    -- Primero el lock: si otra transacción cambió reservas de la misma carta, la suma de
    -- abajo (con snapshot nuevo, después de esperar) ya ve lo que esa transacción commiteó.
    perform 1 from public.collection c
    where c.owner = r.owner and c.printing_id = r.printing_id
    for update;
    update public.collection c
    set reserved = coalesce((select sum(v.quantity) from public.reservations v
                             where v.owner = r.owner and v.printing_id = r.printing_id), 0),
        reserved_for = (select string_agg(v.person, ', ' order by v.created_at) from public.reservations v
                        where v.owner = r.owner and v.printing_id = r.printing_id)
    where c.owner = r.owner and c.printing_id = r.printing_id;
  end loop;
  return null;
end;
$$;

drop trigger if exists reservations_sync_reserved on public.reservations;
create trigger reservations_sync_reserved
  after insert or update or delete on public.reservations
  for each row execute function public.sync_reserved();

update public.collection c
set reserved = coalesce((select sum(v.quantity) from public.reservations v
                         where v.owner = c.owner and v.printing_id = c.printing_id), 0),
    reserved_for = (select string_agg(v.person, ', ' order by v.created_at) from public.reservations v
                    where v.owner = c.owner and v.printing_id = c.printing_id);

-- "reserved" y "reserved_for" solo los escriben los triggers: la app (también las versiones
-- viejas que editaban la reserva en el detalle) ya no puede cambiarlos y desincronizarlos.
revoke insert, update on public.collection from authenticated;
grant insert (owner, printing_id, quantity, for_trade, price, notes, updated_at) on public.collection to authenticated;
grant update (quantity, for_trade, price, notes, updated_at) on public.collection to authenticated;

-- Igual que en 20261222150000_reserved.sql, pero sin tocar "reserved": lo ajustan los triggers.
create or replace function public.remove_from_collection(items jsonb)
returns jsonb
language plpgsql
security invoker
as $$
declare
  result jsonb;
begin
  perform 1
  from public.collection c
  where c.owner = auth.uid()
    and c.printing_id in (select (i ->> 'printing_id')::integer from jsonb_array_elements(items) as i)
  order by c.printing_id
  for update;

  with req as (
    select (i ->> 'printing_id')::integer as printing_id, sum((i ->> 'quantity')::integer) as quantity
    from jsonb_array_elements(items) as i
    group by 1
    having sum((i ->> 'quantity')::integer) > 0
  ),
  gone as (
    delete from public.collection c
    using req r
    where c.owner = auth.uid() and c.printing_id = r.printing_id and c.quantity <= r.quantity
  ),
  kept as (
    update public.collection c
    set quantity = c.quantity - r.quantity,
        for_trade = least(c.for_trade, c.quantity - r.quantity),
        updated_at = now()
    from req r
    where c.owner = auth.uid() and c.printing_id = r.printing_id and c.quantity > r.quantity
  )
  select coalesce(jsonb_agg(jsonb_build_object('printing_id', r.printing_id,
                                               'missing', r.quantity - coalesce(c.quantity, 0))), '[]'::jsonb)
  from req r
  left join public.collection c on c.owner = auth.uid() and c.printing_id = r.printing_id
  where r.quantity > coalesce(c.quantity, 0)
  into result;
  return result;
end;
$$;

-- Si bajan las copias u ofrecidas por debajo de lo reservado, se liberan primero las reservas más nuevas.
create or replace function public.trim_reservations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  excess integer;
  v record;
begin
  select coalesce(sum(r.quantity), 0) - least(new.quantity, new.for_trade) into excess
  from public.reservations r
  where r.owner = new.owner and r.printing_id = new.printing_id;
  for v in
    select r.id, r.quantity from public.reservations r
    where r.owner = new.owner and r.printing_id = new.printing_id
    order by r.created_at desc, r.id desc
  loop
    exit when excess <= 0;
    if v.quantity <= excess then
      delete from public.reservations r where r.id = v.id;
    else
      update public.reservations r set quantity = r.quantity - excess where r.id = v.id;
    end if;
    excess := excess - v.quantity;
  end loop;
  return null;
end;
$$;

drop trigger if exists collection_trim_reservations on public.collection;
create trigger collection_trim_reservations
  after update of quantity, for_trade on public.collection
  for each row execute function public.trim_reservations();

-- Aparta copias para una persona. Si hace falta, sube las ofrecidas (hasta las copias que tenés).
-- Security definer porque authenticated no puede insertar en reservations directamente.
create or replace function public.reserve(p_printing_id integer, p_person text, p_quantity integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.collection;
  taken integer;
begin
  if p_quantity <= 0 or coalesce(btrim(p_person), '') = '' then
    raise exception 'Falta la persona o la cantidad';
  end if;

  select * into c from public.collection x
  where x.owner = auth.uid() and x.printing_id = p_printing_id
  for update;
  if not found then
    raise exception 'Esa carta no está en tu colección';
  end if;

  select coalesce(sum(r.quantity), 0) into taken
  from public.reservations r
  where r.owner = auth.uid() and r.printing_id = p_printing_id;
  if taken + p_quantity > c.quantity then
    raise exception 'Solo quedan % copias sin reservar', greatest(0, c.quantity - taken);
  end if;

  update public.collection x
  set for_trade = greatest(x.for_trade, taken + p_quantity), updated_at = now()
  where x.owner = auth.uid() and x.printing_id = p_printing_id and x.for_trade < taken + p_quantity;

  insert into public.reservations (owner, printing_id, person, quantity)
  values (auth.uid(), p_printing_id, btrim(p_person), p_quantity)
  on conflict (owner, printing_id, person)
  do update set quantity = public.reservations.quantity + excluded.quantity;
end;
$$;

revoke execute on function public.reserve(integer, text, integer) from public, anon;
grant execute on function public.reserve(integer, text, integer) to authenticated;

-- Entregada: borra la reserva y descuenta esas copias de la colección (y de las ofrecidas).
-- p_quantity es lo que el usuario confirmó; si la reserva cambió mientras tanto, no se entrega.
create or replace function public.deliver_reservation(p_id bigint, p_quantity integer)
returns void
language plpgsql
security invoker
as $$
declare
  v public.reservations;
begin
  delete from public.reservations r
  where r.id = p_id and r.owner = auth.uid() and r.quantity = p_quantity
  returning * into v;
  if not found then
    raise exception 'La reserva cambió; actualizá la lista y volvé a intentar';
  end if;

  delete from public.collection c
  where c.owner = auth.uid() and c.printing_id = v.printing_id and c.quantity <= v.quantity;

  update public.collection c
  set quantity = c.quantity - v.quantity,
      for_trade = greatest(0, c.for_trade - v.quantity),
      updated_at = now()
  where c.owner = auth.uid() and c.printing_id = v.printing_id and c.quantity > v.quantity;
end;
$$;

revoke execute on function public.deliver_reservation(bigint, integer) from public, anon;
grant execute on function public.deliver_reservation(bigint, integer) to authenticated;

-- Igual que en 20261222150000_reserved.sql, pero las reservas que no entran en el origen
-- pasan al destino (las más nuevas primero) en lugar de juntarse en "reserved_for".
create or replace function public.change_printing(from_id integer, to_id integer, copies integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  src public.collection;
  left_qty integer;
  excess integer;
  v record;
  m integer;
begin
  if from_id = to_id or copies <= 0 then
    return;
  end if;

  perform 1
  from public.collection c
  where c.owner = auth.uid() and c.printing_id in (from_id, to_id)
  order by c.printing_id
  for update;

  select * into src from public.collection c where c.owner = auth.uid() and c.printing_id = from_id;
  if not found or src.quantity < copies then
    raise exception 'No tenés % copias de esa carta', copies;
  end if;
  left_qty := src.quantity - copies;

  insert into public.collection as c (owner, printing_id, quantity, for_trade, price, notes)
  values (auth.uid(), to_id, copies,
          greatest(0, least(src.for_trade, src.quantity) - left_qty), src.price, src.notes)
  on conflict (owner, printing_id)
  do update set quantity = c.quantity + excluded.quantity,
                for_trade = c.for_trade + excluded.for_trade,
                price = coalesce(c.price, excluded.price),
                notes = coalesce(c.notes, excluded.notes),
                updated_at = now();

  select coalesce(sum(r.quantity), 0) - least(src.for_trade, left_qty) into excess
  from public.reservations r
  where r.owner = auth.uid() and r.printing_id = from_id;
  for v in
    select r.id, r.person, r.quantity from public.reservations r
    where r.owner = auth.uid() and r.printing_id = from_id
    order by r.created_at desc, r.id desc
  loop
    exit when excess <= 0;
    m := least(v.quantity, excess);
    insert into public.reservations as r (owner, printing_id, person, quantity)
    values (auth.uid(), to_id, v.person, m)
    on conflict (owner, printing_id, person) do update set quantity = r.quantity + excluded.quantity;
    if m = v.quantity then
      delete from public.reservations r where r.id = v.id;
    else
      update public.reservations r set quantity = r.quantity - m where r.id = v.id;
    end if;
    excess := excess - m;
  end loop;

  if left_qty = 0 then
    delete from public.collection c where c.owner = auth.uid() and c.printing_id = from_id;
  else
    update public.collection c
    set quantity = left_qty,
        for_trade = least(c.for_trade, left_qty),
        updated_at = now()
    where c.owner = auth.uid() and c.printing_id = from_id;
  end if;
end;
$$;

revoke execute on function public.change_printing(integer, integer, integer) from public, anon;
grant execute on function public.change_printing(integer, integer, integer) to authenticated;
