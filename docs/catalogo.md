# Catálogo

La única fuente de los datos y las imágenes de las cartas es [mitos-y-leyendas-cards](https://github.com/lucasp90/mitos-y-leyendas-cards). Su README explica los campos y cómo importar cartas nuevas.

Para corregir, agregar u ocultar cartas y subir imágenes: [gestor de cartas](https://lucasp90.github.io/myl-coleccion/cartas.html) (ver [Web](web.md#gestor-de-cartas-cartashtml)).

`app/assets/catalog.json` es una copia de su `catalog.json`: no se edita acá. `cd app && npm run catalog` la actualiza.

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
  hidden?: /* ocultas, mismo formato que printings */;
  printings: [id, editionId, number, name, rarity, race, type, cost, damage,
              ability, flavour, image?, key?][];
}
```

- `image` solo aparece si no es `https://api.myl.cl/static/cards/<edición>/<número>.png`; `""` = sin imagen.
- La app lo expande a `Printing` (con `editionTitle`, `block`, `saga`, `image` y `thumb`) en `getPrinting()`.

## Después de cambiar una carta

- **Webs:** la muestran solas unos minutos después (se regenera `catalog.json` y GitHub lo cachea 5 minutos).
- **App:** la baja al abrirse o al volver a primer plano, como mucho cada 5 minutos (desde la v0.32.0). Sin conexión usa la última copia.
- **Colección:** el `id` de una carta no se cambia ni se borra. Una carta oculta deja de aparecer en búsquedas y escaneos, pero se sigue viendo si está en la colección o en un mazo.
