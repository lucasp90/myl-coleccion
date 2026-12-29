# Catálogo

`catalog/build_catalog.py` genera dos archivos:

| Archivo | Uso |
|---|---|
| `catalog/dist/catalog.json` | Catálogo completo y legible, para depurar y para `fetch_fandom.py`. |
| `app/assets/catalog.json` | Formato compacto que usan la app, `web/` (por symlink) y, vía GitHub Pages, myl-binder y el espejo. |

```bash
python3 catalog/build_catalog.py            # usa la caché de catalog/raw/
python3 catalog/build_catalog.py --refresh  # vuelve a bajar todo
```

## Fuentes

| Fuente | Script | Qué aporta |
|---|---|---|
| api.myl.cl (`/cards/edition/<slug>`) | `build_catalog.py` | Base del catálogo: ediciones, cartas, textos e imágenes. Respuestas cacheadas en `catalog/raw/`. Se conservan los bloques `PB` y `PE`. |
| myl.cl (`/api`) | `fetch_mylcl.py` → `catalog/mylcl.json` | Todo Primer Bloque con nombres y textos oficiales. Completa impresiones faltantes y crea productos nuevos (id `2000 + producto`). Se corre a mano. |
| blog.myl.cl, jugamyl | a mano → `catalog/blog_editions.json` | Productos recientes que la API no tiene (ids desde 1001). |
| myl.fandom.com | `fetch_fandom.py` → `catalog/blog_editions.json` | Productos de Primera Era: Leyendas PE 4.0, Set Clásico, Tinieblas, Abismo. Se corre a mano y necesita `dist/catalog.json`. |

Orden para sumar un producto:
1. Si está en myl.cl: `python3 catalog/fetch_mylcl.py --refresh`.
2. Si es de Primera Era y está en fandom: agregarlo a `EDITIONS` en `fetch_fandom.py` y correrlo.
3. Si no, transcribirlo en `blog_editions.json`.
4. Correr `build_catalog.py` y revisar el diff de `app/assets/catalog.json`.

## Normalización

- **Productos repetidos:** si el mismo producto aparece en varias fuentes, se cruzan por número y nombre (`similar`, `loose_key`) para no duplicar impresiones.
- **Números:** se guarda el número impreso (`"12"`, `"57A"`). Si el número de api.myl.cl o del espejo es otro, va en `key`. Si el total impreso de una carta difiere del de su producto, va en `totals`.
- **Sagas** (lo que la app llama "Edición" en Primer Bloque):
  - Primer Bloque: Espada Sagrada, Helénica, Hijos de Daana, Dominios de Ra y Halloween (productos de borde rojo: Drácula, Inferno, Colmillos del Inframundo). Sale de la raza o del producto; las cartas sin raza heredan la saga de su nombre o la de `MANUAL_SAGA`.
  - Primera Era: El Reto, Mundo Gótico, La Ira del Nahual, Ragnarok, La Cofradía y Espíritu de Dragón. Las reimpresiones toman la saga de la carta original o de su raza. En Tinieblas y Abismo, las cartas sin raza toman la saga del tramo de aliados en el que están (`PE_SAGA_RUNS`); las excepciones van en `PE_MANUAL_SAGA`.

## Formato compacto

Tipo `CompactCatalog` en `app/src/lib/matcher.ts`:

```ts
{
  editions: [id, title, cardCount, printedTotal, block][];
  races: { [id]: "Caballero", ... };
  rarities: { [id]: "Legendaria", ... };
  types: { [id]: "Aliado", ... };
  totals?: { [printingId]: printedTotal };
  sagas?: { [saga]: printingId[] };
  printings: [id, editionId, number, name, rarity, race, type, cost, damage,
              ability, flavour, image?, key?][];
}
```

- `image` solo aparece si no es `https://api.myl.cl/static/cards/<edición>/<número>.png`; `""` = sin imagen.
- La app lo expande a `Printing` (con `editionTitle`, `block`, `saga`, `image` y `thumb`) en `getPrinting()`.

## Después de cambiar el catálogo

- **Web:** se actualiza sola al mergear a `main` (workflow `pages.yml`).
- **Espejo:** copia las imágenes nuevas en las siguientes pasadas horarias (hasta 400 por pasada).
- **App:** hace falta publicar un APK nuevo; el catálogo va dentro del bundle.
- **Colección:** si se borran o renumeran impresiones, las filas de Supabase con esos `printing_id` dejan de verse. Antes, revisar si hay copias cargadas y migrarlas con `change_printing` o un SQL.
