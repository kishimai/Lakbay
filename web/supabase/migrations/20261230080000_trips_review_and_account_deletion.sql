-- Trips, contributor review, and account deletion.

-- ---------------------------------------------------------------- Trips --

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  passenger_id uuid not null references public.passengers (id) on delete cascade,
  destination_name text not null check (char_length(destination_name) between 1 and 200),
  route_ids uuid[] not null check (cardinality(route_ids) between 1 and 5),
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  points_awarded integer not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create index trips_passenger_started_idx on public.trips (passenger_id, started_at desc);
create unique index trips_one_active_idx on public.trips (passenger_id) where status = 'active';

alter table public.trips enable row level security;
create policy "Passengers view own trips" on public.trips
  for select to authenticated using (passenger_id = (select auth.uid()));

-- Trips change only through the functions below, so nobody can award themselves points.
revoke all on public.trips from anon, authenticated;
grant select on public.trips to authenticated;

create function public.start_trip(p_destination_name text, p_route_ids uuid[])
returns public.trips
language plpgsql security definer set search_path = ''
as $$
declare
  v_trip public.trips;
begin
  if not exists (select 1 from public.passengers where id = auth.uid()) then
    raise exception 'Only passengers can start a trip' using errcode = '42501';
  end if;
  if exists (
    select 1 from unnest(p_route_ids) as r(id)
    where not exists (
      select 1 from public.routes where routes.id = r.id and deleted_at is null and status = 'active'
    )
  ) then
    raise exception 'That route is no longer available' using errcode = 'P0002';
  end if;

  update public.trips set status = 'cancelled', ended_at = now()
  where passenger_id = auth.uid() and status = 'active';

  insert into public.trips (passenger_id, destination_name, route_ids)
  values (auth.uid(), left(coalesce(nullif(btrim(p_destination_name), ''), 'Destination'), 200), p_route_ids)
  returning * into v_trip;
  return v_trip;
end;
$$;

-- A finished trip earns 15 points. One that ends within 3 minutes, or is left
-- open for over 12 hours, is closed as cancelled and earns nothing.
create function public.finish_trip(p_trip_id uuid)
returns public.trips
language plpgsql security definer set search_path = ''
as $$
declare
  v_trip public.trips;
  v_counts boolean;
begin
  select * into v_trip from public.trips
  where id = p_trip_id and passenger_id = auth.uid()
  for update;
  if not found then
    raise exception 'Trip not found' using errcode = 'P0002';
  end if;
  -- Finishing twice, for example after a lost connection, must not pay twice.
  if v_trip.status <> 'active' then
    return v_trip;
  end if;

  v_counts := now() - v_trip.started_at between interval '3 minutes' and interval '12 hours';

  update public.trips
  set status = case when v_counts then 'completed' else 'cancelled' end,
      points_awarded = case when v_counts then 15 else 0 end,
      ended_at = now()
  where id = v_trip.id
  returning * into v_trip;

  if v_counts then
    update public.passengers
    set total_trips = coalesce(total_trips, 0) + 1,
        points = coalesce(points, 0) + v_trip.points_awarded,
        last_trip_date = (now() at time zone 'Asia/Manila')::date
    where id = v_trip.passenger_id;
  end if;
  return v_trip;
end;
$$;

create function public.cancel_trip(p_trip_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.trips set status = 'cancelled', ended_at = now()
  where id = p_trip_id and passenger_id = auth.uid() and status = 'active';
$$;

-- Passengers could update their own row, which includes points and trip count.
drop policy "Users can update their own passenger record" on public.passengers;
drop policy "Users can insert their own passenger record" on public.passengers;
create policy "Users can insert their own passenger record" on public.passengers
  for insert to authenticated
  with check (
    id = (select auth.uid())
    and points = 0 and total_trips = 0 and streak = 0 and level = 1
    and subscription_type = 'none'
  );

-- --------------------------------------------------------------- Review --

create function public.require_reviewer(p_status text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  -- Written so that a missing profile fails the check too.
  if not exists (
    select 1 from public.users where id = auth.uid() and role in ('operator', 'administration')
  ) then
    raise exception 'Only operators and administrators can review submissions' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('approved', 'rejected') then
    raise exception 'A review must approve or reject' using errcode = '22023';
  end if;
  return auth.uid();
end;
$$;

create or replace function public.review_contributor_application(
  p_application_id uuid, p_status text, p_reviewer_notes text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reviewer uuid := public.require_reviewer(p_status);
  v_user_id uuid;
begin
  update public.contributor_applications
  set status = p_status, reviewed_at = now(), reviewer_id = v_reviewer, reviewer_notes = p_reviewer_notes
  where id = p_application_id and status = 'pending'
  returning user_id into v_user_id;
  if not found then
    raise exception 'This application was already reviewed or no longer exists' using errcode = 'P0002';
  end if;

  if p_status = 'approved' then
    update public.users
    set is_contributor = true, contributor_since = coalesce(contributor_since, now())
    where id = v_user_id;
  end if;
end;
$$;

create or replace function public.review_poi(
  p_poi_id uuid, p_status text, p_reviewer_notes text default null
) returns void
language plpgsql security definer set search_path = 'public', 'extensions'
as $$
declare
  v_reviewer uuid := public.require_reviewer(p_status);
  v_region_id uuid;
begin
  select region_id into v_region_id from public.points_of_interest
  where id = p_poi_id and status = 'pending' for update;
  if not found then
    raise exception 'This place was already reviewed or no longer exists' using errcode = 'P0002';
  end if;
  if p_status = 'approved' and v_region_id is null then
    raise exception 'This place needs a region before it can be approved' using errcode = '22023';
  end if;

  update public.points_of_interest
  set status = p_status, reviewed_at = now(), reviewer_id = v_reviewer, reviewer_notes = p_reviewer_notes
  where id = p_poi_id;
end;
$$;

create or replace function public.review_route_suggestion(
  p_suggestion_id uuid, p_status text, p_reviewer_notes text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reviewer uuid := public.require_reviewer(p_status);
  v_suggestion public.route_suggestions;
  v_route_id uuid;
  v_version integer;
  v_geometry jsonb;
begin
  select * into v_suggestion from public.route_suggestions
  where id = p_suggestion_id and status = 'pending' for update;
  if not found then
    raise exception 'This suggestion was already reviewed or no longer exists' using errcode = 'P0002';
  end if;

  if p_status = 'approved' then
    if v_suggestion.change_type = 'new' then
      if exists (select 1 from public.routes where route_code = v_suggestion.route_code) then
        raise exception 'A route with the code % already exists', v_suggestion.route_code using errcode = '23505';
      end if;
      insert into public.routes (
        route_code, geometry, route_color, region_id, origin_type, proposed_by_user_id,
        status, length_meters, last_geometry_update_at, updated_at
      ) values (
        coalesce(v_suggestion.route_code, 'SUG_' || gen_random_uuid()),
        v_suggestion.raw_geometry,
        coalesce(v_suggestion.proposed_color, '#0066CC'),
        v_suggestion.proposed_region_id,
        'community', v_suggestion.contributor_id, 'draft', v_suggestion.length_meters, now(), now()
      )
      returning id, version, geometry into v_route_id, v_version, v_geometry;
    else
      -- "||" keeps the route's name and color, which live inside its geometry.
      -- A trigger raises the version.
      update public.routes
      set geometry = geometry || v_suggestion.raw_geometry,
          route_color = coalesce(v_suggestion.proposed_color, route_color),
          region_id = coalesce(v_suggestion.proposed_region_id, region_id),
          length_meters = coalesce(v_suggestion.length_meters, length_meters),
          last_geometry_update_at = now(),
          updated_at = now()
      where id = v_suggestion.suggested_route_id and deleted_at is null
      returning id, version, geometry into v_route_id, v_version, v_geometry;
      if not found then
        raise exception 'The route this suggestion changes no longer exists' using errcode = 'P0002';
      end if;
    end if;

    insert into public.route_history (
      id, route_id, change_type, actor_user_id, actor_role_at_time, action_source,
      effective_at, geometry_snapshot, resolved_by_operator_id, resolved_at, version_number
    ) values (
      gen_random_uuid(), v_route_id, 'geometry_update', v_reviewer,
      (select role from public.users where id = v_reviewer), 'web_operator',
      now(), v_geometry, v_reviewer, now(), v_version
    );
  end if;

  update public.route_suggestions
  set status = p_status, reviewed_at = now(), reviewer_id = v_reviewer,
      reviewer_notes = p_reviewer_notes, approved_route_id = v_route_id
  where id = p_suggestion_id;
end;
$$;

-- Approving a place adds a graph node with "on conflict (poi_id)", which fails
-- without this index. graph_nodes also has no updated_at column to set.
create unique index graph_nodes_poi_id_key on public.graph_nodes (poi_id);

create or replace function public.handle_poi_update()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    insert into public.graph_nodes (lat, lng, node_type, poi_id, region_id, geom)
    values (
      (new.geometry->'coordinates'->>1)::numeric(10,7),
      (new.geometry->'coordinates'->>0)::numeric(10,7),
      'poi_linked', new.id, new.region_id,
      ST_SetSRID(ST_MakePoint(
        (new.geometry->'coordinates'->>0)::float8,
        (new.geometry->'coordinates'->>1)::float8
      ), 4326)
    )
    on conflict (poi_id) do update set
      lat = excluded.lat, lng = excluded.lng, region_id = excluded.region_id, geom = excluded.geom;
  elsif old.status = 'approved' and new.status is distinct from 'approved' then
    delete from public.graph_nodes where poi_id = new.id;
  end if;
  return new;
end;
$$;

-- Reviewers need to read what they review.
create policy "Reviewers view route suggestions" on public.route_suggestions
  for select to authenticated using (exists (
    select 1 from public.users where id = (select auth.uid()) and role in ('operator', 'administration')
  ));

-- Submissions must start as pending, and suggestions must come from a contributor.
-- Before this, any signed-in user could add a place that was already approved.
drop policy "Users insert own application" on public.contributor_applications;
create policy "Users insert own application" on public.contributor_applications
  for insert to authenticated with check (user_id = (select auth.uid()) and status = 'pending');

drop policy "Contributors insert POIs" on public.points_of_interest;
create policy "Contributors insert POIs" on public.points_of_interest
  for insert to authenticated with check (
    submitted_by = (select auth.uid()) and status = 'pending'
    and exists (select 1 from public.users where id = (select auth.uid()) and is_contributor)
  );

drop policy "Contributors insert route suggestions" on public.route_suggestions;
create policy "Contributors insert route suggestions" on public.route_suggestions
  for insert to authenticated with check (
    contributor_id = (select auth.uid()) and status = 'pending'
    and exists (select 1 from public.users where id = (select auth.uid()) and is_contributor)
  );

-- An approved route names its contributor as proposer. Two identical policies let
-- the proposer edit the route directly, including publishing it, with no review.
drop policy "Users can mark routes as deleted" on public.routes;
drop policy "Users can update routes they proposed" on public.routes;
create policy "Operators can update routes" on public.routes
  for update to authenticated using (exists (
    select 1 from public.users where id = (select auth.uid()) and role = 'operator'
  ));

-- ----------------------------------------------------- Account deletion --

-- Deletes the caller's own account. Trips, applications and route suggestions go
-- with it. Approved routes and places stay on the map without the person's name.
create function public.delete_own_account()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  -- Staff accounts are managed from the operator dashboard.
  if exists (select 1 from public.users where id = v_user_id and role <> 'passenger') then
    raise exception 'Staff accounts are removed by an operator' using errcode = '42501';
  end if;

  -- These references would block the delete.
  update public.routes set proposed_by_user_id = null where proposed_by_user_id = v_user_id;
  update public.routes set status_changed_by = null where status_changed_by = v_user_id;
  update public.route_history set actor_user_id = null where actor_user_id = v_user_id;

  -- The log keeps that an application was sent, but not the applicant's name.
  update public.audit_log set details = details - 'name'
  where actor_user_id = v_user_id and target_type = 'contributor_applications';

  delete from auth.users where id = v_user_id;
end;
$$;

-- -------------------------------------------------- Function permissions --

revoke execute on function
  public.start_trip(text, uuid[]), public.finish_trip(uuid), public.cancel_trip(uuid),
  public.review_contributor_application(uuid, text, text), public.review_poi(uuid, text, text),
  public.review_route_suggestion(uuid, text, text), public.delete_own_account(),
  public.require_reviewer(text)
from public, anon, authenticated;

grant execute on function
  public.start_trip(text, uuid[]), public.finish_trip(uuid), public.cancel_trip(uuid),
  public.review_contributor_application(uuid, text, text), public.review_poi(uuid, text, text),
  public.review_route_suggestion(uuid, text, text), public.delete_own_account()
to authenticated;
