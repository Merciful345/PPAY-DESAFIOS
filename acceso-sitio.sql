begin;
set local lock_timeout='4s';
alter table ppay_panel.config add column if not exists login_required boolean not null default false;
alter table ppay_panel.sessions add column if not exists viewer boolean not null default false;
commit;
