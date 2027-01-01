# myl-coleccion

Colección personal de Mitos y Leyendas: escáner Android y web de la carpeta.

Los datos y las imágenes de las cartas viven en [mitos-y-leyendas-cards](https://github.com/lucasp90/mitos-y-leyendas-cards).

Documentación técnica: [docs/](docs/README.md).

| Carpeta | Qué hay |
|---|---|
| `app/` | App Expo (Android): escáner OCR en el dispositivo, búsqueda, lista de pendientes y colección en Supabase. |
| `supabase/migrations/20261218150000_collection.sql` | Tabla `collection` con RLS (lectura pública, escritura del dueño) y RPC `add_to_collection`. |
| `supabase/migrations/20261219150000_remove_from_collection.sql` | RPC `remove_from_collection`: resta en lote (modo Quitar del escáner) sin bajar de 0. |
| `supabase/migrations/20261219160000_wishlist.sql` | Tabla `wishlist` (lista de deseados) con la misma RLS que `collection`. |
| `web/` | Web estática: carpeta 3×3, lista, filtros, exportar Excel y PNG, mazos y gestor de cartas (`cartas.html`). Se publica en GitHub Pages. |

## Uso

```bash
cd app && npm ci && cp ../.env.example .env  # completar claves de Supabase
npm run catalog                            # traer el último catálogo
npx expo run:android                       # build de desarrollo
```

Supabase: vincular el repo (GitHub integration, working directory `.`, "Deploy to production" activo) para que las migraciones de `supabase/migrations/` se apliquen al mergear a `main`. Luego, crear tu usuario (Auth) y completar `web/config.js` con URL, anon key y tu `ownerId`.

## Publicar una versión del APK

`.github/workflows/release.yml` compila el APK firmado y lo publica en GitHub Releases al crear un tag `v*`:

```bash
git tag v0.2.0 && git push origin v0.2.0
```

Necesita dos secrets del repo (Settings → Secrets and variables → Actions):
`ANDROID_KEYSTORE_BASE64` (keystore en base64, alias `myl`) y `ANDROID_KEYSTORE_PASSWORD`.
Para recibir actualizaciones automáticas, agregar el repo en [Obtainium](https://obtainium.imranr.dev/).
