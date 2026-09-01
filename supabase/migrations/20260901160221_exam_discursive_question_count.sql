alter table public.exams
  add column if not exists discursive_question_count integer not null default 0;

alter table public.exams
  drop constraint if exists exams_discursive_question_count_check;

alter table public.exams
  add constraint exams_discursive_question_count_check
  check (discursive_question_count between 0 and 20);

comment on column public.exams.discursive_question_count is
  'Quantidade de questoes discursivas ou redacoes, separada das questoes objetivas.';
