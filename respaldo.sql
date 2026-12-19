-- Ejecutar una sola vez en la segunda base, con un rol propietario.
begin;
create schema ppay_backup;
revoke all on schema ppay_backup from public;
create table ppay_backup.copias (
 id uuid not null,
 fecha timestamptz not null default now(),
 parte integer not null check(parte>=0),
 contenido bytea not null,
 primary key(id,parte)
);
revoke all on ppay_backup.copias from public;
create role ppay_backup_writer login;
grant usage on schema ppay_backup to ppay_backup_writer;
grant select,insert on ppay_backup.copias to ppay_backup_writer;
commit;
