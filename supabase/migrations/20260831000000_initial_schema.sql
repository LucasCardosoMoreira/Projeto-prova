create extension if not exists "pgcrypto";

create type public.exam_status as enum (
  'uploading',
  'processing',
  'needs_review',
  'ready',
  'in_progress',
  'paused',
  'completed',
  'corrected',
  'archived',
  'error'
);

create type public.exam_file_type as enum (
  'exam_pdf',
  'answer_key_pdf',
  'thumbnail',
  'export'
);

create type public.answer_key_status as enum (
  'draft',
  'needs_review',
  'confirmed'
);

create type public.answer_key_item_status as enum (
  'valid',
  'cancelled',
  'changed',
  'multiple',
  'unknown'
);

create type public.attempt_status as enum (
  'not_started',
  'in_progress',
  'paused',
  'submitted',
  'corrected'
);

create type public.annotation_type as enum (
  'pen',
  'highlighter',
  'selection',
  'page_strokes'
);

create type public.processing_job_type as enum (
  'exam_import',
  'answer_key_import',
  'classification'
);

create type public.processing_job_status as enum (
  'queued',
  'processing',
  'completed',
  'failed'
);

create type public.processing_step as enum (
  'upload',
  'extracting_text',
  'detecting_metadata',
  'detecting_questions',
  'detecting_version',
  'extracting_answer_key',
  'classifying_questions',
  'completed'
);

create type public.question_result_status as enum (
  'correct',
  'incorrect',
  'blank',
  'cancelled'
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.exam_boards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null,
  aliases text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (name),
  unique (normalized_name)
);

create table public.disciplines (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null,
  created_at timestamptz not null default now(),
  unique (normalized_name)
);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  discipline_id uuid not null references public.disciplines(id) on delete cascade,
  name text not null,
  normalized_name text not null,
  created_at timestamptz not null default now(),
  unique (discipline_id, normalized_name)
);

create table public.subtopics (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics(id) on delete cascade,
  name text not null,
  normalized_name text not null,
  created_at timestamptz not null default now(),
  unique (topic_id, normalized_name)
);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  organization text,
  contest_name text,
  position_name text,
  year integer check (year is null or year between 1900 and 2200),
  exam_board_id uuid references public.exam_boards(id) on delete set null,
  question_count integer not null check (question_count > 0 and question_count <= 300),
  status public.exam_status not null default 'uploading',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  deleted_at timestamptz
);

create table public.exam_files (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  file_type public.exam_file_type not null,
  storage_bucket text not null,
  storage_path text not null,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  checksum text,
  created_at timestamptz not null default now(),
  unique (storage_bucket, storage_path)
);

create table public.exam_versions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  name text not null,
  code text,
  color text,
  is_selected boolean not null default false,
  confidence numeric(5,4) check (confidence is null or confidence between 0 and 1),
  created_at timestamptz not null default now(),
  unique (exam_id, name)
);

create unique index exam_versions_one_selected_per_exam
  on public.exam_versions(exam_id)
  where is_selected;

create table public.answer_keys (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  exam_version_id uuid references public.exam_versions(id) on delete set null,
  status public.answer_key_status not null default 'draft',
  source text not null check (source in ('manual', 'pdf_extract', 'import')),
  confidence numeric(5,4) check (confidence is null or confidence between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.answer_key_items (
  id uuid primary key default gen_random_uuid(),
  answer_key_id uuid not null references public.answer_keys(id) on delete cascade,
  question_number integer not null check (question_number > 0),
  correct_answer text,
  status public.answer_key_item_status not null default 'unknown',
  created_at timestamptz not null default now(),
  unique (answer_key_id, question_number)
);

create table public.exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  number integer not null check (number > 0),
  page_start integer check (page_start is null or page_start > 0),
  page_end integer check (page_end is null or page_end > 0),
  text_content text,
  discipline_id uuid references public.disciplines(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  subtopic_id uuid references public.subtopics(id) on delete set null,
  classification_confidence numeric(5,4) check (classification_confidence is null or classification_confidence between 0 and 1),
  created_at timestamptz not null default now(),
  unique (exam_id, number)
);

create table public.question_alternatives (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.exam_questions(id) on delete cascade,
  label text not null,
  content text,
  unique (question_id, label)
);

create table public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status public.attempt_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  paused_at timestamptz,
  finished_at timestamptz,
  elapsed_seconds integer not null default 0 check (elapsed_seconds >= 0),
  current_page integer not null default 1 check (current_page > 0),
  current_question integer not null default 1 check (current_question > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  question_id uuid references public.exam_questions(id) on delete set null,
  question_number integer not null check (question_number > 0),
  selected_answer text,
  flagged boolean not null default false,
  answered_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (attempt_id, question_number)
);

create table public.annotations (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  type public.annotation_type not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.exam_results (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  correct_count integer not null default 0 check (correct_count >= 0),
  incorrect_count integer not null default 0 check (incorrect_count >= 0),
  blank_count integer not null default 0 check (blank_count >= 0),
  cancelled_count integer not null default 0 check (cancelled_count >= 0),
  score_percentage numeric(5,2) not null default 0 check (score_percentage between 0 and 100),
  created_at timestamptz not null default now(),
  unique (attempt_id)
);

create table public.question_results (
  id uuid primary key default gen_random_uuid(),
  exam_result_id uuid not null references public.exam_results(id) on delete cascade,
  question_id uuid references public.exam_questions(id) on delete set null,
  question_number integer not null check (question_number > 0),
  user_answer text,
  correct_answer text,
  result public.question_result_status not null,
  created_at timestamptz not null default now(),
  unique (exam_result_id, question_number)
);

create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  job_type public.processing_job_type not null,
  status public.processing_job_status not null default 'queued',
  progress integer not null default 0 check (progress between 0 and 100),
  current_step public.processing_step not null default 'upload',
  error_message text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.classification_runs (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  status public.processing_job_status not null default 'queued',
  model text,
  created_at timestamptz not null default now()
);

create table public.question_classifications (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.exam_questions(id) on delete cascade,
  discipline_id uuid references public.disciplines(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  subtopic_id uuid references public.subtopics(id) on delete set null,
  confidence numeric(5,4) check (confidence is null or confidence between 0 and 1),
  source text not null check (source in ('ai', 'manual', 'import')),
  created_at timestamptz not null default now()
);

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create function public.is_exam_owner(target_exam_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
    from public.exams
    where id = target_exam_id
      and user_id = (select auth.uid())
  );
$$;

create function public.is_attempt_owner(target_attempt_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
    from public.exam_attempts
    where id = target_attempt_id
      and user_id = (select auth.uid())
  );
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

create trigger exams_touch_updated_at
  before update on public.exams
  for each row execute function public.touch_updated_at();

create trigger answer_keys_touch_updated_at
  before update on public.answer_keys
  for each row execute function public.touch_updated_at();

create trigger exam_attempts_touch_updated_at
  before update on public.exam_attempts
  for each row execute function public.touch_updated_at();

create trigger annotations_touch_updated_at
  before update on public.annotations
  for each row execute function public.touch_updated_at();

create trigger processing_jobs_touch_updated_at
  before update on public.processing_jobs
  for each row execute function public.touch_updated_at();

create index exams_user_status_created_idx on public.exams(user_id, status, created_at desc);
create index exams_exam_board_idx on public.exams(exam_board_id);
create index exam_files_exam_idx on public.exam_files(exam_id, file_type);
create index exam_files_user_idx on public.exam_files(user_id);
create index exam_versions_exam_idx on public.exam_versions(exam_id);
create index answer_keys_exam_idx on public.answer_keys(exam_id);
create index answer_key_items_key_question_idx on public.answer_key_items(answer_key_id, question_number);
create index exam_questions_exam_number_idx on public.exam_questions(exam_id, number);
create index exam_questions_discipline_idx on public.exam_questions(discipline_id);
create index question_alternatives_question_idx on public.question_alternatives(question_id);
create index exam_attempts_exam_user_idx on public.exam_attempts(exam_id, user_id, status);
create index user_answers_attempt_question_idx on public.user_answers(attempt_id, question_number);
create index annotations_attempt_page_idx on public.annotations(attempt_id, page_number);
create index annotations_user_exam_idx on public.annotations(user_id, exam_id);
create index annotations_exam_idx on public.annotations(exam_id);
create unique index annotations_one_page_strokes_row_idx
  on public.annotations(attempt_id, page_number, type)
  where type = 'page_strokes';
create index exam_results_user_exam_idx on public.exam_results(user_id, exam_id, created_at desc);
create index exam_results_exam_idx on public.exam_results(exam_id);
create index question_results_result_idx on public.question_results(exam_result_id, result);
create index question_results_question_idx on public.question_results(question_id);
create index processing_jobs_user_status_idx on public.processing_jobs(user_id, status, created_at desc);
create index processing_jobs_exam_idx on public.processing_jobs(exam_id);
create index classification_runs_exam_idx on public.classification_runs(exam_id);
create index question_classifications_question_idx on public.question_classifications(question_id);
create index question_classifications_discipline_idx on public.question_classifications(discipline_id);
create index question_classifications_topic_idx on public.question_classifications(topic_id);
create index question_classifications_subtopic_idx on public.question_classifications(subtopic_id);
create index answer_keys_exam_version_idx on public.answer_keys(exam_version_id);
create index exam_attempts_user_idx on public.exam_attempts(user_id);
create index exam_questions_topic_idx on public.exam_questions(topic_id);
create index exam_questions_subtopic_idx on public.exam_questions(subtopic_id);
create index user_answers_question_idx on public.user_answers(question_id);

alter table public.profiles enable row level security;
alter table public.exam_boards enable row level security;
alter table public.disciplines enable row level security;
alter table public.topics enable row level security;
alter table public.subtopics enable row level security;
alter table public.exams enable row level security;
alter table public.exam_files enable row level security;
alter table public.exam_versions enable row level security;
alter table public.answer_keys enable row level security;
alter table public.answer_key_items enable row level security;
alter table public.exam_questions enable row level security;
alter table public.question_alternatives enable row level security;
alter table public.exam_attempts enable row level security;
alter table public.user_answers enable row level security;
alter table public.annotations enable row level security;
alter table public.exam_results enable row level security;
alter table public.question_results enable row level security;
alter table public.processing_jobs enable row level security;
alter table public.classification_runs enable row level security;
alter table public.question_classifications enable row level security;

create policy "Profiles are visible to owner"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "Profiles are inserted by owner"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "Profiles are updated by owner"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Reference boards are readable"
  on public.exam_boards for select
  to anon, authenticated
  using (true);

create policy "Reference disciplines are readable"
  on public.disciplines for select
  to anon, authenticated
  using (true);

create policy "Reference topics are readable"
  on public.topics for select
  to anon, authenticated
  using (true);

create policy "Reference subtopics are readable"
  on public.subtopics for select
  to anon, authenticated
  using (true);

create policy "Users read own exams"
  on public.exams for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users create own exams"
  on public.exams for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users update own exams"
  on public.exams for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users delete own exams"
  on public.exams for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users read own exam files"
  on public.exam_files for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users create own exam files"
  on public.exam_files for insert
  to authenticated
  with check ((select auth.uid()) = user_id and public.is_exam_owner(exam_id));

create policy "Users update own exam files"
  on public.exam_files for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.is_exam_owner(exam_id));

create policy "Users delete own exam files"
  on public.exam_files for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users manage own exam versions"
  on public.exam_versions for all
  to authenticated
  using (public.is_exam_owner(exam_id))
  with check (public.is_exam_owner(exam_id));

create policy "Users manage own answer keys"
  on public.answer_keys for all
  to authenticated
  using (public.is_exam_owner(exam_id))
  with check (public.is_exam_owner(exam_id));

create policy "Users manage own answer key items"
  on public.answer_key_items for all
  to authenticated
  using (
    exists (
      select 1
      from public.answer_keys ak
      where ak.id = answer_key_id
        and public.is_exam_owner(ak.exam_id)
    )
  )
  with check (
    exists (
      select 1
      from public.answer_keys ak
      where ak.id = answer_key_id
        and public.is_exam_owner(ak.exam_id)
    )
  );

create policy "Users manage own exam questions"
  on public.exam_questions for all
  to authenticated
  using (public.is_exam_owner(exam_id))
  with check (public.is_exam_owner(exam_id));

create policy "Users manage own question alternatives"
  on public.question_alternatives for all
  to authenticated
  using (
    exists (
      select 1
      from public.exam_questions q
      where q.id = question_id
        and public.is_exam_owner(q.exam_id)
    )
  )
  with check (
    exists (
      select 1
      from public.exam_questions q
      where q.id = question_id
        and public.is_exam_owner(q.exam_id)
    )
  );

create policy "Users read own attempts"
  on public.exam_attempts for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users create own attempts"
  on public.exam_attempts for insert
  to authenticated
  with check ((select auth.uid()) = user_id and public.is_exam_owner(exam_id));

create policy "Users update own attempts"
  on public.exam_attempts for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.is_exam_owner(exam_id));

create policy "Users delete own attempts"
  on public.exam_attempts for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users manage own answers"
  on public.user_answers for all
  to authenticated
  using (public.is_attempt_owner(attempt_id))
  with check (public.is_attempt_owner(attempt_id));

create policy "Users manage own annotations"
  on public.annotations for all
  to authenticated
  using ((select auth.uid()) = user_id and public.is_attempt_owner(attempt_id) and public.is_exam_owner(exam_id))
  with check ((select auth.uid()) = user_id and public.is_attempt_owner(attempt_id) and public.is_exam_owner(exam_id));

create policy "Users manage own results"
  on public.exam_results for all
  to authenticated
  using ((select auth.uid()) = user_id and public.is_attempt_owner(attempt_id) and public.is_exam_owner(exam_id))
  with check ((select auth.uid()) = user_id and public.is_attempt_owner(attempt_id) and public.is_exam_owner(exam_id));

create policy "Users read own question results"
  on public.question_results for select
  to authenticated
  using (
    exists (
      select 1
      from public.exam_results r
      where r.id = exam_result_id
        and r.user_id = (select auth.uid())
    )
  );

create policy "Users create own question results"
  on public.question_results for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.exam_results r
      where r.id = exam_result_id
        and r.user_id = (select auth.uid())
    )
  );

create policy "Users update own question results"
  on public.question_results for update
  to authenticated
  using (
    exists (
      select 1
      from public.exam_results r
      where r.id = exam_result_id
        and r.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.exam_results r
      where r.id = exam_result_id
        and r.user_id = (select auth.uid())
    )
  );

create policy "Users delete own question results"
  on public.question_results for delete
  to authenticated
  using (
    exists (
      select 1
      from public.exam_results r
      where r.id = exam_result_id
        and r.user_id = (select auth.uid())
    )
  );

create policy "Users manage own processing jobs"
  on public.processing_jobs for all
  to authenticated
  using ((select auth.uid()) = user_id and public.is_exam_owner(exam_id))
  with check ((select auth.uid()) = user_id and public.is_exam_owner(exam_id));

create policy "Users manage own classification runs"
  on public.classification_runs for all
  to authenticated
  using (public.is_exam_owner(exam_id))
  with check (public.is_exam_owner(exam_id));

create policy "Users manage own question classifications"
  on public.question_classifications for all
  to authenticated
  using (
    exists (
      select 1
      from public.exam_questions q
      where q.id = question_id
        and public.is_exam_owner(q.exam_id)
    )
  )
  with check (
    exists (
      select 1
      from public.exam_questions q
      where q.id = question_id
        and public.is_exam_owner(q.exam_id)
    )
  );

grant usage on schema public to anon, authenticated;
grant select on public.exam_boards, public.disciplines, public.topics, public.subtopics to anon, authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.exams,
  public.exam_files,
  public.exam_versions,
  public.answer_keys,
  public.answer_key_items,
  public.exam_questions,
  public.question_alternatives,
  public.exam_attempts,
  public.user_answers,
  public.annotations,
  public.exam_results,
  public.question_results,
  public.processing_jobs,
  public.classification_runs,
  public.question_classifications
to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('exam-files', 'exam-files', false, 52428800, array['application/pdf']),
  ('generated-files', 'generated-files', false, 52428800, array['application/pdf', 'image/png', 'text/csv', 'application/json']),
  ('avatars', 'avatars', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can read own ProvaLab objects" on storage.objects;
drop policy if exists "Users can upload own ProvaLab objects" on storage.objects;
drop policy if exists "Users can update own ProvaLab objects" on storage.objects;
drop policy if exists "Users can delete own ProvaLab objects" on storage.objects;

create policy "Users can read own ProvaLab objects"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('exam-files', 'generated-files', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can upload own ProvaLab objects"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('exam-files', 'generated-files', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can update own ProvaLab objects"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('exam-files', 'generated-files', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('exam-files', 'generated-files', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete own ProvaLab objects"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('exam-files', 'generated-files', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
