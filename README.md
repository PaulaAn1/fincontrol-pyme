# FinControl Pyme — MVP organizado (v1.1)

Aplicación académica de control financiero básico para pequeños negocios. Funciona **sin servidor**: HTML, CSS y JavaScript, con almacenamiento local del navegador.

## Ejecutar en computador

1. Descomprime el ZIP completo y **conserva las carpetas** `css/` y `js/` junto a `index.html`.
2. Abre `index.html` con Chrome o Safari. También puedes abrir la carpeta en Visual Studio Code.
3. Opcional, para servirlo desde VS Code con la extensión Live Server: clic derecho en `index.html` → **Open with Live Server**. No es obligatorio.
4. En Terminal, desde la carpeta del proyecto, también puedes ejecutar `python3 -m http.server 8000` y abrir `http://localhost:8000`.

## Funciones

- Resumen de ingresos, gastos, resultado estimado, saldos pendientes y resumen mensual.
- Alta, edición, eliminación, filtro y búsqueda de ingresos/gastos.
- Alta, edición, eliminación y seguimiento de cuentas por cobrar/pagar.
- Exportación CSV, datos ficticios para demostración y borrado total con confirmación.

## Estructura

- `index.html`: pantallas y formularios.
- `css/styles.css`: apariencia y diseño adaptable.
- `js/storage.js`: persistencia en `localStorage`, compatible con la clave del MVP anterior.
- `js/reports.js`: formato de moneda, escape de texto y exportación CSV.
- `js/app.js`: navegación, eventos, validaciones, operaciones y cálculos del dashboard.
- `docs/GUIA_CODIGO.md`: explicación por secciones y guion para el docente.

## Precauciones

- La información **no se sincroniza** con otros dispositivos y puede desaparecer si borras datos del navegador.
- No uses datos personales, bancarios ni financieros sensibles.
- Cuentas marcadas como Pagada **no crean automáticamente** movimientos de ingreso/gasto; se registran por separado para evitar suposiciones contables.
- No es software contable certificado, ni emite facturas o calcula impuestos.
- Los datos guardados en `file://` y `http://localhost` pueden estar separados por el navegador.
