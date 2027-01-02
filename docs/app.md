# App Android

Expo SDK 58 con Expo Router (rutas en `app/src/app/`), React Native 0.88 y TypeScript. Solo se compila para Android. `android/` e `ios/` no están en el repo: se generan con `npx expo prebuild` (Continuous Native Generation) y todo lo nativo se configura en `app/app.json`.

## Correr en desarrollo

```bash
cd app
npm ci
cp ../.env.example .env      # EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY, EXPO_PUBLIC_WEB_URL
npx expo run:android         # build de desarrollo (Expo Go no trae expo-text-extractor)
npx tsc --noEmit && npx expo lint
npm test                     # tests unitarios (Jest), en __tests__/ junto a cada archivo
npm run eval:matcher -- <ocr.json>   # evalúa el matcher con salidas de OCR guardadas
```

Las dependencias se agregan con `npx expo install <paquete>` para respetar las versiones del SDK.

## Navegación

```
src/app/
  _layout.tsx               Stack raíz: GestureHandlerRootView, SessionProvider, PendingProvider, aviso de novedades
  login.tsx                 Email y contraseña (supabase.auth.signInWithPassword)
  (drawer)/_layout.tsx      Menú lateral (components/AppDrawer.tsx)
  (drawer)/(tabs)/_layout.tsx  Pestañas; redirige a /login sin sesión
    index.tsx               Inicio
    scan.tsx                Cargar (cámara, sin encabezado)
    search.tsx              Buscar
    collection.tsx          Mi colección: resumen (href: null: fuera de la barra)
    cards.tsx               Mis cartas: la lista (href: null; atrás vuelve a Mi colección)
    wishlist.tsx            Deseados       (href: null)
    deals.tsx               Tratos         (href: null)
    decks.tsx               Mazos          (href: null)
    deck.tsx                Un mazo, ?id=  (href: null; atrás vuelve a Mazos)
```

- **Pestañas:** Inicio, Cargar y Buscar.
- **Menú lateral (☰ o deslizando desde el borde):** Mi colección, Deseados, Tratos, Mazos, Novedades, Carpeta web (`EXPO_PUBLIC_WEB_URL`), Cerrar sesión, email y versión.
- Mi colección, Deseados y Tratos son pestañas ocultas, así la barra inferior sigue visible en ellas. Inicio lleva a Mi colección y a Mazos con dos tarjetas, y también a Deseados y Tratos.

## Pantallas

| Pantalla | Qué hace |
|---|---|
| Inicio | Tarjetas de **Mi colección** (cartas, distintas, ofrecidas) y **Mazos** (cantidad y completos), accesos a escanear y buscar, Deseados, Tratos y Novedades. |
| Cargar | Cámara con modo **Agregar** o **Quitar**, disparo manual o **Ráfaga** (cada 1,2 s). Las cartas reconocidas van a pendientes; si la confianza es baja, se elige entre candidatas o en otra impresión (`PrintingPicker`). |
| Buscar | Búsqueda por nombre, producto o número; suma a pendientes. |
| Mi colección | Resumen (`lib/stats.ts` → `collectionStats`): totales, valor cargado, cartas por edición y productos con más cartas, y **Ver cartas**. |
| Mis cartas | Filtro por texto y **Sin precio**, detalle de cada carta (`CardDetail`: copias, ofrecidas, precio, notas, link a Tradeck), cambiar de impresión (`PrintingPicker` + `change_printing`), **Ofrecer todas / filtradas**, selección múltiple para poner precio (`PriceDialog`), **Lote** y **Compartir**. |
| Deseados | Lista de deseados con cantidades y link a Tradeck. |
| Mazos | Resumen (`decksSummary`): mazos, completos, legales, cartas que faltan (cada carta una vez, tomando el mazo que más copias pide) y mazos por formato. Debajo, tarjetas con la portada, N/50 y las que faltan; crear uno por nombre. |
| Mazo | Cartas agrupadas por tipo con su estado (✓ Tenés N / Faltan N, y las ofrecidas aparte). Agregar por **Buscar** (`CardPicker`), **Escanear** (`DeckScanner`) o **Pegar** una lista (`DeckPaste`), **Compartir** y borrar. |
| Tratos | Selector **Reservas \| Cambios**. Reservas agrupadas por persona con Agregar, Enviar lista y Entregar todo. Cambios con cartas que doy y recibo, dinero, Concretar y Pagado (`TradeEditor`). |

## Escáner

1. `expo-camera` saca la foto.
2. `lib/scanner.ts` la reduce a 1200 px y lee el texto dos veces con `expo-text-extractor` (ML Kit en el dispositivo): derecha, para la habilidad y el número, y rotada 90°, porque el nombre está impreso en vertical.
3. `lib/matcher.ts` (`Matcher.match`) puntúa cada impresión con:
   - palabras del nombre y la habilidad ponderadas por rareza (IDF);
   - el nombre completo dentro del texto;
   - el número de colección (`12 - 236`, `57A`), que identifica la impresión exacta;
   - la leyenda de las promos de juego organizado, que no tienen número.
4. `isConfident()` acepta la primera candidata si tiene al menos 14 puntos y supera a la siguiente carta distinta por 35 %. Si empata con otro arte de la misma edición (57A/57B), pide elegir.
5. En ráfaga, la misma carta no se vuelve a sumar hasta que cambie la imagen. Con el menú lateral abierto, la ráfaga se pausa y la cámara queda encendida.

El índice del matcher se arma una vez por sesión (~1 s) en `lib/catalog.ts`.

## Mazos

Un mazo es una lista de hasta 50 cartas (`DECK_SIZE`) y no toca la colección. La lógica está en `lib/deck.ts`:

- `deckKey()`: misma carta = mismo bloque y mismo nombre, en cualquier producto. Todavía no distingue reworks ([#51](https://github.com/lucasp90/myl-coleccion/issues/51)).
- `deckStatus()`: por carta, copias que pide el mazo (sumando sus impresiones), las que tengo sin ofrecer (`quantity - for_trade`), las ofrecidas y las que faltan. Las reservadas cuentan como ofrecidas, porque siempre lo están.
- `costCurve()` y `typeCounts()`: curva de coste (0 a 5 y 6+, sin el Oro; las cartas sin coste van aparte) y copias por tipo, que muestra `DeckStats`.
- `deckCover()`: la portada (`decks.cover_printing_id`) solo si la carta sigue en el mazo; si no, `DeckCover` muestra un dorso con la inicial. Se elige manteniendo apretada una carta.
- `parseDeckList()`: lee "3 Anubis", "3x Anubis", "Anubis x3" o la lista de `deckText()`, que trae edición y número para volver a la misma impresión.

## Estado y datos

| Módulo | Rol |
|---|---|
| `lib/session.tsx` | Sesión de Supabase (persistida en AsyncStorage). |
| `lib/pending.tsx` | Cartas escaneadas o buscadas sin guardar, y el modo agregar/quitar. Están en memoria: si se cierra la app, se pierden. |
| `lib/data.ts` | Lecturas, escrituras y sesión: expone las funciones de `shared/data.js` (ver [Modelo de datos](modelo-de-datos.md)). Las pantallas importan solo este archivo. |
| `lib/supabase.ts` | Crea el cliente de Supabase (sesión en AsyncStorage). Solo lo usa `lib/data.ts`. |
| `lib/catalog.ts` | Carga `assets/catalog.json`, `getPrinting()` y `otherPrintings()`. |
| `lib/lot.ts` | Lotes por raza: aliados de esa raza exacta más armas, tótems y talismanes de sus sagas, solo copias ofrecidas y no reservadas. |
| `lib/tradeck.ts` | Link de búsqueda en Tradeck (solo enlace, sin scraping). |
| `lib/theme.ts` | Colores. |

## Compartir

- Texto: `Share` de React Native (WhatsApp o lo que elija el usuario). Mi colección agrega links a la carpeta web (`?ofrece=1` para solo ofrecidas).
- Mazos: `deckText()` agrupado por tipo, o la imagen con la portada, las estadísticas y la grilla de miniaturas (`WantedShare` con `header`).
- Imagen del lote: `react-native-view-shot` captura la grilla y `expo-sharing` la comparte.

## Novedades y pantalla de inicio

- `app/changelog.json` tiene las notas de cada versión. `components/WhatsNew.tsx` muestra una vez las de la versión instalada (guarda la última vista en AsyncStorage) y el historial completo desde Inicio o el menú.
- La pantalla de inicio nativa la configura el plugin `expo-splash-screen` (`assets/splash-icon.png`, fondo `#14100d`). Solo se ve en un APK compilado.
