-- 006 (ALREADY APPLIED to the live project; do not re-run there).
-- Admin role + admin-only functions. Admin rights are checked on the server.

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

create or replace function public.is_app_admin()
returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from public.app_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

insert into public.app_admins (user_id)
select id from auth.users order by created_at asc limit 1
on conflict do nothing;

create or replace function public.admin_dashboard_stats()
returns jsonb language plpgsql security definer set search_path to ''
as $$
begin
  if not public.is_app_admin() then raise exception 'Not an admin'; end if;
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'recordings_pending', (select count(*) from public.community_recordings where status = 'pending'),
    'recordings_approved', (select count(*) from public.community_recordings where status = 'approved'),
    'recordings_rejected', (select count(*) from public.community_recordings where status = 'rejected'),
    'reviews_total', (select count(*) from public.community_recording_reviews),
    'voice_profiles', (select count(*) from public.voice_profiles),
    'voice_consented', (select count(*) from public.voice_profiles where consent_to_voice_cloning),
    'tts_requests_24h', (select count(*) from public.tts_requests where created_at > now() - interval '1 day'),
    'points_total', (select coalesce(sum(points), 0) from public.community_points_ledger)
  );
end;
$$;

create or replace function public.admin_list_recordings(p_status text default null, p_limit integer default 50)
returns table (id uuid, user_id uuid, user_email text, sentence text, status text, created_at timestamptz)
language plpgsql security definer set search_path to ''
as $$
begin
  if not public.is_app_admin() then raise exception 'Not an admin'; end if;
  if p_status is not null and p_status not in ('pending','approved','rejected') then
    raise exception 'Invalid status';
  end if;
  return query
    select r.id, r.user_id, u.email::text, s.text_content, r.status, r.created_at
    from public.community_recordings r
    join public.community_sentences s on s.id = r.sentence_id
    left join auth.users u on u.id = r.user_id
    where p_status is null or r.status = p_status
    order by r.created_at desc
    limit least(greatest(p_limit, 1), 200);
end;
$$;

create or replace function public.admin_set_recording_status(p_recording_id uuid, p_status text)
returns void language plpgsql security definer set search_path to ''
as $$
declare v_owner uuid;
begin
  if not public.is_app_admin() then raise exception 'Not an admin'; end if;
  if p_status not in ('pending','approved','rejected') then raise exception 'Invalid status'; end if;
  select r.user_id into v_owner from public.community_recordings r where r.id = p_recording_id;
  if not found then raise exception 'Recording not found'; end if;
  update public.community_recordings set status = p_status where id = p_recording_id;
  if p_status = 'approved' then
    insert into public.community_points_ledger (user_id, recording_id, points, reason)
    values (v_owner, p_recording_id, 10, 'admin_approved')
    on conflict (recording_id) do nothing;
  end if;
end;
$$;

create or replace function public.admin_top_points(p_limit integer default 20)
returns table (user_id uuid, user_email text, points bigint)
language plpgsql security definer set search_path to ''
as $$
begin
  if not public.is_app_admin() then raise exception 'Not an admin'; end if;
  return query
    select l.user_id, u.email::text, sum(l.points)::bigint
    from public.community_points_ledger l
    left join auth.users u on u.id = l.user_id
    group by l.user_id, u.email
    order by sum(l.points) desc
    limit least(greatest(p_limit, 1), 100);
end;
$$;

revoke all on function public.admin_dashboard_stats() from public, anon;
revoke all on function public.admin_list_recordings(text, integer) from public, anon;
revoke all on function public.admin_set_recording_status(uuid, text) from public, anon;
revoke all on function public.admin_top_points(integer) from public, anon;
grant execute on function public.admin_dashboard_stats() to authenticated;
grant execute on function public.admin_list_recordings(text, integer) to authenticated;
grant execute on function public.admin_set_recording_status(uuid, text) to authenticated;
grant execute on function public.admin_top_points(integer) to authenticated;
