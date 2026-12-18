# myl-coleccion

Colección personal de Mitos y Leyendas: escáner Android, catálogo normalizado y web de la carpeta.

| Carpeta | Qué hay |
|---|---|
| `catalog/` | `build_catalog.py`: baja todas las ediciones de api.myl.cl y genera `app/assets/catalog.json` (ediciones, razas, rarezas, tipos e impresiones). |
| `app/` | App Expo (Android): escáner OCR en el dispositivo, búsqueda, lista de pendientes y colección en Supabase. |
| `supabase/schema.sql` | Tabla `collection` con RLS (lectura pública, escritura del dueño) y RPC `add_to_collection`. |
| `web/` | Web estática: carpeta 3×3, lista, filtros, exportar Excel y PNG. Se publica en GitHub Pages. |

## Uso

```bash
python3 catalog/build_catalog.py          # regenerar catálogo
cd app && npm ci && cp ../.env.example .env  # completar claves de Supabase
npx expo run:android                       # build de desarrollo
```

Supabase: crear proyecto, ejecutar `supabase/schema.sql`, crear tu usuario (Auth) y completar `web/config.js` con URL, anon key y tu `ownerId`.
