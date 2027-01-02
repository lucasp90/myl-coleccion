# Modelo de datos (Supabase)

El catálogo de cartas **no** está en la base: las tablas guardan `printing_id` y la app y las webs lo cruzan con `catalog.json`. Todas las tablas tienen `owner uuid` (por defecto `auth.uid()`).

Las migraciones están en `supabase/migrations/`. La integración de GitHub de Supabase ("Deploy to production", rama `main`, working directory `.`) aplica al mergear las que no figuran en `supabase_migrations.schema_migrations`, cada una en una transacción. Ese historial y los logs del deploy en el dashboard registran cuándo se aplicó cada una. Cada migración es idempotente (`if not exists`, `create or replace`).

## Tablas

```mermaid
erDiagram
  collection ||--o{ reservations : "owner, printing_id"
  trades ||--o{ trade_items : "trade_id, owner"
  trades ||--o{ reservations : "trade_id (cartas que doy)"
  collection {
    uuid owner PK
    int printing_id PK
    int quantity
    int for_trade
    numeric price
    text notes
    int reserved
    timestamptz updated_at
  }
  wishlist {
    uuid owner PK
    int printing_id PK
    int quantity
    text notes
  }
  reservations {
    bigint id PK
    int printing_id
    text person
    int quantity
    bigint trade_id
  }
  trades {
    bigint id PK
    text person
    numeric money
    bool paid
    timestamptz done_at
  }
  trade_items {
    bigint id PK
    bigint trade_id
    int printing_id
    text direction
    int quantity
  }
  decks ||--o{ deck_cards : "deck_id"
  decks {
    bigint id PK
    text name
    int cover_printing_id
    timestamptz updated_at
  }
  deck_cards {
    bigint deck_id PK
    int printing_id PK
    int quantity
  }
```

| Tabla | Para qué | Notas |
|---|---|---|
| `collection` | Copias que tengo de cada impresión. | `for_trade`: cuántas ofrezco. `reserved`: suma de las reservas, la mantiene un trigger. `reserved_for` es una columna vieja que solo leen versiones anteriores de la app. |
| `wishlist` | Cartas que busco (Deseados). | `quantity > 0`. |
| `reservations` | Copias apartadas para una persona. | Una fila por carta y persona. Si `trade_id` no es nulo, es una carta que doy en un cambio pendiente. Se borra en cascada con la fila de `collection`. |
| `trades` | Cambios con otra persona: cartas y dinero. | `money` > 0: me pagan; < 0: pago yo; `paid` se marca aparte. `done_at` nulo = pendiente. |
| `trade_items` | Cartas de un cambio. | `direction`: `give` (doy) o `get` (recibo). Las que doy de un cambio pendiente también están como reservas. |
| `decks` | Mazos: listas de cartas con nombre. | No reservan ni cambian la colección. `cover_printing_id`: carta de portada (puede ser nula). Un trigger sube `updated_at` al cambiar sus cartas. |
| `deck_cards` | Cartas de un mazo. | `quantity > 0`; se borra en cascada con el mazo. Si tengo la carta se calcula en la app y la web (ver [App](app.md#mazos)). |

## Seguridad (RLS y permisos)

| Tabla | `anon` | `authenticated` (dueño) |
|---|---|---|
| `collection` | Lee todas las columnas salvo `reserved_for`. | Inserta y edita `quantity`, `for_trade`, `price`, `notes`. No puede escribir `reserved`. |
| `wishlist` | Lee. | Lee y escribe las suyas. |
| `reservations` | Nada. | Lee y borra las suyas; crea solo con `reserve()`. |
| `trades`, `trade_items` | Nada. | Lee y borra; crea y edita solo algunas columnas. `done_at` y `direction` los manejan las funciones. |
| `decks`, `deck_cards` | Nada. | Lee y escribe los suyos; una carta solo puede ir a un mazo propio. |

## Funciones (RPC)

Todas son `security definer`, filtran por `owner = auth.uid()` y solo las puede ejecutar `authenticated`. Si una migración posterior redefine una función, la vigente es la de la migración más nueva.

| Función | Qué hace | Vigente en |
|---|---|---|
| `add_to_collection(items jsonb)` | Suma copias en lote: `[{"printing_id": 1, "quantity": 2}]`. Usada al guardar pendientes. | `20261218150000_collection.sql` |
| `remove_from_collection(items jsonb)` | Resta en lote sin bajar de 0; borra filas vacías, y ajusta `for_trade`. Devuelve lo que faltaba. | `20261223150000_reservations.sql` |
| `change_printing(from_id, to_id, copies)` | Pasa copias a otra impresión (corregir un escaneo). Ofrecidas y reservas se quedan en el origen mientras alcancen; las reservas que pasan conservan su cambio. | `20261224150000_trades.sql` |
| `reserve(printing_id, person, quantity, trade_id)` | Aparta copias para una persona o un cambio; sube `for_trade` si hace falta. | `20261224150000_trades.sql` |
| `deliver_reservation(id, quantity)` | Entrega una reserva suelta: la borra y descuenta copias. No entrega reservas de un cambio. | `20261224150000_trades.sql` |
| `complete_trade(id)` | Concreta un cambio: entrega lo que doy, suma a la colección lo que recibo, lo descuenta de deseados y pone `done_at`. | `20261224150000_trades.sql` |
| `my_reservations()` | Compatibilidad con versiones viejas de la app (`reserved_for`). | `20261222150000_reserved.sql` |

Triggers: `reservations_sync_reserved` recalcula `collection.reserved` y `reserved_for`; `collection_trim_reservations` libera las reservas más nuevas si bajan las copias u ofrecidas por debajo de lo reservado; `trades_sync_person` hace que las reservas de un cambio sigan a la persona si se renombra.

## Cliente

`shared/data.js` concentra todas las consultas y la sesión, y lo usan la app y la web simple (tipos `CollectionRow`, `Reservation`, `Trade`, `TradeItem`, `WishlistRow`, `Deck` en JSDoc). Recibe un cliente de Supabase ya creado: la app lo crea en `app/src/lib/supabase.ts`, con la sesión en AsyncStorage y el token refrescándose mientras la app está activa, y lo expone en `app/src/lib/data.ts`; la web lo importa desde `web/shared`, que es un enlace a `../shared`. Para cambiar de fuente de datos, por ejemplo a una API propia, alcanza con reescribir `shared/data.js` con las mismas funciones. myl-binder tiene sus propias consultas.

## Agregar una migración

1. Crear `supabase/migrations/AAAAMMDDHHMMSS_nombre.sql`, idempotente.
2. Si redefinís una función, copiá la versión vigente completa y explicá en un comentario en qué cambia.
3. Mantener `revoke ... from public, anon` y `grant ... to authenticated` para cada función nueva.
4. El workflow **Migraciones** (`.github/workflows/migrations.yml`) levanta en el PR una base Supabase vacía con `supabase db start` y aplica todas las migraciones. Si una falla, el check falla. No usa el proyecto real ni tiene costo.
5. Al mergear, la integración la aplica en producción. Si el PR también cambia la app, publicar el APK **después** del merge. Si el deploy falla, se ve en el dashboard (Branches → main) y en el PR.
6. No editar una migración ya mergeada: el historial la da por aplicada. Para corregirla, crear otra.

`supabase/config.jsonc` solo sirve para el CLI. La integración no lo aplica a producción porque no tiene una entrada `remotes`.

**Antes de la automatización**, las migraciones se corrían a mano en el SQL Editor. `supabase/historial-inicial.sql` registra esas 8 como aplicadas, y se corre una sola vez antes de activar "Deploy to production".
