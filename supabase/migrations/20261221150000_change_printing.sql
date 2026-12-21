-- Pasa copias de una impresión a otra (corregir una carta mal escaneada o mal cargada).
-- Mueve "copies" copias de from_id a to_id: suma a la fila destino o la crea.
-- Las ofrecidas se quedan en el origen mientras alcancen; el resto pasa al destino.
-- Precio y notas pasan al destino solo si este no tiene.
create or replace function public.change_printing(from_id integer, to_id integer, copies integer)
returns void
language plpgsql
security invoker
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

  insert into public.collection as c (owner, printing_id, quantity, for_trade, price, notes)
  values (auth.uid(), to_id, copies, greatest(0, least(src.for_trade, src.quantity) - left_qty), src.price, src.notes)
  on conflict (owner, printing_id)
  do update set quantity = c.quantity + excluded.quantity,
                for_trade = c.for_trade + excluded.for_trade,
                price = coalesce(c.price, excluded.price),
                notes = coalesce(c.notes, excluded.notes),
                updated_at = now();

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

grant execute on function public.change_printing(integer, integer, integer) to authenticated;
