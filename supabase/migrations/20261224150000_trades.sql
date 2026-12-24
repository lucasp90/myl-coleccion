-- Tratos con otra persona: cartas que doy, cartas que recibo y dinero, todo opcional.
-- Las cartas que doy de un trato pendiente son reservas con "trade_id" (cuentan como
-- reservadas en la web y myl-binder). Al concretarlo se entregan y quedan en trade_items.
create table if not exists public.trades (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  person text not null check (btrim(person) <> ''),
  -- Positivo: me pagan. Negativo: pago yo.
  money numeric(12, 2) not null default 0,
  paid boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  unique (id, owner)
);

create index if not exists trades_owner on public.trades (owner, created_at desc);

create table if not exists public.trade_items (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid(),
  trade_id bigint not null,
  printing_id integer not null,
  -- 'get': recibo. 'give': di (solo en tratos concretados; los pendientes están en reservations).
  direction text not null default 'get' check (direction in ('get', 'give')),
  quantity integer not null check (quantity > 0),
  unique (owner, trade_id, printing_id, direction),
  foreign key (trade_id, owner) references public.trades (id, owner) on delete cascade
);

alter table public.trades enable row level security;
alter table public.trade_items enable row level security;

revoke all on public.trades, public.trade_items from anon, authenticated;
grant select, delete on public.trades, public.trade_items to authenticated;
grant insert (person, money, paid, notes) on public.trades to authenticated;
grant update (person, money, paid, notes) on public.trades to authenticated;
grant insert (trade_id, printing_id, quantity) on public.trade_items to authenticated;
grant update (quantity) on public.trade_items to authenticated;

drop policy if exists "El dueño gestiona sus tratos" on public.trades;
create policy "El dueño gestiona sus tratos" on public.trades
  for all to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid());

drop policy if exists "El dueño gestiona las cartas de sus tratos" on public.trade_items;
create policy "El dueño gestiona las cartas de sus tratos" on public.trade_items
  for all to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid());

-- Reservas de un trato: misma persona y carta pueden tener una reserva suelta y otra por trato.
alter table public.reservations add column if not exists trade_id bigint;
alter table public.reservations drop constraint if exists reservations_trade_fkey;
alter table public.reservations add constraint reservations_trade_fkey
  foreign key (trade_id, owner) references public.trades (id, owner) on delete cascade;
alter table public.reservations drop constraint if exists reservations_owner_printing_id_person_key;
drop index if exists public.reservations_unique;
create unique index reservations_unique
  on public.reservations (owner, printing_id, person, trade_id) nulls not distinct;

-- Aparta copias para una persona o para un trato pendiente (la persona sale del trato).
-- Si hace falta, sube las ofrecidas (hasta las copias que tenés).
drop function if exists public.reserve(integer, text, integer);
create or replace function public.reserve(p_printing_id integer, p_person text, p_quantity integer,
                                          p_trade_id bigint default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.collection;
  taken integer;
  who text := btrim(p_person);
begin
  if p_trade_id is not null then
    select t.person into who from public.trades t
    where t.id = p_trade_id and t.owner = auth.uid() and t.done_at is null;
    if not found then
      raise exception 'Ese trato ya no está pendiente';
    end if;
  end if;
  if p_quantity <= 0 or coalesce(who, '') = '' then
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

  insert into public.reservations as r (owner, printing_id, person, quantity, trade_id)
  values (auth.uid(), p_printing_id, who, p_quantity, p_trade_id)
  on conflict (owner, printing_id, person, trade_id)
  do update set quantity = r.quantity + excluded.quantity;
end;
$$;

revoke execute on function public.reserve(integer, text, integer, bigint) from public, anon;
grant execute on function public.reserve(integer, text, integer, bigint) to authenticated;

-- Si cambia la persona de un trato pendiente, sus reservas la siguen.
create or replace function public.trades_sync_person()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reservations r set person = new.person
  where r.trade_id = new.id and r.owner = new.owner;
  return null;
end;
$$;

drop trigger if exists trades_sync_person on public.trades;
create trigger trades_sync_person
  after update of person on public.trades
  for each row when (old.person is distinct from new.person)
  execute function public.trades_sync_person();

-- Concretar: entrega lo que doy, suma a la colección lo que recibo (y lo descuenta de deseados).
-- El pago se marca aparte con "paid".
create or replace function public.complete_trade(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
begin
  perform 1 from public.trades t
  where t.id = p_id and t.owner = auth.uid() and t.done_at is null
  for update;
  if not found then
    raise exception 'Ese trato ya no está pendiente';
  end if;

  -- Primero lo que recibo: si doy todas las copias de una carta que también recibo,
  -- la fila no se borra y conserva precio y notas.
  for v in
    select i.printing_id, i.quantity from public.trade_items i
    where i.trade_id = p_id and i.owner = auth.uid() and i.direction = 'get'
  loop
    insert into public.collection as c (owner, printing_id, quantity)
    values (auth.uid(), v.printing_id, v.quantity)
    on conflict (owner, printing_id)
    do update set quantity = c.quantity + excluded.quantity, updated_at = now();

    delete from public.wishlist w
    where w.owner = auth.uid() and w.printing_id = v.printing_id and w.quantity <= v.quantity;
    update public.wishlist w set quantity = w.quantity - v.quantity
    where w.owner = auth.uid() and w.printing_id = v.printing_id and w.quantity > v.quantity;
  end loop;

  for v in
    delete from public.reservations r
    where r.trade_id = p_id and r.owner = auth.uid()
    returning r.printing_id, r.quantity
  loop
    insert into public.trade_items (owner, trade_id, printing_id, direction, quantity)
    values (auth.uid(), p_id, v.printing_id, 'give', v.quantity);

    delete from public.collection c
    where c.owner = auth.uid() and c.printing_id = v.printing_id and c.quantity <= v.quantity;
    update public.collection c
    set quantity = c.quantity - v.quantity,
        for_trade = greatest(0, c.for_trade - v.quantity),
        updated_at = now()
    where c.owner = auth.uid() and c.printing_id = v.printing_id and c.quantity > v.quantity;
  end loop;

  update public.trades t set done_at = now() where t.id = p_id;
end;
$$;

revoke execute on function public.complete_trade(bigint) from public, anon;
grant execute on function public.complete_trade(bigint) to authenticated;

-- Igual que en 20261223150000_reservations.sql, pero las reservas que pasan al destino
-- conservan su trato.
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
    select r.id, r.person, r.quantity, r.trade_id from public.reservations r
    where r.owner = auth.uid() and r.printing_id = from_id
    order by r.created_at desc, r.id desc
  loop
    exit when excess <= 0;
    m := least(v.quantity, excess);
    insert into public.reservations as r (owner, printing_id, person, quantity, trade_id)
    values (auth.uid(), to_id, v.person, m, v.trade_id)
    on conflict (owner, printing_id, person, trade_id) do update set quantity = r.quantity + excluded.quantity;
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

-- Igual que en 20261223150000_reservations.sql, pero las reservas de un cambio solo se
-- entregan al concretarlo (así quedan en su historial), no desde Reservas en la v0.18.0.
create or replace function public.deliver_reservation(p_id bigint, p_quantity integer)
returns void
language plpgsql
security invoker
as $$
declare
  v public.reservations;
begin
  if exists (select 1 from public.reservations r where r.id = p_id and r.trade_id is not null) then
    raise exception 'Esa reserva es de un cambio: concretalo en Tratos';
  end if;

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
