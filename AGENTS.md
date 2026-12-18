# AGENTS.md

## Misión y límites

- App de escritorio React 19 + Electron + SQLite nativa (`better-sqlite3`). No Angular, PHP ni sql.js/asm.js.
- El renderer nunca accede a SQLite: solo llama al main por IPC. Toda regla de negocio vive en `electron/db/`.
- Esquema v8: `connection.cjs` migra v2→v3→v4→v5→v6→v7→v8 con respaldos `.pre-v3-*.bak`, `.pre-v4-*.bak`, `.pre-v5-*.bak`, `.pre-v6-*.bak`, `.pre-v7-*.bak` y `.pre-v8-*.bak` verificados (`electron/db/migration.cjs`); si el preflight falla (montos fraccionarios, huérfanos) aborta sin tocar el archivo. v5 agrega `tax_patterns.rate_bp` (código + tasa + lado) y mantiene `vc_document_taxes` con el detalle; v6 agrega `journal_shortcuts` y `journal_shortcut_items` (plantillas personales de asientos rápidos con monto variable); v7 agrega `journals.imported` (asientos traídos desde ContaRJ, visibles con insignia en asientos del sistema pero fuera de las exportaciones CSV); v8 convierte `periods` en cierre por año (sin `month`). Una base de versión desconocida/ilegible se pone en cuarentena (`.quarantine-<ts>`, nunca se borra) y se crea una limpia. Montos siempre enteros CLP (`INTEGER` + CHECK).

## Estructura real

- Paquete npm único en la raíz; no hay workspaces ni `angular-shell/`. `src/` es React, `electron/` es main/preload, `tests/` es Vitest.
- `src/app/routes.tsx` declara las vistas con `HashRouter`; `src/state/AppContext.tsx` mantiene el snapshot y expone `run(method, payload)`.
- `window.plasticina.call(method, payload)` (preload) llega a `electron/ipc/router.cjs`, que solo permite los métodos listados y delega en `electron/db/service.cjs`.
- `electron/db/` es granular: `schema.cjs`, `connection.cjs`, `migration.cjs`, `repositories/*` (incl. `periods.cjs`), `utils.cjs`, `service.cjs`. Las escrituras van en transacciones; `Service` devuelve un `Snapshot` completo. El cierre de períodos (`closePeriod`/`reopenPeriod`, secuencial por año) bloquea toda mutación en service vía `assertPeriodOpen`; la reapertura es libre con confirmación. Los patrones de otros impuestos resuelven por tasa exacta → cualquier tasa → especificidad de código/lado; `-1` significa cualquier tasa.
- `electron/main.cjs` guarda `plasticina.sqlite` en `app.getPath('userData')`. El renderer se carga desde `dist/index.html` con `loadFile`.
- Vite genera un bundle IIFE y `scripts/prepare-file-protocol.cjs` cambia `type="module"` por `defer`; sin eso `file://` rompe. No eliminar ese postbuild.
- `better-sqlite3` es nativo: `npm run rebuild:node` para tests, `npm run rebuild:electron` para Electron. `npm test` y `npm start` ya lo hacen; al empaquetar, el generador recompila con `npmRebuild: false` para Linux y Windows antes de cada `electron-builder`.

## Comandos

- Node local (si no hay `node` en PATH): `export PATH="$PWD/builds/.node/node/bin:$PATH"`. No borrar `builds/.node`.
- Instalar: `npm install` (ejecuta `postinstall` → rebuild para Node).
- Desarrollo UI: `npm run dev`; app completa: `npm start` (rebuild Electron + build + Electron).
- Verificación: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
- Empaquetar: `./build.sh linux` (AppImage), `./build.sh windows` (EXE portable x64) o `./build.sh all` (ambos y limpia `packages/`). Los artefactos van a `packages/`: `Plasticina-<version>-linux-x86_64.AppImage` y `Plasticina-<version>-win-x64.exe`.
- Generador: `node scripts/generate-builds.cjs --platform all|linux|windows [--clean] [--dry-run] [--max-compression]`; recompila Electron por plataforma, genera el renderer, empaqueta y valida artefactos. Windows usa el target `portable`; no genera instalador ni ZIP. La compresión por defecto es `normal`; `--max-compression` la sube a `maximum`. Los binarios nativos para Electron se cachean por plataforma en `builds/native/`.
- Un test: `npx vitest run tests/database.test.ts`; un spec de UI se filtra por ruta con `npx vitest run tests/app-smoke.test.tsx`.

## Convenciones y trampas

- UI, mensajes de error y tests en español; 2 espacios; sin comentarios en código nuevo.
- Mutaciones desde componentes: `void run('nombreMetodo', payload).catch(() => {})`; `run` ya refresca el snapshot y muestra errores.
- `api` es un Proxy tipado en `src/api/client.ts`; añadir un método implica actualizar `src/types/api.ts`, `electron/ipc/router.cjs` y `electron/db/service.cjs`.
- `sessionStorage` solo transporta estado entre pantallas: `plasticina.importPreview`, `plasticina.journalImportPreview`, `plasticina.journalImportResult`, `plasticina.batchProcessed`, `plasticina.batchWarnings`, `plasticina.lastManualJournal`.
- El esquema y las reglas contables (cuadratura, cuentas por componente, períodos, pagos) están en `electron/db/service.cjs`; no reimplementarlas en React.

## Forma de trabajo eficiente

- Ordenar por capas y cambios chicos: test focal primero, cambio mínimo en la capa correcta, verificación según alcance. No mezclar esquema + UI + refactor en un mismo cambio.
- Dónde tocar: UI en `src/features/` + `src/app/routes.tsx`; reglas contables solo en `electron/db/service.cjs` y `electron/db/repositories/` (nunca reimplementar en React); método IPC nuevo en `src/types/api.ts`, `electron/ipc/router.cjs` y `electron/db/service.cjs`; esquema v-siguiente en `schema.cjs` + `migration.cjs` + `connection.cjs`.
- Trampa `better-sqlite3`: el binario sirve para Node o Electron, no ambos. `npm test`/`npm start` recompilan solos, pero `npx vitest` y `test:watch` no; tras `npm start`, hacer `npm run rebuild:node` antes de testear. Un error `NODE_MODULE_VERSION` es mismatch de ABI, no falla del cambio. No correr test y start en paralelo.
- Verificación mínima según alcance: UI → `typecheck` + `lint` + test focal; backend/IPC → `npm test`; build → `npm run build` (nunca `vite build` solo: perdería `prepare-file-protocol`).
- Mejoras incrementales, en este orden: 1) test de paridad IPC (`api.ts` ↔ `router.cjs` ↔ `service.cjs`); 2) tests de equivalencia pantalla (`src/lib/selectors.ts`) vs exportación (`service.cjs`); 3) medir tamaño/tiempo del Snapshot completo antes de paginarlo; 4) centralizar claves de `sessionStorage` en un módulo tipado; 5) parametrizar previews de importación ventas/compras. Recién después, extraer bloques de `service.cjs`/`CashBookPage.tsx` ya cubiertos por tests.
