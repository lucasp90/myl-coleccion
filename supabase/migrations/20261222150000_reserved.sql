-- Copias reservadas para vender: se descuentan de las ofrecidas en la carpeta pública,
-- que las muestra con el badge "Reservada". "reserved_for" (para quién) es privado:
-- anon y authenticated solo leen las columnas listadas abajo, y el dueño lee sus
-- "reserved_for" con my_reservations().
alter table public.collection
  add column if not exists reserved integer not null default 0 check (reserved >= 0),
  add column if not exists reserved_for text;

revoke select on public.collection from anon, authenticated;
grant select (owner, printing_id, quantity, for_trade, price, notes, updated_at, reserved)
  on public.collection to anon, authenticated;

create or replace function public.my_reservations()
returns table (printing_id integer, reserved_for text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.printing_id, c.reserved_for
  from public.collection c
  where c.owner = auth.uid() and c.reserved_for is not null;
$$;

revoke execute on function public.my_reservations() from public, anon;
grant execute on function public.my_reservations() to authenticated;

-- Igual que en 20261219150000_remove_from_collection.sql, pero también ajusta "reserved".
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
        reserved = least(c.reserved, c.for_trade, c.quantity - r.quantity),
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

-- Igual que en 20261221150000_change_printing.sql, pero las reservadas siguen la misma
-- regla que las ofrecidas: se quedan en el origen mientras alcancen y el resto pasa al destino.
-- Security definer porque lee "reserved_for"; todas las consultas filtran por owner = auth.uid().
create or replace function public.change_printing(from_id integer, to_id integer, copies integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  src public.collection;
  left_qty integer;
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

  insert into public.collection as c (owner, printing_id, quantity, for_trade, price, notes, reserved, reserved_for)
  values (auth.uid(), to_id, copies,
          greatest(0, least(src.for_trade, src.quantity) - left_qty), src.price, src.notes,
          greatest(0, least(src.reserved, src.for_trade, src.quantity) - left_qty),
          case when least(src.reserved, src.for_trade, src.quantity) > left_qty then src.reserved_for end)
  on conflict (owner, printing_id)
  do update set quantity = c.quantity + excluded.quantity,
                for_trade = c.for_trade + excluded.for_trade,
                price = coalesce(c.price, excluded.price),
                notes = coalesce(c.notes, excluded.notes),
                reserved = c.reserved + excluded.reserved,
                -- Si las dos versiones tenían reservas para personas distintas, quedan las dos.
                reserved_for = case
                  when c.reserved_for is null or excluded.reserved_for is null or c.reserved_for = excluded.reserved_for
                    then coalesce(c.reserved_for, excluded.reserved_for)
                  else c.reserved_for || ', ' || excluded.reserved_for
                end,
                updated_at = now();

  if left_qty = 0 then
    delete from public.collection c where c.owner = auth.uid() and c.printing_id = from_id;
  else
    update public.collection c
    set quantity = left_qty,
        for_trade = least(c.for_trade, left_qty),
        reserved = least(c.reserved, c.for_trade, left_qty),
        reserved_for = case when least(c.reserved, c.for_trade, left_qty) > 0 then c.reserved_for end,
        updated_at = now()
    where c.owner = auth.uid() and c.printing_id = from_id;
  end if;
end;
$$;

revoke execute on function public.change_printing(integer, integer, integer) from public, anon;
grant execute on function public.change_printing(integer, integer, integer) to authenticated;
