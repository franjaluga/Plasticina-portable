# Plasticina Portable

Aplicación de escritorio construida con React 19, Electron y SQLite nativa (`better-sqlite3`).

## Requisitos

- Node.js >= 18. Si no está en `PATH`, usar el incluido:
  ```bash
  export PATH="$PWD/builds/.node/node/bin:$PATH"
  ```
- Python no es necesario.

## Instalar y ejecutar

```bash
npm install
npm run dev
```

`npm run dev` abre Vite para trabajar la interfaz. Para ejecutar la aplicación completa:

```bash
npm start
```

`npm start` recompila `better-sqlite3` para Electron, genera `dist/` y abre Electron. La ventana carga `dist/index.html` con `file://`; no se levanta servidor.

## Arquitectura

- `src/`: interfaz React (vistas, componentes compartidos, estado y selectores).
- `electron/`: ventana Electron, preload y capa SQLite.
- `tests/`: pruebas Vitest de base de datos, selectores, componentes, API y humo de rutas.
- `dist/`: renderer generado; `packages/`: artefactos de empaquetado.

El renderer no abre SQLite. Llama a `window.plasticina.call(method, payload)`; el main valida el método en `electron/ipc/router.cjs` y ejecuta la lógica en `electron/db/service.cjs`.

La base se guarda en `plasticina.sqlite` dentro del directorio `userData` de Electron. Al iniciar por primera vez se crea el esquema y se siembra una empresa de prueba con 161 cuentas. Las bases v2 se migran automáticamente a v3 con respaldo previo verificado; una base de esquema desconocido se preserva en cuarentena (`.quarantine-*`) y se crea una limpia. Los montos son siempre enteros en CLP y los períodos pueden cerrarse desde Configuración del sistema.

`dist/index.html` no se abre suelto en el navegador: necesita el preload de Electron para acceder a SQLite. Usa `npm start` o uno de los artefactos generados.

## Comandos

```bash
npm test              # rebuild Node + Vitest
npm run typecheck
npm run lint
npm run build
```

Empaquetado:

```bash
npm run dist          # Linux + Windows, artefactos en packages/
npm run build:linux   # solo AppImage x64
npm run build:windows # solo EXE portable x64
```

Salidas:

- `packages/Plasticina-<version>-linux-x86_64.AppImage`
- `packages/Plasticina-<version>-win-x64.exe`

`dist` y `build:all` usan `scripts/generate-builds.cjs`: recompilan `better-sqlite3` para Electron por plataforma (`npmRebuild: false`), generan el renderer, empaquetan y validan los artefactos. Opciones útiles:

```bash
node scripts/generate-builds.cjs --platform all --clean --dry-run
```

`--clean` borra `dist/` y `packages/` antes de empezar; `--dry-run` solo muestra los comandos. Por defecto se usa compresión `normal`; `--max-compression` genera artefactos más chicos a costa de builds más lentas.

`better-sqlite3` es un módulo nativo: las pruebas usan la ABI de Node y Electron usa la suya. Los scripts `npm test` y `npm start` hacen el rebuild correspondiente; empaquetar con `npm run dist` fuerza el rebuild de Electron para Linux y Windows antes de copiar cada `.node`.

## Datos

La lógica contable y las validaciones están en `electron/db/service.cjs`: cuadratura de asientos, cuentas por componente, períodos, pagos, importación CSV y reportes. React solo renderiza el `Snapshot` que devuelve el servicio.

Se puede exportar/importar la base SQLite y el JSON desde **Configuración General del Sistema**.

## Licencia

AGPLv3. Ver `LICENCE.md`.
