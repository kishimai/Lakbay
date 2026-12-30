-- Each block raises if something is wrong. Run with ./run.sh
\set QUIET 1
create function pg_temp.act_as(who text) returns void language plpgsql security definer as $$
begin
  perform set_config('request.jwt.sub', coalesce((select id::text from auth.users where email = who), ''), false);
end $$;
create function pg_temp.fails(sql text, expected text) returns void language plpgsql as $$
begin
  begin execute sql;
  exception when others then
    if sqlerrm not ilike '%' || expected || '%' then raise exception 'wrong error for %: %', sql, sqlerrm; end if;
    return;
  end;
  raise exception 'should have failed: %', sql;
end $$;
create function pg_temp.ok(condition boolean, label text) returns void language plpgsql as $$
begin
  if condition is not true then raise exception 'FAILED: %', label; end if;
  raise notice 'ok  %', label;
end $$;

insert into auth.users select gen_random_uuid(), n from unnest(array['op', 'admin', 'driver', 'ana', 'ben', 'cora', 'ghost']) n;
insert into users (id, email, full_name, role, is_contributor)
select id, email, email, case email when 'op' then 'operator' when 'admin' then 'administration' when 'driver' then 'driver' else 'passenger' end, email = 'cora'
from auth.users where email <> 'ghost';
insert into regions values ('00000000-0000-0000-0000-0000000000a1', 'Angeles');
insert into routes (id, route_code, status, geometry, length_meters) values
  ('00000000-0000-0000-0000-0000000000b1', 'R1', 'active', '{"type":"LineString","properties":{"name":"Porac"},"coordinates":[[1,1],[2,2]]}', 10),
  ('00000000-0000-0000-0000-0000000000b2', 'R2', 'draft', '{"type":"LineString","coordinates":[]}', 0);
\set r1 '00000000-0000-0000-0000-0000000000b1'
\set region '00000000-0000-0000-0000-0000000000a1'

-- Trips
set role authenticated;
select pg_temp.act_as('');
select pg_temp.fails($$select start_trip('X', array['00000000-0000-0000-0000-0000000000b1']::uuid[])$$, 'Only passengers');
select pg_temp.act_as('op');
select pg_temp.fails($$select start_trip('X', array['00000000-0000-0000-0000-0000000000b1']::uuid[])$$, 'Only passengers');
select pg_temp.act_as('ana');
select pg_temp.fails($$select start_trip('X', array['00000000-0000-0000-0000-0000000000b2']::uuid[])$$, 'no longer available');
select pg_temp.fails($$select start_trip('X', '{}')$$, 'route_ids');
select pg_temp.fails($$select start_trip('X', null)$$, 'route_ids');
select id as first from start_trip('SM Clark', array[:'r1']::uuid[]) \gset
select id as trip from start_trip('  ', array[:'r1']::uuid[]) \gset
select pg_temp.ok((select count(*) = 1 from trips where status = 'active') and (select status = 'cancelled' from trips where id = :'first'), 'a new trip replaces the open one');
select pg_temp.fails($$update trips set points_awarded = 999$$, 'permission denied');
select pg_temp.fails($$insert into trips (passenger_id, destination_name, route_ids) values (auth.uid(), 'x', array[gen_random_uuid()])$$, 'permission denied');
update passengers set points = 9999;
select pg_temp.ok((select points = 0 from passengers), 'a passenger cannot change their own points');

select pg_temp.act_as('ben');
select pg_temp.ok((select count(*) = 0 from trips), 'trips are private');
select pg_temp.fails(format('select finish_trip(%L)', :'trip'), 'Trip not found');
select cancel_trip(:'trip');
select pg_temp.act_as('ana');
select pg_temp.ok((select status = 'active' from trips where id = :'trip'), 'another passenger cannot end your trip');

select finish_trip(:'trip');
select pg_temp.ok((select status = 'cancelled' and points_awarded = 0 from trips where id = :'trip') and (select points = 0 and total_trips = 0 from passengers), 'a trip under 3 minutes earns nothing');
select id as trip from start_trip('SM Clark', array[:'r1']::uuid[]) \gset
reset role; update trips set started_at = now() - interval '20 minutes' where id = :'trip'; set role authenticated;
select finish_trip(:'trip');
select finish_trip(:'trip');
select pg_temp.ok((select status = 'completed' and points_awarded = 15 from trips where id = :'trip') and (select points = 15 and total_trips = 1 and last_trip_date is not null from passengers), 'a finished trip earns 15 points, once');
select id as trip from start_trip('SM Clark', array[:'r1']::uuid[]) \gset
reset role; update trips set started_at = now() - interval '13 hours' where id = :'trip'; set role authenticated;
select finish_trip(:'trip');
select pg_temp.ok((select points = 15 from passengers), 'a trip left open for 13 hours earns nothing');

-- Submissions
insert into contributor_applications (user_id, full_name, email, reason) values (auth.uid(), 'Ana Cruz', 'a@b.c', 'help');
select pg_temp.fails($$insert into contributor_applications (user_id, full_name, email, reason, status) values (auth.uid(), 'A', 'a', 'a', 'approved')$$, 'row-level security');
select pg_temp.fails($$insert into points_of_interest (name, geometry, submitted_by, status) values ('P', '{}', auth.uid(), 'pending')$$, 'row-level security');
select id as app from contributor_applications \gset
select pg_temp.fails(format('select review_contributor_application(%L, %L)', :'app', 'approved'), 'Only operators');
select pg_temp.act_as('cora');
select pg_temp.fails($$insert into points_of_interest (name, geometry, submitted_by, status) values ('P', '{}', auth.uid(), 'approved')$$, 'row-level security');
insert into points_of_interest (name, geometry, submitted_by, status, region_id) values
  ('Terminal', '{"type":"Point","coordinates":[120.5,15.1]}', auth.uid(), 'pending', :'region'),
  ('No region', '{"type":"Point","coordinates":[120.5,15.1]}', auth.uid(), 'pending', null);
insert into route_suggestions (contributor_id, route_code, raw_geometry, length_meters, change_type, suggested_route_id) values
  (auth.uid(), 'NEW1', '{"type":"LineString","coordinates":[[1,1],[3,3]]}', 30, 'new', null),
  (auth.uid(), 'R1', '{"type":"LineString","coordinates":[[1,1],[4,4]]}', 40, 'edit', :'r1'),
  (auth.uid(), 'R1', '{"type":"LineString","coordinates":[[1,1],[5,5]]}', 50, 'new', null);

-- Review
select pg_temp.act_as('driver');
select pg_temp.fails(format('select review_contributor_application(%L, %L)', :'app', 'approved'), 'Only operators');
select pg_temp.act_as('ghost');
select pg_temp.fails(format('select review_contributor_application(%L, %L)', :'app', 'approved'), 'Only operators');
select pg_temp.act_as('op');
select pg_temp.fails(format('select review_contributor_application(%L, %L)', :'app', 'pending'), 'approve or reject');
select review_contributor_application(:'app', 'approved', 'Welcome');
select pg_temp.fails(format('select review_contributor_application(%L, %L)', :'app', 'rejected'), 'already reviewed');
select pg_temp.ok((select is_contributor and contributor_since is not null from users where email = 'ana') and (select reviewer_notes = 'Welcome' and reviewer_id = auth.uid() from contributor_applications), 'approving an application makes a contributor');

select pg_temp.fails(format('select review_poi(%L, %L)', (select id from points_of_interest where name = 'No region'), 'approved'), 'needs a region');
select review_poi(id, 'approved') from points_of_interest where name = 'Terminal';
select pg_temp.ok((select count(*) = 1 from graph_nodes), 'approving a place adds it to the map network');
insert into points_of_interest (name, geometry, region_id) values ('By operator', '{"type":"Point","coordinates":[1,2]}', :'region');
select pg_temp.ok((select count(*) = 2 from graph_nodes), 'an operator can add an approved place directly');

select pg_temp.ok((select count(*) = 3 from route_suggestions), 'operators can read suggestions');
select review_route_suggestion(id, 'approved') from route_suggestions where route_code = 'NEW1';
select pg_temp.ok((select status = 'draft' and length_meters = 30 from routes where route_code = 'NEW1') and (select approved_route_id is not null from route_suggestions where route_code = 'NEW1'), 'an approved new route is added as a draft');
select review_route_suggestion(id, 'approved') from route_suggestions where change_type = 'edit';
select pg_temp.ok((select version = 2 and length_meters = 40 and geometry->'coordinates' = '[[1,1],[4,4]]' and geometry->'properties'->>'name' = 'Porac' from routes where id = :'r1'), 'an approved change updates the route and keeps its name');
select pg_temp.fails(format('select review_route_suggestion(%L, %L)', (select id from route_suggestions where status = 'pending'), 'approved'), 'already exists');
select pg_temp.act_as('admin');
select review_route_suggestion(id, 'rejected', 'Duplicate') from route_suggestions where status = 'pending';
select pg_temp.ok((select count(*) = 0 from route_suggestions where status = 'pending'), 'an administrator can reject');

select pg_temp.act_as('cora');
update routes set status = 'active' where route_code = 'NEW1';
select pg_temp.ok((select status = 'draft' from routes where route_code = 'NEW1'), 'a contributor cannot publish their own route');
select pg_temp.act_as('op');
update routes set status = 'active' where route_code = 'NEW1';
select pg_temp.ok((select status = 'active' from routes where route_code = 'NEW1'), 'an operator can publish it');

-- Account deletion
select pg_temp.fails('select delete_own_account()', 'Staff accounts');
select pg_temp.act_as('');
select pg_temp.fails('select delete_own_account()', 'Not authenticated');
select pg_temp.act_as('cora'); select delete_own_account();
select pg_temp.act_as('ana'); select delete_own_account();
reset role;
select pg_temp.ok((select count(*) = 0 from auth.users where email in ('ana', 'cora')) and (select count(*) = 0 from trips) and (select count(*) = 0 from contributor_applications) and (select count(*) = 0 from route_suggestions), 'deleting an account removes its data');
select pg_temp.ok((select proposed_by_user_id is null from routes where route_code = 'NEW1') and (select count(*) = 3 from points_of_interest), 'approved routes and places stay, without the person');
select pg_temp.ok((select count(*) = 0 from audit_log where details::text like '%Ana Cruz%'), 'the applicant''s name leaves the log');
select pg_temp.ok((select count(*) = 5 from auth.users), 'nobody else is deleted');

set role anon;
select pg_temp.fails('select delete_own_account()', 'permission denied');
select pg_temp.fails($$select start_trip('x', '{}')$$, 'permission denied');
select pg_temp.fails('select * from trips', 'permission denied');
