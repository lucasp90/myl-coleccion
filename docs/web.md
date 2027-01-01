# Web

Hay dos carpetas web. Las dos leen el catálogo publicado y las tablas `collection` y `wishlist` de Supabase con la clave anónima. Solo escriben **Mazos** (Supabase, con login) y el **gestor de cartas** (GitHub, con token), los dos en la web simple.

| | Web simple (`web/`) | Carpeta de Ramses (`myl-binder`) |
|---|---|---|
| URL | [lucasp90.github.io/myl-coleccion](https://lucasp90.github.io/myl-coleccion/) | [carpeta-myl-ramses.netlify.app](https://carpeta-myl-ramses.netlify.app/) |
| Stack | HTML + JS sin build; Supabase y SheetJS por CDN | React 18 + Vite + TypeScript |
| Publicación | `pages.yml` al mergear a `main` | Netlify al mergear a `main` de myl-binder |
| La abre la app | Sí (`EXPO_PUBLIC_WEB_URL`) | No |

## Web simple (`web/`)

- **Fuente:** Colección o Deseados (`?ver=deseados`).
- **Filtros:** texto, edición (saga), producto, tipo, raza, rareza y **Solo ofrecidas** (`?ofrece=1`). Los filtros quedan en la URL.
- **Vistas:** carpeta 3×3 paginada y lista.
- **Exportar:** Excel (SheetJS), imagen PNG de la página y PDF de la carpeta. El PDF baja las imágenes y las convierte a JPEG; con más de 300 cartas pide confirmación.
- **Compartir:** texto con el listado.
- **Mazos (`mazos.html`):** login con la cuenta de la app (`signInWithPassword`, sesión en `localStorage`). Lista los mazos como tarjetas con la portada, N/50 y las faltantes; cada mazo muestra la curva de coste y las copias por tipo, y ★ en una carta la elige como portada; en cada mazo se agregan cartas buscando o pegando una lista, se cambian cantidades, se renombra o se borra, y se comparte como texto o imagen PNG. `?mazo=<id>` abre uno. No hay escáner: para escanear está la app.
- **Lógica de mazos:** `web/deck.js` replica `app/src/lib/deck.ts` (`deckKey`, `deckStatus`, `parseDeckList`, `deckText`): cuenta copias del mismo bloque y nombre sin las ofrecidas. Tests con `node --test` en `web/tests/` (`cd web && npm test`), que corren en el CI.
- `web/catalog.js` carga el catálogo y arma las miniaturas (`cardImage`) para la colección y los mazos.
- Configuración en `web/config.js` (`supabaseUrl`, `supabaseAnonKey`, `ownerId`). Sin Supabase muestra datos de ejemplo.
- `web/catalog.json` es un symlink a `app/assets/catalog.json`; el workflow lo copia como archivo real. Es el respaldo si no responde el catálogo de mitos-y-leyendas-cards.

### Gestor de cartas (`cartas.html`)

Edita la fuente de verdad, [mitos-y-leyendas-cards](https://github.com/lucasp90/mitos-y-leyendas-cards):

- Lista todas las cartas con imagen; filtra por texto, bloque, edición, producto, tipo, sin imagen y ocultas.
- Edita datos, agrega cartas y productos, oculta cartas y sube imágenes (las convierte a WebP de 360 px en el navegador).
- Cada guardado es **un commit en `main`** con los datos y la imagen. Relee el archivo antes de guardar y cambia solo los campos editados; si entró otro commit en el medio, reintenta sobre lo último.
- Una imagen subida usa un nombre nuevo (`key`), así ninguna caché muestra la anterior.
- **Acceso:** token de GitHub *fine-grained* con permiso *Contents: Read and write* solo sobre ese repo. Queda en el `localStorage` del navegador.
- Código: `cards.js` (reglas, con tests), `github.js` (commit) y `cartas.js` (pantalla).

## Carpeta de Ramses (`myl-binder`)

- Portada por edición con los logos de cada saga, y vista carpeta o lista.
- Filtros por nombre, edición, producto, tipo, raza y rareza.
- Detalle de carta en un modal, con badge **Reservada** cuando corresponde.
- Selección de cartas para copiar el listado o compartirlo por WhatsApp o el menú del sistema (`SelectionBar`, `utils/shareList.ts`).
- Parámetros: `?owner=<uuid>` muestra otra colección; `?source=<url>` carga un CSV, JSON o Google Sheet en lugar de Supabase.
- Configuración en `src/config.ts`; cada valor se puede pisar con `VITE_APP_TITLE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y `VITE_OWNER_ID`.
- Catálogo: `catalog.json` de mitos-y-leyendas-cards y, si falla, la copia de GitHub Pages.

```bash
cd myl-binder && npm ci && npm run dev
```

**Créditos de Netlify:** cada deploy a producción gasta créditos del plan gratis. `netlify.toml` saltea el build si no cambió nada de la web (`src`, `public`, `index.html`, dependencias o configuración). Conviene juntar los cambios en un solo PR.
