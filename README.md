# FinControl Pyme

Aplicación local de control financiero para pequeños negocios. Proyecto final de prácticas de Ingeniería de Software de Paula Andrea Ramírez Casilimas.

## Ejecutar en Mac

Necesitas Python 3.9 o posterior. En Terminal o VS Code, abre la carpeta que contiene `server.py` y ejecuta:

```bash
python3 server.py
```

Abre [http://localhost:8000](http://localhost:8000). Para detener el servidor, presiona `Ctrl+C`. Si el puerto 8000 está ocupado, detén el servidor anterior o ejecuta `python3 server.py --port 8001` y abre la nueva dirección. El proyecto incluye la interfaz HTML/CSS/JavaScript y usa la biblioteca estándar de Python, incluido SQLite. No requiere instalar paquetes.

## Registrar una empresa

1. Abre FinControl Pyme y selecciona **Registrar empresa**.
2. Escribe el nombre de la empresa, un correo y una contraseña de 10 a 128 caracteres.
3. La cuenta queda activa y el nombre de la empresa aparece en el encabezado de todas las secciones.
4. Usa **Cerrar sesión** al terminar. Para volver, usa el correo y la contraseña elegidos.

Cada registro crea una empresa con una cuenta de acceso. Puedes registrar varias empresas con correos distintos en la misma instalación. Los movimientos y las cuentas de cada empresa se consultan desde su propia sesión.

## Funciones

- Registrar, editar, eliminar, buscar y filtrar ingresos y gastos en pesos colombianos enteros.
- Gestionar cuentas por cobrar y por pagar. Una cuenta pendiente aparece como **Vencida** cuando pasa su fecha de vencimiento. Marca **Pagada** desde la lista para registrar el pago con fecha de hoy o usa **Editar** para indicar otra fecha. Por cobrar suma un ingreso y por pagar suma un gasto. Al registrar el pago, la cuenta queda disponible solo desde **Ver detalle**. Los movimientos asociados se consultan desde **Ver cuenta**.
- Ver por separado los pendientes por cobrar y por pagar y consultar los totales históricos en **Resumen**, y seleccionar un mes para consultar el resultado estimado y los gráficos de dona por categoría.
- Descargar CSV de movimientos, cuentas por cobrar y cuentas por pagar. Si Excel pide un separador, elige punto y coma.
- Descargar y restaurar un respaldo JSON, agregar datos de ejemplo y limpiar los registros con confirmación.

## Base de datos y migración

El servidor crea `data/fincontrol.sqlite3` dentro del proyecto. Los registros persisten al cerrar el navegador o reiniciar el servidor. Si trabajas con varias copias del proyecto, inicia el servidor desde la que contiene tu base, o indica su ruta con `--db`.

### Continuar con una base existente

Este ZIP incluye el código. Si ya usabas FinControl Pyme, detén el servidor anterior y copia el archivo `data/fincontrol.sqlite3` de la versión que venías usando a la carpeta `data/` del proyecto nuevo. Crea esa carpeta si hace falta. También puedes dejar la base donde está y arrancar con `python3 server.py --db "/ruta/a/fincontrol.sqlite3"`. Las bases de carpetas distintas contienen datos independientes.

### Datos de versiones anteriores

- **SQLite anterior sin cuentas.** Detén el servidor antes de copiar tu archivo anterior a `data/fincontrol.sqlite3` del proyecto nuevo. Inicia el nuevo servidor, registra tu empresa y detén el servidor. En Terminal, ejecuta `python3 server.py --migrar-a tu-correo@empresa.com` con tu correo real y vuelve a iniciar el servidor. El comando asigna los registros sin propietario a esa empresa, que debe estar vacía.
- **Respaldo JSON anterior.** Inicia sesión en la empresa de destino y usa **Reportes y datos → Restaurar desde un respaldo**. La restauración requiere que el respaldo incluya intactas las cuentas pagadas actuales. La limpieza elimina los movimientos manuales y las cuentas pendientes. Si los registros siguen en el navegador de la versión antigua, descarga primero el JSON desde esa versión.

Las cuentas que ya figuraban como pagadas antes de esta actualización conservan su estado. Puedes consultar esas cuentas desde **Ver detalle**, donde aparecen sin fecha de pago si el dato falta. SQLite incorpora la columna de fecha de pago al iniciar. Los respaldos nuevos usan el formato JSON versión 2 y esta versión también admite importar respaldos versión 1.

El JSON incluye registros financieros de una empresa. Guarda una copia fuera del repositorio. Para copiar el archivo SQLite completo, detén el servidor primero. Ese archivo también incluye las cuentas de acceso y las sesiones.

## Arquitectura

La interfaz usa una API HTTP en Python. El servidor guarda la contraseña derivada con PBKDF2-SHA256 y una sal individual. La sesión vence en ocho horas y usa una cookie HttpOnly. El backend identifica a la empresa a partir de la sesión y aplica ese alcance a todas las lecturas y escrituras de datos financieros. SQLite confirma los cambios en una transacción y la revisión por empresa detecta modificaciones simultáneas.

Esta configuración escucha en la interfaz local. Compartir el servicio por internet, habilitar varios usuarios en una misma empresa o recuperar contraseñas por correo requiere trabajo adicional.

Consulta [la guía del código y la demostración](docs/GUIA_CODIGO.md).

## Si tienes la version MVP que es la version anterior de FinControl Pyme

Abre tu clon existente de `PaulaAn1/fincontrol-pyme` y copia a su raíz el contenido de la carpeta `FinControl_Pyme` del ZIP. Conserva la carpeta `.git` del clon. Incluye el archivo oculto `.gitignore`, que excluye la base y los respaldos con nombres predeterminados. Si tu clon local tiene carpetas de versiones anteriores, usa un clon limpio o aparta esas carpetas antes de preparar el commit. Revisa `git status --short` y conserva tus copias de SQLite fuera del commit.

```bash
git add .gitignore auth.py server.py README.md index.html css/styles.css js/app.js js/storage.js js/reports.js docs/GUIA_CODIGO.md
git commit -m "Consolida la entrega final de FinControl Pyme"
git push origin main
```
