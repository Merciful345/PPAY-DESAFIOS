begin;
create schema ppay_panel;
revoke all on schema ppay_panel from public;
create table ppay_panel.accounts(
 name text primary key,pass text not null,enabled boolean default true not null,
 permissions text[] not null,updated timestamptz default now() not null
);
create table ppay_panel.sessions(
 id uuid primary key, digest text unique not null,account text references ppay_panel.accounts(name),
 level text not null check(level in ('admin','plus')),created timestamptz default now() not null,
 expires timestamptz default now()+interval '30 minutes' not null, viewer boolean not null default false,
 check(account is null or level='admin')
);
create table ppay_panel.events(
 stamp timestamptz default clock_timestamp() not null,actor text not null,action text not null,detail text not null
);
create index on ppay_panel.events(stamp desc);
create table ppay_panel.config(
 id int primary key check(id=1), notice text not null default '', maintenance boolean not null default false, login_required boolean not null default false,
 backup_days int not null default 0 check(backup_days in (0,1,7,30)), accent text default '#5a4ff8' not null
);
insert into ppay_panel.config(id) values(1);
create table ppay_panel.metrics(hour timestamp primary key,total int not null,misses int not null);
create table ppay_panel.hits(day date,code text,total int not null,primary key(day,code));
grant usage on schema ppay_panel to ppay_desafios_app;
do $$
declare t text;
begin
 foreach t in array array['accounts','sessions','events','config','metrics','hits'] loop
  execute format('alter table ppay_panel.%I enable row level security',t);
  execute format('create policy app on ppay_panel.%I to ppay_desafios_app using(true) with check(true)',t);
 end loop;
end $$;
grant select,insert,update on ppay_panel.accounts,ppay_panel.metrics,ppay_panel.hits to ppay_desafios_app;
grant select,insert,delete on ppay_panel.sessions to ppay_desafios_app;
grant select,insert on ppay_panel.events to ppay_desafios_app;
grant select,update on ppay_panel.config to ppay_desafios_app;
commit;
