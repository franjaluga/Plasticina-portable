# AGENTS.md

## Misión y límites

- App de escritorio React 19 + Electron + SQLite nativa (`better-sqlite3`). No Angular, PHP ni sql.js/asm.js.
- El renderer nunca accede a SQLite: solo llama al main por IPC. Toda regla de negocio vive en `electron/db/`.
- La base se crea limpia: no hay migración de `plasticina.sqlite` antiguo. Si existe, se usa tal cual solo si el esquema coincide; si no, `connection.cjs` la descarta y la recrea.

## Estructura real

- Paquete npm único en la raíz; no hay workspaces ni `angular-shell/`. `src/` es React, `electron/` es main/preload, `tests/` es Vitest.
- `src/app/routes.tsx` declara las 36 vistas con `HashRouter`; `src/state/AppContext.tsx` mantiene el snapshot y expone `run(method, payload)`.
- `window.plasticina.call(method, payload)` (preload) llega a `electron/ipc/router.cjs`, que solo permite los métodos listados y delega en `electron/db/service.cjs`.
- `electron/db/` es granular: `schema.cjs`, `connection.cjs`, `repositories/*`, `utils.cjs`, `service.cjs`. Las escrituras van en transacciones; `Service` devuelve un `Snapshot` completo.
- `electron/main.cjs` guarda `plasticina.sqlite` en `app.getPath('userData')`. El renderer se carga desde `dist/index.html` con `loadFile`.
- Vite genera un bundle IIFE y `scripts/prepare-file-protocol.cjs` cambia `type="module"` por `defer`; sin eso `file://` rompe. No eliminar ese postbuild.
- `better-sqlite3` es nativo: `npm run rebuild:node` para tests, `npm run rebuild:electron` para ejecutar Electron. `npm test` y `npm start` ya lo hacen.

## Comandos

- Node local (si no hay `node` en PATH): `export PATH="$PWD/builds/.node/node/bin:$PATH"`. No borrar `builds/.node`.
- Instalar: `npm install` (ejecuta `postinstall` → rebuild para Node).
- Desarrollo UI: `npm run dev`; app completa: `npm start` (rebuild Electron + build + Electron).
- Verificación: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
- Empaquetar: `./build.sh linux` (AppImage), `./build.sh windows` (EXE instalador + ZIP) o `./build.sh all` (ambos y limpia `packages/`). Los artefactos van a `packages/`: `Plasticina-<version>-linux-x86_64.AppImage`, `Plasticina-<version>-win-x64.exe` y `Plasticina-<version>-win-x64.zip`.
- Generador: `node scripts/generate-builds.cjs --platform all|linux|windows [--clean] [--dry-run]`; recompila Electron, genera el renderer, empaqueta y valida artefactos. El `.sh` añade el instalador NSIS con `makensis` de Electron Builder para no depender de Wine.
- Un test: `npx vitest run tests/database.test.ts`; un spec de UI se filtra por ruta con `npx vitest run tests/app-smoke.test.tsx`.

## Convenciones y trampas

- UI, mensajes de error y tests en español; 2 espacios; sin comentarios en código nuevo.
- Mutaciones desde componentes: `void run('nombreMetodo', payload).catch(() => {})`; `run` ya refresca el snapshot y muestra errores.
- `api` es un Proxy tipado en `src/api/client.ts`; añadir un método implica actualizar `src/types/api.ts`, `electron/ipc/router.cjs` y `electron/db/service.cjs`.
- `sessionStorage` solo transporta estado entre pantallas: `plasticina.importPreview`, `plasticina.batchProcessed`, `plasticina.lastManualJournal`.
- El esquema y las reglas contables (cuadratura, cuentas por componente, períodos, pagos) están en `electron/db/service.cjs`; no reimplementarlas en React.
