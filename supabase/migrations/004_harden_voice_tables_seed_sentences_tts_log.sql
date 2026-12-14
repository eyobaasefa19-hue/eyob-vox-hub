-- 004 (ALREADY APPLIED to the live project on 2026-12-14; do not re-run there).
-- Hardens voice tables, adds missing policies, restricts grants, bucket limits,
-- TTS request log (rate limiting) and seeds Amharic sentences.

alter table public.voice_profiles alter column status set default 'collecting';
alter table public.voice_profiles alter column consent_to_voice_cloning set default false;
alter table public.voice_profiles alter column allow_public_use set default false;
alter table public.voice_profiles alter column user_id set not null;
alter table public.voice_profiles alter column display_name set not null;
alter table public.voice_profiles alter column consent_to_voice_cloning set not null;
alter table public.voice_profiles alter column allow_public_use set not null;
alter table public.voice_profiles alter column status set not null;

alter table public.voice_profiles
  add constraint voice_profiles_user_fk foreign key (user_id) references auth.users(id) on delete cascade,
  add constraint voice_profiles_user_unique unique (user_id),
  add constraint voice_profiles_status_check check (status in ('collecting','ready','training','available','rejected')),
  add constraint voice_profiles_name_check check (length(trim(display_name)) between 1 and 80),
  add constraint voice_profiles_consent_check check (consent_to_voice_cloning = false or consent_at is not null);

alter table public.voice_training_samples alter column voice_profile_id drop default;
alter table public.voice_training_samples alter column user_id drop default;
alter table public.voice_training_samples alter column voice_profile_id set not null;
alter table public.voice_training_samples alter column user_id set not null;
alter table public.voice_training_samples alter column transcript set not null;
alter table public.voice_training_samples alter column audio_path set not null;
alter table public.voice_training_samples alter column status set not null;

alter table public.voice_training_samples
  add constraint vts_profile_fk foreign key (voice_profile_id) references public.voice_profiles(id) on delete cascade,
  add constraint vts_user_fk foreign key (user_id) references auth.users(id) on delete cascade,
  add constraint vts_audio_path_unique unique (audio_path),
  add constraint vts_status_check check (status in ('pending','approved','rejected')),
  add constraint vts_transcript_check check (length(trim(transcript)) between 1 and 1000),
  add constraint vts_duration_check check (duration_seconds is null or duration_seconds between 1 and 600),
  add constraint vts_audio_owner_path check (split_part(audio_path, '/', 1) = user_id::text);

create index if not exists vts_profile_idx on public.voice_training_samples(voice_profile_id);

revoke all on public.voice_profiles from anon, authenticated;
revoke all on public.voice_training_samples from anon, authenticated;
revoke all on public.validations from anon, authenticated;

grant select, insert, delete on public.voice_profiles to authenticated;
grant update (display_name, consent_to_voice_cloning, consent_at, allow_public_use)
  on public.voice_profiles to authenticated;
grant select, insert, delete on public.voice_training_samples to authenticated;

drop policy if exists "Enable insert for users based on user_id" on public.voice_profiles;
drop policy if exists voice_profiles_insert_own on public.voice_profiles;
create policy voice_profiles_insert_own on public.voice_profiles
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'collecting');

drop policy if exists voice_profiles_update_own on public.voice_profiles;
create policy voice_profiles_update_own on public.voice_profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists voice_profiles_delete_own on public.voice_profiles;
create policy voice_profiles_delete_own on public.voice_profiles
  for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists voice_samples_select_own on public.voice_training_samples;
create policy voice_samples_select_own on public.voice_training_samples
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists voice_samples_insert_own on public.voice_training_samples;
create policy voice_samples_insert_own on public.voice_training_samples
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and exists (
      select 1 from public.voice_profiles p
      where p.id = voice_profile_id
        and p.user_id = (select auth.uid())
        and p.consent_to_voice_cloning = true
    )
  );

drop policy if exists voice_samples_delete_own on public.voice_training_samples;
create policy voice_samples_delete_own on public.voice_training_samples
  for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists voice_samples_storage_read_own on storage.objects;
create policy voice_samples_storage_read_own on storage.objects
  for select to authenticated
  using (bucket_id = 'voice-training-samples'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists voice_samples_storage_delete_own on storage.objects;
create policy voice_samples_storage_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'voice-training-samples'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

update storage.buckets set file_size_limit = 26214400
where id in ('voice-training-samples','community-recordings');

create table if not exists public.tts_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('preset','clone')),
  char_count integer not null check (char_count between 1 and 3000),
  created_at timestamptz not null default now()
);
create index if not exists tts_requests_user_time_idx on public.tts_requests(user_id, created_at desc);
alter table public.tts_requests enable row level security;
revoke all on public.tts_requests from anon, authenticated;
grant select, insert on public.tts_requests to authenticated;

drop policy if exists tts_requests_select_own on public.tts_requests;
create policy tts_requests_select_own on public.tts_requests
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists tts_requests_insert_own on public.tts_requests;
create policy tts_requests_insert_own on public.tts_requests
  for insert to authenticated with check (user_id = (select auth.uid()));

insert into public.community_sentences (text_content, category)
select v.t, v.c from (values
 ('ዛሬ ጠዋት ወደ ገበያ ሄድኩ።', 'ዕለታዊ ንግግር'),
 ('እባክህ በሩን ዝጋው።', 'ዕለታዊ ንግግር'),
 ('ውሃ መጠጣት ለጤና በጣም ጠቃሚ ነው።', 'ንባብ'),
 ('ትምህርት ቤት ከቤታችን አጠገብ ይገኛል።', 'ዕለታዊ ንግግር'),
 ('እናቴ ጣፋጭ ምግብ አዘጋጀች።', 'ዕለታዊ ንግግር'),
 ('ነገ ከጓደኞቼ ጋር እንገናኛለን።', 'ዕለታዊ ንግግር'),
 ('አዲስ አበባ የኢትዮጵያ ዋና ከተማ ናት።', 'ንባብ'),
 ('ልጆቹ በግቢው ውስጥ ኳስ ይጫወታሉ።', 'ንባብ'),
 ('ዝናብ ስለሚመጣ ጃንጥላህን ያዝ።', 'ዕለታዊ ንግግር'),
 ('መጽሐፍ ማንበብ እውቀትን ያሳድጋል።', 'ንባብ'),
 ('አውቶቡሱ በአምስት ሰዓት ይደርሳል።', 'ዕለታዊ ንግግር'),
 ('እባክዎ ትንሽ ቀስ ብለው ይናገሩ።', 'ዕለታዊ ንግግር'),
 ('ይህ መንገድ ወደ ባሕር ዳር ይወስዳል።', 'ንባብ'),
 ('ኢትዮጵያ ብዙ ቋንቋዎችና ባህሎች ያሏት አገር ናት።', 'ንባብ'),
 ('ገበሬው በማለዳ ወደ እርሻው ሄደ።', 'ንባብ'),
 ('እንኳን ለልደትህ አደረሰህ።', 'ዕለታዊ ንግግር'),
 ('አንድ፣ ሁለት፣ ሦስት፣ አራት፣ አምስት።', 'ቁጥሮችና ጥያቄዎች'),
 ('ከአሥር እስከ ሃያ ድረስ ቁጠር።', 'ቁጥሮችና ጥያቄዎች'),
 ('ሰዓቱ ስንት ነው?', 'ቁጥሮችና ጥያቄዎች'),
 ('ስምህ ማን ይባላል?', 'ቁጥሮችና ጥያቄዎች'),
 ('ይቅርታ፣ በደንብ አልሰማሁህም።', 'ዕለታዊ ንግግር'),
 ('አመሰግናለሁ፣ በጣም ደስ ብሎኛል።', 'ዕለታዊ ንግግር'),
 ('መልካም የሥራ ቀን ይሁንልህ።', 'ዕለታዊ ንግግር'),
 ('ጤና ይስጥልኝ፤ እንኳን ደህና መጡ።', 'ዕለታዊ ንግግር'),
 ('ተማሪዎች በየቀኑ የቤት ሥራቸውን መሥራት አለባቸው።', 'ንባብ'),
 ('ክረምቱ ሲመጣ ሜዳው ሁሉ አረንጓዴ ይሆናል።', 'ንባብ'),
 ('ዛሬ ማታ ዜና እመለከታለሁ።', 'ዕለታዊ ንግግር')
) as v(t, c)
where not exists (select 1 from public.community_sentences s where s.text_content = v.t);
