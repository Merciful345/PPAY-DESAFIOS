begin;
create table ppay_panel.updates (
 id integer generated always as identity primary key,
 published date not null,
 kind text not null default 'update' check(kind in ('update','fix')),
 title text not null check(length(trim(title)) between 1 and 120),
 description text not null check(length(trim(description)) between 1 and 2000),
 revision integer not null default 1
);
alter table ppay_panel.updates enable row level security;
revoke all on ppay_panel.updates from public, anon, authenticated;
grant select, insert, update, delete on ppay_panel.updates to ppay_desafios_app;
create policy app on ppay_panel.updates to ppay_desafios_app using(true) with check(true);
insert into ppay_panel.updates(published,title,description) values
('2026-12-16','Primera versión','Se publicó el catálogo de desafíos de Personal Pay con la consulta por ID de cliente.'),
('2026-12-17','Gestión de desafíos','La edición y la carga de participantes requieren acceso de administración. Se amplió la compatibilidad con libros mensuales.'),
('2026-12-17','Búsqueda automática','Al pegar el ID completo se inicia la búsqueda. El botón Ayuda explica cómo consultar las condiciones.'),
('2026-12-18','Consultas y acceso','El pie de página muestra el total de consultas y el acceso a administración.'),
('2026-12-18','Resultados más claros','Las tarjetas muestran el premio, el tope y las fechas de vigencia en el mismo orden para facilitar la comparación.'),
('2026-12-19','Administración','Admin+ incorpora gestión de usuarios, estadísticas, auditoría, comunicados, respaldos y cambio de contraseña. Las cargas usan la sesión activa.'),
('2026-12-19','Carga de participantes','Las listas grandes se envían por partes. Se conservan los IDs anteriores y se omiten los duplicados.'),
('2026-12-19','Calculadora de reintegros','En Beneficios podés calcular el reintegro según el importe, el porcentaje y el tope disponible.'),
('2026-12-19','Beneficios por mes','Al buscar un cliente, primero aparecen los beneficios del mes actual. Abrí el histórico para consultar los anteriores.'),
('2026-12-19','Catálogo en tarjetas','Alterná entre tabla y tarjetas junto a los filtros. El navegador recuerda tu elección.'),
('2026-12-19','Historial de actualizaciones','Desde el pie de página podés consultar qué cambió y cuándo.'),
('2026-12-19','Acceso al sitio','Admin+ puede exigir el inicio de sesión para consultar desafíos y beneficios. Si usás una computadora compartida, cerrá la sesión al terminar.'),
('2026-12-20','Ingreso según la cuenta','Al iniciar sesión, el sistema abre la vista correspondiente a tus permisos.');
commit;
