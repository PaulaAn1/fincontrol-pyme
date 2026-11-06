# Explicación del código de FinControl Pyme

## 1. `index.html` — interfaz
Define cinco secciones: **Resumen**, **Ingresos y gastos**, **Por cobrar**, **Por pagar**, **Reportes y datos**. Incluye formularios, botones, tablas vacías que se completan con JavaScript y los enlaces a CSS/JS.

## 2. `css/styles.css` — diseño
Establece colores, tarjetas de indicadores, formularios, tablas, botones, alertas y diseño adaptable a pantallas pequeñas.

## 3. `js/storage.js` — almacenamiento
`load()` recupera movimientos y cuentas desde `localStorage`; `save()` guarda los cambios; `empty()` crea una base de datos vacía. Utiliza la misma clave del MVP original (`fc_pyme_mvp`) para facilitar la continuidad.

## 4. `js/reports.js` — utilidades
`money()` presenta cifras en pesos colombianos; `escapeHTML()` evita insertar texto de usuarios como etiquetas HTML; `downloadCSV()` convierte los movimientos en un archivo que Excel puede abrir.

## 5. `js/app.js` — lógica del negocio
- **Inicialización y navegación:** conecta botones y formularios con eventos; cambia entre pestañas.
- **Indicadores:** suma ingresos y gastos, calcula resultado estimado y saldos pendientes.
- **Movimientos:** valida datos, registra, edita, elimina, filtra y busca ingresos/gastos.
- **Cuentas:** gestiona clientes/proveedores, vencimientos, importes y estados.
- **Eventos de tabla:** escucha los clics de botones creados dinámicamente para editar/borrar sin usar atributos `onclick`.
- **Datos de demostración:** carga registros ficticios y permite eliminarlos con confirmación.

## Demostración sugerida (5 minutos)
1. Abrir `index.html` y mostrar las cinco pestañas.
2. En **Reportes y datos**, cargar ejemplos; observar cómo cambia el resumen.
3. Registrar un ingreso; editarlo y borrarlo.
4. Crear una cuenta por cobrar, cambiar su estado y cancelar una edición.
5. Exportar CSV y mostrar en VS Code `index.html`, `storage.js` y `app.js`.

## Mejoras respecto al prototipo anterior
- Código distribuido en archivos por responsabilidad.
- Botones de tablas manejados con `addEventListener` y delegación de eventos.
- Botones **Cancelar** de cuentas por cobrar/pagar conectados y operativos.
- Validaciones de valores positivos enteros, fechas y campos requeridos.
- Mensajes visibles de confirmación, advertencia si el navegador bloquea almacenamiento.
- Fecha local (evita desfases por UTC) y liberación posterior del enlace temporal de CSV.

## Próximos pasos académicos
Documentar requisitos del usuario, backlog priorizado, wireframes, pruebas con usuarios y resultados verificables.
