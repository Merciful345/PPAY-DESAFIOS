begin;
create table ppay_panel.profiles (
 actor text primary key,
 full_name text not null default '',
 employee_code text unique check(employee_code ~ '^U[0-9]{5,99}$'),
 team text not null default '',
 position_name text not null default '',
 supervisor text not null default ''
);
alter table ppay_panel.profiles enable row level security;
revoke all on ppay_panel.profiles from public, anon, authenticated;
grant select,insert,update on ppay_panel.profiles to ppay_desafios_app;
create policy app on ppay_panel.profiles for all to ppay_desafios_app using(true) with check(true);
commit;
