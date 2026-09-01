do $$
begin
  create type public.error_notebook_status as enum (
    'pending_review',
    'reviewed',
    'mastered'
  );
exception
  when duplicate_object then null;
end $$;

create table if not exists public.error_notebook_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  question_id uuid references public.exam_questions(id) on delete set null,
  question_number integer not null check (question_number > 0),
  user_answer text,
  correct_answer text,
  status public.error_notebook_status not null default 'pending_review',
  notes text,
  discipline_id uuid references public.disciplines(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  subtopic_id uuid references public.subtopics(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (attempt_id, question_number)
);

drop trigger if exists error_notebook_items_touch_updated_at on public.error_notebook_items;

create trigger error_notebook_items_touch_updated_at
  before update on public.error_notebook_items
  for each row execute function public.touch_updated_at();

create index if not exists error_notebook_items_user_status_idx on public.error_notebook_items(user_id, status, created_at desc);
create index if not exists error_notebook_items_exam_idx on public.error_notebook_items(exam_id);
create index if not exists error_notebook_items_attempt_idx on public.error_notebook_items(attempt_id);
create index if not exists error_notebook_items_discipline_idx on public.error_notebook_items(discipline_id);

alter table public.error_notebook_items enable row level security;

drop policy if exists "Users read own error notebook items" on public.error_notebook_items;
drop policy if exists "Users insert own error notebook items" on public.error_notebook_items;
drop policy if exists "Users update own error notebook items" on public.error_notebook_items;
drop policy if exists "Users delete own error notebook items" on public.error_notebook_items;

create policy "Users read own error notebook items"
  on public.error_notebook_items for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users insert own error notebook items"
  on public.error_notebook_items for insert
  to authenticated
  with check ((select auth.uid()) = user_id and public.is_exam_owner(exam_id) and public.is_attempt_owner(attempt_id));

create policy "Users update own error notebook items"
  on public.error_notebook_items for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.is_exam_owner(exam_id) and public.is_attempt_owner(attempt_id));

create policy "Users delete own error notebook items"
  on public.error_notebook_items for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.error_notebook_items to authenticated;
