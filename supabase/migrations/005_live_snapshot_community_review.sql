-- 005: SNAPSHOT of what already runs in the live project (applied manually earlier as "V6").
-- Brings this repository in line with the live database. Safe to re-run.

create or replace function public.ensure_community_recording_audio_exists()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not exists (
    select 1 from storage.objects so
    where so.bucket_id = 'community-recordings'
      and so.name = new.audio_path
  ) then
    raise exception 'Uploaded audio object was not found in community-recordings';
  end if;
  return new;
end;
$function$;

drop trigger if exists community_recordings_require_audio_object on public.community_recordings;
create trigger community_recordings_require_audio_object
  before insert or update of audio_path on public.community_recordings
  for each row execute function public.ensure_community_recording_audio_exists();

-- The live insert policy forces status = 'pending' and a valid active Amharic sentence.
drop policy if exists community_recordings_insert_own on public.community_recordings;
drop policy if exists community_recordings_owner_insert on public.community_recordings;
create policy community_recordings_owner_insert on public.community_recordings
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and exists (
      select 1 from public.community_sentences s
      where s.id = community_recordings.sentence_id
        and s.active = true
        and s.language_code = 'am'
    )
  );

alter table public.community_recordings
  drop constraint if exists community_recordings_audio_owner_path;
alter table public.community_recordings
  add constraint community_recordings_audio_owner_path
  check (split_part(audio_path, '/', 1) = user_id::text);

-- review_community_recording(): the live version supersedes 002 and 003.
create or replace function public.review_community_recording(p_recording_id uuid, p_decision text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_reviewer_id uuid;
  v_owner_id uuid;
  v_status text;
  v_review_count integer;
  v_approvals integer;
  v_rejections integer;
  v_points_awarded integer := 0;
  v_ledger_id uuid;
begin
  v_reviewer_id := auth.uid();
  if v_reviewer_id is null then raise exception 'Authentication required'; end if;
  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid review decision';
  end if;

  select r.user_id, r.status into v_owner_id, v_status
  from public.community_recordings r where r.id = p_recording_id for update;

  if not found then raise exception 'Recording not found'; end if;
  if v_owner_id = v_reviewer_id then raise exception 'You cannot review your own recording'; end if;
  if v_status <> 'pending' then raise exception 'This recording is no longer pending review'; end if;

  if exists (select 1 from public.community_recording_reviews rr
             where rr.recording_id = p_recording_id and rr.reviewer_id = v_reviewer_id) then
    raise exception 'You have already reviewed this recording';
  end if;

  select count(*)::integer into v_review_count
  from public.community_recording_reviews rr where rr.recording_id = p_recording_id;
  if v_review_count >= 3 then raise exception 'This recording has reached its review limit'; end if;

  insert into public.community_recording_reviews (recording_id, reviewer_id, decision)
  values (p_recording_id, v_reviewer_id, p_decision);

  select count(*)::integer,
         count(*) filter (where rr.decision = 'approved')::integer,
         count(*) filter (where rr.decision = 'rejected')::integer
  into v_review_count, v_approvals, v_rejections
  from public.community_recording_reviews rr where rr.recording_id = p_recording_id;

  if v_approvals >= 2 then v_status := 'approved';
  elsif v_rejections >= 2 then v_status := 'rejected';
  elsif v_review_count >= 3 then
    if v_approvals > v_rejections then v_status := 'approved'; else v_status := 'rejected'; end if;
  else v_status := 'pending';
  end if;

  if v_status in ('approved', 'rejected') then
    update public.community_recordings set status = v_status where id = p_recording_id;
    if v_status = 'approved' then
      insert into public.community_points_ledger (user_id, recording_id, points, reason)
      values (v_owner_id, p_recording_id, 10, 'community_recording_approved')
      on conflict (recording_id) do nothing
      returning id into v_ledger_id;
      if v_ledger_id is not null then v_points_awarded := 10; end if;
    end if;
  end if;

  return jsonb_build_object('status', v_status, 'review_count', v_review_count,
    'approvals', v_approvals, 'rejections', v_rejections, 'points_awarded', v_points_awarded);
end;
$function$;

revoke all on function public.review_community_recording(uuid, text) from public, anon;
grant execute on function public.review_community_recording(uuid, text) to authenticated;
