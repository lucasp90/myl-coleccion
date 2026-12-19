-- Resta cantidades en lote (escáner en modo "Quitar").
-- items: [{"printing_id": 123, "quantity": 2}, ...]
-- Nunca baja de 0: borra las filas que quedan vacías y ajusta "for_trade" a la nueva cantidad.
-- Devuelve lo que no se pudo quitar porque no estaba: [{"printing_id": 123, "missing": 1}, ...]
create or replace function public.remove_from_collection(items jsonb)
returns jsonb
language plpgsql
security invoker
as $$
declare
  result jsonb;
begin
  -- Bloquea las filas antes de leerlas: con dos guardados simultáneos, el segundo
  -- espera y la consulta siguiente (snapshot nuevo) ve las cantidades ya restadas.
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
  -- Lee la colección previa a este comando: lo que faltaba para cubrir el pedido.
  select coalesce(jsonb_agg(jsonb_build_object('printing_id', r.printing_id,
                                               'missing', r.quantity - coalesce(c.quantity, 0))), '[]'::jsonb)
  from req r
  left join public.collection c on c.owner = auth.uid() and c.printing_id = r.printing_id
  where r.quantity > coalesce(c.quantity, 0)
  into result;
  return result;
end;
$$;

grant execute on function public.remove_from_collection(jsonb) to authenticated;
