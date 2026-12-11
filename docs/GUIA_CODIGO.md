# Guía de FinControl Pyme

| Archivo | Responsabilidad |
| --- | --- |
| `server.py` | Sirve la interfaz y la API, valida la sesión y accede a los registros de la empresa. |
| `auth.py` | Registra empresas, comprueba credenciales y crea sesiones con caducidad. |
| `index.html` y `css/styles.css` | Pantallas, formularios, indicadores y diseño adaptable. |
| `js/app.js` | Navegación, eventos, operaciones y cálculo de indicadores. |
| `js/storage.js` | Cliente HTTP, sesión y lectura de respaldos JSON. |
| `js/reports.js` | Formato en COP y descargas CSV y JSON. |

Al iniciar sesión, el navegador recibe una cookie. El backend usa la sesión para identificar la empresa del usuario y guardar sus registros en `movimientos_empresa` y `cuentas_empresa`. Cada empresa lleva su propia revisión. La interfaz muestra el nombre devuelto por el backend y actualiza los indicadores cuando se confirma el guardado.

## Recorrido para la sustentación

1. Ejecuta `python3 server.py` y abre `http://localhost:8000`.
2. Registra una empresa de demostración y verifica el nombre en el encabezado. En esa cuenta, registra un ingreso de $1.000.000 y un gasto de $300.000 del mismo mes. Comprueba el resultado de $700.000.
3. Crea una cuenta por cobrar y márcala como pagada. Comprueba cómo baja el pendiente por cobrar y aumenta el ingreso del Resumen. Repite con una cuenta por pagar para comprobar el gasto. Abre **Ver detalle** en una cuenta pagada y consulta ambos gráficos por categoría en **Resumen**.
4. Cierra sesión e inicia con otra empresa. Comprueba que el encabezado y los registros corresponden a la empresa activa.
5. Detén y reinicia el servidor. Accede a la primera empresa y verifica que sus registros siguen disponibles.
6. Descarga un CSV y un respaldo JSON desde **Reportes y datos**.
