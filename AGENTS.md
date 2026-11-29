# AGENTS.md

## Misión y límites

- Port de escritorio en Angular 19 + HTML/CSS/JS; no PHP ni dependencias Laravel en el código del port.
- `plasticina-master/` es referencia externa (no está en el workspace y se excluye de la build); no modificarlo.
- Conservar la identidad visual: los estilos derivados de Tailwind están en `assets/styles/app.css`.

## Arquitectura en uso

- `angular-shell/` es paquete npm independiente (lockfile y `node_modules` propios). Electron carga `angular-shell/dist/angular-shell/browser/index.html`; el `index.html` de la raíz es legacy/referencia/harness y no se empaqueta.
- `angular-shell/src/index.html` precarga selectivamente el núcleo SQLite (`assets/core|data|store` y `assets/app/config.js`) antes de Angular. Al añadir scripts de datos, actualizar también `angular-shell/src/test-support/load-legacy.js` para las suites históricas.
- `angular-shell/src/app/features/` contiene las 36 vistas reales; `core/plasticina.service.ts` es la fachada de `window.Plasticina`, `action.service.ts` centraliza las acciones y `view-data.resolver.ts`/`view-state.service.ts` cargan el contexto. Router hash (`withHashLocation()`), sin lazy loading.
- `assets/views/`, `assets/actions/` y el router/arranque de `assets/app/` son legacy: se conservan como referencia y para tests, pero el bundle Angular no los carga ni los empaqueta. `app/config.js` sí sigue cargándose en el renderer Angular.
- SQLite real con sql.js/asm.js en `assets/vendor/`. Escrituras solo desde `assets/core/db/repositories/`; `Store` es una proyección en memoria. Electron guarda `plasticina.sqlite` en `userData` vía `desktop/main.js` + `desktop/preload.js`; el navegador usa IndexedDB con fallback en `localStorage`.
- `npm run build:shell` ejecuta `ng build` y `scripts/strip-module-type.js`: quita `type="module"` y envuelve los chunks en IIFE para `file://`. `npm run watch` omite ese postproceso; no sirve para verificar una build.

## Comandos

- Instalar ambos paquetes: `npm install && npm --prefix angular-shell install`.
- Desarrollo Electron: `npm run build:shell && npm start`; UI Angular sola: `npm --prefix angular-shell start`.
- Empaquetado: `npm run dist` (staging en `builds/.cache/`; `predist` compila el shell), `npm run build:linux` (AppImage dentro de `.tar`) y `npm run build:windows` (ZIP).
- Pruebas: `npm run test:static` (Python 3); `npm test` detecta Chrome/Chromium y lanza Karma, si no cae a `node test/run.js` (suites legacy contables). Para forzar Angular: `npm run test:angular`.
- Un spec: `npm run test:angular -- --include=src/app/shared/ui/app-account-picker.component.spec.ts`; suite legacy completa: `--include=src/app/legacy-suites.spec.ts` (lenta, timeout de 180 s). No hay scripts de lint ni typecheck; `ng build` hace el chequeo estricto de templates.

## Verificación y trampas

- `test/check_static.py` falla si faltan las 36 rutas, aparecen fachadas legacy en Angular, el generado usa `type="module"` o carga/empaqueta `assets/views|actions`, o Electron no carga el index Angular.
- `plasticina_old` se limpia tras `NavigationEnd` en `app.component.ts`, nunca en el resolver; `UI.old()` no debe consumir la bolsa.
- Contratos frágiles: `document-pending` exige `@if (isSelected(row.id))`, `[codeOnly]="true"` y reasignar `selectedIds` (no `push`); `app-account-picker` mantiene `@Input() codeOnly` y no emite en ese modo.
- Tras cambios: `npm test` y `npm run test:static`. Sin Chrome, añadir `npm run test:angular` con `CHROME_BIN`.
- `README.md` y `angular-shell/README.md` están desactualizados (flujo estático legacy y `sqlite.service.ts` borrado): mandan los scripts/config.
- Comentarios, UI y tests en español; 2 espacios según `.editorconfig`; no hay CI ni pre-commit.
