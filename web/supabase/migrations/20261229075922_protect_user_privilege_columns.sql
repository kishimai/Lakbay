-- The app lets people insert and update their own row in public.users. Without
-- this guard that includes `role`, which other policies and functions trust.
-- Only trusted server code (service role, SECURITY DEFINER functions, the
-- dashboard's SQL editor) may set these columns.
create or replace function public.protect_user_privilege_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Not SECURITY DEFINER, so current_user is the API role making the request.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.role is distinct from 'passenger'
      or new.staff_id is not null
      or coalesce(new.is_contributor, false)
      or new.contributor_since is not null
    then
      raise exception 'Not allowed to set account privileges' using errcode = '42501';
    end if;
  elsif new.role is distinct from old.role
    or new.staff_id is distinct from old.staff_id
    or new.is_contributor is distinct from old.is_contributor
    or new.contributor_since is distinct from old.contributor_since
  then
    raise exception 'Not allowed to change account privileges' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_user_privilege_columns on public.users;
create trigger protect_user_privilege_columns
  before insert or update on public.users
  for each row execute function public.protect_user_privilege_columns();
