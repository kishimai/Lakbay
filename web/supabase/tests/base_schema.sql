-- A stand-in for the live database: the tables, triggers and policies that the
-- migrations in ../migrations change. Copied from the live project on 2026-12-30.
do $$ begin
  create role anon; create role authenticated; create role service_role bypassrls;
exception when duplicate_object then null; end $$;
create schema auth; create schema extensions;
grant usage on schema public, auth, extensions to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create table auth.users (id uuid primary key, email text);
-- PostGIS stand-ins
create function extensions.st_makepoint(float8, float8) returns point language sql as $$ select point($1, $2) $$;
create function extensions.st_makepoint(numeric, numeric) returns point language sql as $$ select point($1::float8, $2::float8) $$;
create function extensions.st_setsrid(point, integer) returns point language sql as $$ select $1 $$;
do $$ begin execute format('alter database %I set search_path = "$user", public, extensions', current_database()); end $$;
set search_path = "$user", public, extensions;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create table users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text, role text not null default 'passenger', full_name text, staff_id text unique,
  is_guest boolean default false, is_contributor boolean default false, contributor_since timestamptz);
create table regions (region_id uuid primary key default gen_random_uuid(), name text not null,
  created_by_user_id uuid references users (id));
create table passengers (
  id uuid primary key references users (id) on delete cascade,
  subscription_type text default 'none', status text default 'active', total_trips integer default 0,
  most_used_route uuid, created_at timestamptz default now(), points integer default 0,
  streak integer default 0, level integer default 1, last_trip_date date);
create table routes (
  id uuid primary key default gen_random_uuid(), route_code text not null unique,
  origin_type text check (origin_type in ('community', 'field', 'system')),
  proposed_by_user_id uuid references users (id),
  status text default 'draft' check (status in ('draft', 'active', 'temporarily_suspended', 'deprecated')),
  status_changed_by uuid references users (id), geometry jsonb not null, length_meters integer,
  last_geometry_update_at timestamptz, credit_status text default 'uncredited',
  updated_at timestamptz, deleted_at timestamptz, region_id uuid references regions (region_id),
  route_color text not null default '#0066CC', version integer not null default 1);
create table route_history (
  id uuid primary key, route_id uuid references routes (id) on delete cascade,
  change_type text check (change_type in ('geometry_update', 'stop_update', 'credit_granted', 'credit_adjusted', 'credit_revoked', 'route_deleted')),
  actor_user_id uuid references users (id), actor_role_at_time text,
  action_source text check (action_source in ('field_gps', 'web_operator')),
  recorded_at timestamptz default now(), effective_at timestamptz, geometry_snapshot jsonb,
  resolved_by_operator_id uuid references users (id), resolved_at timestamptz, version_number integer);
create table points_of_interest (
  id uuid primary key default gen_random_uuid(), type text, name text not null, geometry jsonb not null,
  region_id uuid references regions (region_id), status text default 'approved' check (status in ('pending', 'approved', 'rejected')),
  submitted_by uuid references users (id) on delete set null, reviewed_at timestamptz,
  reviewer_id uuid references users (id) on delete set null, reviewer_notes text);
create table graph_nodes (
  id uuid primary key default gen_random_uuid(), lat numeric not null, lng numeric not null,
  node_type text not null default 'virtual', poi_id uuid references points_of_interest (id) on delete cascade,
  region_id uuid not null references regions (region_id), created_at timestamptz default now(), geom point);
create table contributor_applications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users (id) on delete cascade,
  full_name text not null, email text not null, reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz default now(), reviewed_at timestamptz,
  reviewer_id uuid references users (id) on delete set null, reviewer_notes text);
create table route_suggestions (
  id uuid primary key default gen_random_uuid(), contributor_id uuid not null references users (id) on delete cascade,
  route_code text, raw_geometry jsonb not null, length_meters integer,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz default now(), reviewed_at timestamptz,
  reviewer_id uuid references users (id) on delete set null, reviewer_notes text,
  approved_route_id uuid references routes (id) on delete set null,
  suggested_route_id uuid references routes (id) on delete set null,
  change_type text default 'new' check (change_type in ('new', 'edit')),
  proposed_name text, proposed_color text, proposed_region_id uuid references regions (region_id));
create table audit_log (
  id uuid primary key default gen_random_uuid(), occurred_at timestamptz not null default now(),
  actor_user_id uuid references users (id) on delete set null, actor_role text, action_type text not null,
  target_type text not null, target_id uuid, details jsonb);

create function create_passenger_on_user_insert() returns trigger language plpgsql as $$
begin
  if new.role = 'passenger' or new.role is null then
    insert into public.passengers (id, created_at) values (new.id, now()) on conflict (id) do nothing;
  end if;
  return new;
end $$;
create trigger trg_create_passenger after insert on users for each row execute function create_passenger_on_user_insert();

create function handle_poi_insert() returns trigger language plpgsql as $$
begin
  if new.status = 'approved' then
    insert into public.graph_nodes (lat, lng, node_type, poi_id, region_id, geom) values (
      (new.geometry->'coordinates'->>1)::numeric(10,7), (new.geometry->'coordinates'->>0)::numeric(10,7),
      'poi_linked', new.id, new.region_id,
      ST_SetSRID(ST_MakePoint((new.geometry->'coordinates'->>0)::numeric, (new.geometry->'coordinates'->>1)::numeric), 4326))
    on conflict (poi_id) do nothing;
  end if;
  return new;
end $$;
create function handle_poi_update() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger poi_insert_trigger after insert on points_of_interest for each row execute function handle_poi_insert();
create trigger poi_update_trigger after update on points_of_interest for each row execute function handle_poi_update();

create function increment_route_version() returns trigger language plpgsql as $$
begin new.version = old.version + 1; return new; end $$;
create trigger increment_route_version_trigger before update on routes for each row
  when (old.geometry is distinct from new.geometry) execute function increment_route_version();

create function log_submission() returns trigger language plpgsql security definer as $$
declare item_name text;
begin
  if tg_table_name = 'contributor_applications' then item_name := new.full_name;
  elsif tg_table_name = 'route_suggestions' then item_name := new.proposed_name;
  elsif tg_table_name = 'points_of_interest' then item_name := new.name; end if;
  insert into public.audit_log (actor_user_id, actor_role, action_type, target_type, target_id, details)
  values (auth.uid(), (select role from public.users where id = auth.uid()), 'submit', tg_table_name, new.id,
    jsonb_build_object('name', item_name, 'status', new.status));
  return new;
end $$;
create trigger log_a after insert on contributor_applications for each row execute function log_submission();
create trigger log_b after insert on route_suggestions for each row execute function log_submission();
create trigger log_c after insert on points_of_interest for each row execute function log_submission();

create function review_contributor_application(p_application_id uuid, p_status text, p_reviewer_notes text default null) returns void language sql as '';
create function review_poi(p_poi_id uuid, p_status text, p_reviewer_notes text default null) returns void language sql as '';
create function review_route_suggestion(p_suggestion_id uuid, p_status text, p_reviewer_notes text default null) returns void language sql as '';

alter table users enable row level security; alter table passengers enable row level security;
alter table routes enable row level security; alter table route_history enable row level security;
alter table points_of_interest enable row level security; alter table graph_nodes enable row level security;
alter table contributor_applications enable row level security; alter table route_suggestions enable row level security;
alter table audit_log enable row level security;
create policy "Enable read for all authenticated users" on users for select using (auth.uid() is not null);
create policy "Enable insert for authenticated users" on users for insert with check (auth.uid() = id);
create policy "Enable update for own profile" on users for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can insert their own passenger record" on passengers for insert to authenticated with check (auth.uid() = id);
create policy "Users can update their own passenger record" on passengers for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can view their own passenger record" on passengers for select to authenticated using (auth.uid() = id);
create policy "Authenticated users can view routes" on routes for select using (auth.role() = 'authenticated');
create policy "Users can mark routes as deleted" on routes for update using (auth.uid() = proposed_by_user_id or exists (select 1 from users where users.id = auth.uid() and role = 'operator'));
create policy "Users can update routes they proposed" on routes for update using (auth.uid() = proposed_by_user_id or exists (select 1 from users where users.id = auth.uid() and role = 'operator'));
create policy "Authenticated users can view points_of_interest" on points_of_interest for select using (auth.role() = 'authenticated');
create policy "Contributors insert POIs" on points_of_interest for insert with check (auth.uid() = submitted_by);
create policy "Operators can insert points_of_interest" on points_of_interest for insert with check (exists (select 1 from users where users.id = auth.uid() and role = 'operator'));
create policy "Operators can insert graph_nodes" on graph_nodes for insert with check (exists (select 1 from users where users.id = auth.uid() and role = 'operator'));
create policy "Authenticated users can view graph_nodes" on graph_nodes for select using (auth.role() = 'authenticated');
create policy "Operators can view all applications" on contributor_applications for select using (exists (select 1 from users where users.id = auth.uid() and role = 'operator'));
create policy "Users insert own application" on contributor_applications for insert with check (auth.uid() = user_id);
create policy "Users view own applications" on contributor_applications for select using (auth.uid() = user_id);
create policy "Contributors insert route suggestions" on route_suggestions for insert with check (auth.uid() = contributor_id);
create policy "Contributors view own route suggestions" on route_suggestions for select using (auth.uid() = contributor_id);
