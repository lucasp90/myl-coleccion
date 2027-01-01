# Documentación técnica

Sistema personal para cargar cartas de Mitos y Leyendas con el celular y mostrar la colección en una carpeta web.

| Documento | Qué cubre |
|---|---|
| [Arquitectura](arquitectura.md) | Piezas del sistema, repositorios y cómo viajan los datos. |
| [Modelo de datos](modelo-de-datos.md) | Tablas, seguridad (RLS) y funciones de Supabase. |
| [Catálogo](catalogo.md) | De dónde salen las cartas, cómo se normalizan y el formato de `catalog.json`. |
| [App Android](app.md) | Navegación, escáner OCR, colección, tratos y lotes. |
| [Web](web.md) | Las dos carpetas web, filtros y exportaciones. |
| [Publicar](publicar.md) | CI, versiones del APK, catálogo, migraciones y espejo de imágenes. |

## Resumen

```mermaid
flowchart LR
  subgraph Fuentes
    A[api.myl.cl]
    B[myl.cl/api]
    C[blog.myl.cl / myl.fandom]
  end
  A & B & C -- solo cartas nuevas --> R[(mitos-y-leyendas-cards<br/>data/ + webp/)]
  G[Gestor de cartas<br/>web/cartas.html] -- edita --> R
  R --> J[catalog.json]
  J --> APK[App Android]
  J --> GP[GitHub Pages<br/>web/]
  J --> NB[myl-binder<br/>Netlify]
  APK -- escribe --> S[(Supabase)]
  S -- lee --> GP
  S -- lee --> NB
  R -- WebP --> APK & GP & NB
```

- **El catálogo no vive en la base.** Su única fuente es mitos-y-leyendas-cards; el APK lleva una copia que la app actualiza al abrirse, y las webs lo leen de ahí. Supabase solo guarda `printing_id` y cantidades.
- **Una sola persona escribe.** La app inicia sesión con email y contraseña; la web lee de forma anónima lo que las políticas RLS dejan ver.
- **Cambiar el catálogo no requiere APK nuevo.** La app lo baja al abrirse y las webs lo leen al cargar; puede tardar unos minutos en publicarse.

## Repositorios

| Repositorio | Contenido | Se publica en |
|---|---|---|
| [lucasp90/myl-coleccion](https://github.com/lucasp90/myl-coleccion) | App (`app/`), migraciones (`supabase/`), web simple (`web/`) | GitHub Releases (APK) y GitHub Pages (`web/`) |
| [lucasp90/myl-binder](https://github.com/lucasp90/myl-binder) | Carpeta web "Carpeta de Ramses" (React + Vite) | Netlify: [carpeta-myl-ramses.netlify.app](https://carpeta-myl-ramses.netlify.app/) |
| [lucasp90/mitos-y-leyendas-cards](https://github.com/lucasp90/mitos-y-leyendas-cards) | Fuente de verdad: datos (`data/`, `catalog.json`), miniaturas WebP (`webp/`) e imágenes originales (`cards/`) | jsDelivr y raw.githubusercontent.com |
