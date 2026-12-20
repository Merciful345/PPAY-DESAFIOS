begin;
create unlogged table ppay_panel.upload_parts (
  session_id uuid not null references ppay_panel.sessions(id) on delete cascade,
  upload_id uuid not null,
  challenge uuid not null,
  revision integer not null,
  part integer not null check(part between 0 and 63),
  payload bytea not null,
  created timestamptz not null default now(),
  primary key(session_id,upload_id,part)
);
alter table ppay_panel.upload_parts enable row level security;
create policy app on ppay_panel.upload_parts to ppay_desafios_app using(true) with check(true);
grant select,insert,delete on ppay_panel.upload_parts to ppay_desafios_app;
commit;
