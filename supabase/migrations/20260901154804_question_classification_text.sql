alter table public.exam_questions
  add column if not exists classification_discipline text,
  add column if not exists classification_topic text,
  add column if not exists classification_subtopic text,
  add column if not exists classification_source text not null default 'local'
    check (classification_source in ('ai', 'local'));

comment on column public.exam_questions.classification_discipline is
  'Nome legivel da materia identificado durante a importacao.';
comment on column public.exam_questions.classification_topic is
  'Assunto principal identificado para exibicao e relatorios.';
comment on column public.exam_questions.classification_subtopic is
  'Subassunto detalhado identificado para exibicao e relatorios.';
