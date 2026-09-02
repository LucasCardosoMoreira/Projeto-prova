alter type public.exam_file_type add value if not exists 'notice_pdf';

alter table public.exams
  add column if not exists notice_context jsonb not null default '{}'::jsonb;

alter table public.exam_results
  add column if not exists score_value numeric,
  add column if not exists score_maximum numeric,
  add column if not exists minimum_score numeric,
  add column if not exists approval_status text check (
    approval_status is null or approval_status in ('approved', 'below_cutoff', 'not_applicable')
  );

comment on column public.exams.notice_context is 'Regras e evidências extraídas do edital para contexto de classificação e cálculo da nota.';
comment on column public.exam_results.score_value is 'Nota calculada conforme a regra de pontuação do edital.';
comment on column public.exam_results.score_maximum is 'Nota máxima aplicável à tentativa.';
comment on column public.exam_results.minimum_score is 'Nota mínima aplicada à tentativa quando informada pelo edital.';
