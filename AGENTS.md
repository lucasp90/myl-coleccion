# Reglas para agentes

Estas reglas valen para todo el repo. Las de la app Expo están además en `app/AGENTS.md`.

## Tests unitarios

Todo cambio de comportamiento viene con tests unitarios en el mismo PR:

- **Código nuevo:** cada función, cálculo o regla nueva tiene al menos un test del caso normal y de los bordes que importan (vacío, sin precio, sin conexión, etc.).
- **Cambio en algo existente:** actualizá los tests afectados y sumá uno que falle sin tu cambio. Si arreglás un bug, el test reproduce el bug.
- **Lógica en un componente:** sacala a una función pura (en `app/src/lib/` o exportada del componente) y testeá esa función, en lugar de dejarla sin cubrir.
- **Qué puede quedar sin test:** cambios solo visuales (estilos, textos), migraciones SQL, workflows y documentación. Decilo en la descripción del PR.
- **No** borres ni saltees (`.skip`, `xit`) tests para que pase el CI.

| Parte | Dónde van los tests | Cómo correrlos |
|---|---|---|
| App (`app/`) | `__tests__/*.test.ts(x)` junto al archivo testeado | `cd app && npm test` (Jest con `jest-expo`) |
| Web (`web/`) | `web/tests/*.test.js` | `cd web && npm test` |
| Acceso a datos (`shared/`) | `shared/tests/*.test.js` | `cd shared && npm test` |

Los tests no deben usar red ni Supabase: si el código hace pedidos, separá la lógica en funciones puras o usá un cliente falso con `createData` (ver `shared/tests/data.test.js`). Las consultas nuevas van en `shared/data.js`, no en las pantallas.

Antes de dar por terminado un cambio, corré los tests de la parte que tocaste. El CI corre los dos en cada PR y en cada push a `main`.
