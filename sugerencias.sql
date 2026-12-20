begin;
create table if not exists ppay_panel.suggestions (
 id uuid primary key,
 created timestamptz not null default now(),
 actor text not null,
 message text not null check (length(trim(message)) between 1 and 1000),
 reviewed boolean not null default false
);
alter table ppay_panel.suggestions enable row level security;
revoke all on ppay_panel.suggestions from public, anon, authenticated;
grant select, insert, update(reviewed) on ppay_panel.suggestions to ppay_desafios_app;
create policy app on ppay_panel.suggestions for all to ppay_desafios_app using(true) with check(true);
commit;
