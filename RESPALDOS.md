# Copias de desafíos

El respaldo manual incluye desafíos, vigencias, legales, enlaces guardados en las fichas, lanzamientos y listas de clientes. No incluye estadísticas, configuración del servidor, credenciales ni preferencias del navegador.

## Preparar el destino

1. Usá un proyecto PostgreSQL independiente. Ejecutá `respaldo.sql` una sola vez en ese proyecto. El rol de la aplicación puede leer e insertar copias. No tiene permisos para modificar o borrar copias anteriores.
2. Asigná una contraseña exclusiva al rol con `\password ppay_backup_writer` en psql como propietario. Guardala en el gestor de secretos.
3. Configurá las siguientes variables privadas en el servidor y reinicialo. En Vercel aplicá los secretos al entorno correspondiente y desplegá la nueva versión.

| Variable | Valor |
| --- | --- |
| `PPAY_BACKUP_URL` | URI PostgreSQL del rol de respaldo, sin parámetros de consulta. Usá TLS y codificá los caracteres especiales de la contraseña. Para Supabase usá el pooler de sesión con usuario `ppay_backup_writer.REFERENCIA` y puerto 5432. |
| `PPAY_BACKUP_KEY` | 32 bytes aleatorios en Base64. Generala una sola vez en un equipo seguro con `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. |

Guardá también la clave en una bóveda independiente. Sin ella no se recuperan las copias. No guardes estos valores en el repositorio, el navegador ni el chat.

## Crear y comprobar

En la instalación local de Windows, el servicio puede cargar la conexión y la clave desde `%LOCALAPPDATA%\DesafiosPPay\backup.dpapi`. Este archivo está protegido con la cuenta de Windows. Copiar solo el archivo a otra computadora no garantiza poder descifrarlo. Antes de reemplazar la PC, guardá la clave de recuperación en una bóveda independiente. Las variables del servidor tienen prioridad.

Para verificar cada lista después de guardar una copia, ejecutá `node respaldo.js listar` y luego `node respaldo.js verificar UUID_DE_LA_COPIA`. La comprobación lee y descifra todas las partes sin escribir en la base principal.

En Administración → Configuración → Copias de seguridad, elegí Crear respaldo y confirmá con la contraseña de administración. Cada copia es completa y ocupa espacio adicional. Comprobá la capacidad del destino antes de cada ejecución. No hay borrado automático. La verificación comprueba el contenido cifrado devuelto por PostgreSQL al insertar cada parte. Hacé pruebas de recuperación periódicas.

## Recuperar en un entorno aislado

Con las variables anteriores disponibles, ejecutá `node respaldo.js listar`. Prepará una tercera base vacía con el esquema de la aplicación, sus restricciones y la fila inicial de control con id 1. Definí `PPAY_RECOVERY_URL` para esa base con permisos de escritura y bloqueo de tablas. Ejecutá `node respaldo.js restaurar UUID_DE_LA_COPIA`. La operación rechaza un catálogo con datos y revierte la transacción ante errores. Validá las listas y el catálogo antes de cambiar la conexión de la aplicación. El comando no cambia la conexión activa.
