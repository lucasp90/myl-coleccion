# Arquitectura

## Componentes

| Pieza | Tecnología | Responsabilidad |
|---|---|---|
| App Android | Expo SDK 58, Expo Router, React Native 0.88, TypeScript | Escanear y buscar cartas, editar colección, deseados, reservas y cambios, armar lotes. |
| Catálogo | JSON + Node 20 y Python 3 en mitos-y-leyendas-cards | Datos de cada carta en `data/`; genera `catalog.json` e importa cartas nuevas. |
| Base de datos | Supabase (Postgres + Auth) | Colección, deseados, reservas y tratos del dueño. |
| Web simple | HTML + JS sin build (`web/`) | Carpeta 3×3 y lista, exportar Excel, PNG y PDF, mazos y gestor de cartas. Es la "Carpeta web" que abre la app. |
| Carpeta de Ramses | React 18 + Vite (`myl-binder`) | Galería de solo lectura agrupada por edición y saga, con selección para compartir. |
| Espejo de imágenes | Python + Pillow en GitHub Actions | Copia imágenes del catálogo como WebP de 360 px. |

## Flujo de datos

1. Los datos se editan en `mitos-y-leyendas-cards/data/` (gestor o a mano) y `catalogo.yml` genera ahí `catalog.json` (ver [Catálogo](catalogo.md)).
2. El APK incluye una copia, `app/assets/catalog.json`, que `release.yml` actualiza antes de compilar (`require` en `app/src/lib/catalog.ts`). Al abrirse o volver a primer plano, `refreshCatalog()` baja el de `main` si cambió (ETag) y lo guarda en el teléfono; al instalar otra versión se descarta esa copia y se parte de la del APK. El matcher del escáner y la búsqueda se arman con él al primer uso.
3. Al escanear o buscar, las cartas quedan en una lista de **pendientes** en memoria (`app/src/lib/pending.tsx`). Al guardar se llama a `add_to_collection` o `remove_from_collection` en Supabase.
4. Al mergear a `main`, `pages.yml` publica `web/` en `https://lucasp90.github.io/myl-coleccion/`.
5. La web simple y myl-binder bajan `catalog.json` de `main` de mitos-y-leyendas-cards por raw.githubusercontent.com (respaldo: la copia publicada en Pages) y leen `collection` y `wishlist` de Supabase con la clave anónima, filtrando por el `owner` configurado.
6. El espejo (`mirror.yml`, a los :17 de cada hora) lee ese mismo `catalog.json` y copia hasta 400 imágenes por pasada a `webp/<edition_id>/<número>.webp`.

## Identificadores

- `printing_id`: id de la impresión (carta en un producto). Es la clave que une Supabase con el catálogo.
  - Productos de api.myl.cl: el id que da la API.
  - Productos agregados desde blog o fandom (`blog_editions.json`): ids de edición desde 1001 y de impresión `edición × 1000 + n` (por ejemplo 1001001).
  - Cartas agregadas con el gestor: al azar desde 1500000000; productos, desde 10000.
  - Productos que solo están en myl.cl: edición `2000 + id de producto de myl.cl`.
- `owner`: `auth.users.id` del dueño. Las webs muestran el de la configuración (`ownerId` / `VITE_OWNER_ID`).

## Imágenes

Orden de carga en la app (`app/src/components/CardImage.tsx`) y en las webs:

1. WebP del espejo por jsDelivr (`cdn.jsdelivr.net/gh/lucasp90/mitos-y-leyendas-cards@main/webp/...`).
2. Si falla, el mismo archivo desde raw.githubusercontent.com. jsDelivr responde 403 a lo que no tiene en caché porque el repositorio supera los 50 MB.
3. Si el espejo todavía no la tiene, la imagen original (api.myl.cl, blog o fandom).

## Seguridad

- La clave anónima de Supabase es pública (está en `web/config.js`, en myl-binder y en `release.yml`). La protección la dan las políticas RLS.
- `collection` y `wishlist` son legibles por cualquiera; solo el dueño escribe.
- Reservas y tratos solo los ve el dueño. La web ve únicamente la cantidad reservada (`collection.reserved`), nunca para quién.
