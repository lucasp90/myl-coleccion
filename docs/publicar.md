# Publicar

## CI

`.github/workflows/ci.yml` corre en cada PR y push a `main`:

- **app:** `npm ci`, `npx tsc --noEmit`, `npx expo lint` y `npm test` dentro de `app/`.
- **web:** `npm test` dentro de `web/`.

`.github/workflows/migrations.yml` corre cuando un PR cambia `supabase/`: aplica todas las migraciones en una base Supabase vacía dentro del runner.

La regla de incluir tests unitarios en cada cambio está en `AGENTS.md`.

## Versión nueva del APK

1. Agregar la entrada al principio de `app/changelog.json`:
   ```json
   { "version": "0.28.0", "date": "2027-01-05", "changes": ["Qué cambia, en una línea por punto."] }
   ```
2. Si hay migración, se aplica sola al mergear a `main` (ver [Modelo de datos](modelo-de-datos.md#agregar-una-migración)). Crear el tag recién cuando el deploy de Supabase terminó bien.
3. Mergear a `main` y crear el tag:
   ```bash
   git tag v0.28.0 && git push origin v0.28.0
   ```
4. `.github/workflows/release.yml`:
   - pone la versión del tag en `app.json` y `versionCode = número de corrida + 10`;
   - `npm run catalog` baja el último `catalog.json` de mitos-y-leyendas-cards;
   - `npx expo prebuild --platform android` y `./gradlew assembleRelease` con Node 22 y Java 17;
   - firma con el keystore de los secrets `ANDROID_KEYSTORE_BASE64` (alias `myl`) y `ANDROID_KEYSTORE_PASSWORD`;
   - crea el release con las notas de `changelog.json` (o notas automáticas si no hay entrada) y sube `myl-coleccion.apk`.
5. Link directo: `https://github.com/lucasp90/myl-coleccion/releases/download/v0.28.0/myl-coleccion.apk`. También se puede seguir el repo con [Obtainium](https://obtainium.imranr.dev/).

La URL y la clave anónima de Supabase y la URL de la carpeta web van en el `env` del workflow.

**Cuándo hace falta un APK nuevo:** cambios de código de la app, del catálogo (va dentro del bundle) o de módulos nativos. Cambios solo de Supabase o de las webs no lo necesitan, salvo que la app use algo nuevo.

## Web simple

`.github/workflows/pages.yml` publica `web/` (con una copia de respaldo del catálogo) en GitHub Pages cuando cambian `web/**` o `app/assets/catalog.json` en `main`. Se puede relanzar con **Run workflow**. A veces falla con `No artifacts named "github-pages"`: se arregla con **Re-run all jobs**.

En Settings → Pages, la fuente tiene que ser **GitHub Actions**; no hay que agregar el workflow sugerido de GitHub (`static.yml`), porque publica el repo crudo.

## Carpeta de Ramses

Netlify compila (`npm run build`, Node 20) y publica `dist/` en cada push a `main` de myl-binder que toque la web.

## Espejo de imágenes

`mitos-y-leyendas-cards/.github/workflows/mirror.yml` corre a los :17 de cada hora (también a mano con **Run workflow**):

- `mirror/mirror.py` lee `catalog.json` (bloques PB y PE) y baja hasta 400 imágenes por corrida, una cada 1,5 s, como WebP de 360 px en `webp/<edition_id>/<número>.webp`.
- Las que fallan quedan en `mirror/failed.txt`.
- `mirror/convert_local.py` convierte a WebP las imágenes originales de `cards/`, que no se modifican.
