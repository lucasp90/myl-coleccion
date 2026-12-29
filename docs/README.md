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
  A & B & C --> P[catalog/build_catalog.py]
  P --> J[app/assets/catalog.json]
  J --> APK[App Android]
  J --> GP[GitHub Pages<br/>web/ + catalog.json]
  GP --> NB[myl-binder<br/>Netlify]
  GP --> M[Espejo de imágenes<br/>mitos-y-leyendas-cards]
  APK -- escribe --> S[(Supabase)]
  S -- lee --> GP
  S -- lee --> NB
  M -- WebP --> APK & GP & NB
```

- **El catálogo no vive en la base.** Es un JSON que va dentro del APK y se publica en GitHub Pages. Supabase solo guarda `printing_id` y cantidades.
- **Una sola persona escribe.** La app inicia sesión con email y contraseña; la web lee de forma anónima lo que las políticas RLS dejan ver.
- **Cambiar el catálogo requiere APK nuevo** para que el escáner y la búsqueda lo vean. La web lo toma al publicarse en Pages.

## Repositorios

| Repositorio | Contenido | Se publica en |
|---|---|---|
| [lucasp90/myl-coleccion](https://github.com/lucasp90/myl-coleccion) | App (`app/`), catálogo (`catalog/`), migraciones (`supabase/`), web simple (`web/`) | GitHub Releases (APK) y GitHub Pages (`web/` + catálogo) |
| [lucasp90/myl-binder](https://github.com/lucasp90/myl-binder) | Carpeta web "Carpeta de Ramses" (React + Vite) | Netlify: [carpeta-myl-ramses.netlify.app](https://carpeta-myl-ramses.netlify.app/) |
| [lucasp90/mitos-y-leyendas-cards](https://github.com/lucasp90/mitos-y-leyendas-cards) | Imágenes originales (`cards/`) y miniaturas WebP (`webp/`) | jsDelivr y raw.githubusercontent.com |
