"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BarChart3, FileText, TriangleAlert } from "lucide-react";
import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { StartExamButton } from "@/features/exams/components/StartExamButton";
import { ExamPdfDownloads } from "@/features/exams/components/ExamPdfDownloads";
import { loadLocalExamSummaries, type ExamSummary } from "@/features/offline/local-db";
import { synchronizeCloudState } from "@/features/offline/sync-queue";
import type { ExamStatus } from "@/types/domain";

const EXAM_STATUS_LABELS: Record<ExamStatus, string> = {
  uploading: "Enviando",
  processing: "Processando",
  needs_review: "Revisar",
  ready: "Pronta",
  in_progress: "Em andamento",
  paused: "Pausada",
  completed: "Finalizada",
  corrected: "Corrigida",
  archived: "Arquivada",
  error: "Erro"
};

export function ExamDetailView({ examId }: { examId: string }) {
  const [summaries, setSummaries] = useState<ExamSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    synchronizeCloudState()
      .catch(() => undefined)
      .then(() => loadLocalExamSummaries())
      .then(setSummaries)
      .catch(() => setSummaries([]))
      .finally(() => setLoading(false));
  }, []);

  const summary = useMemo(() => summaries.find((item) => item.exam.id === examId) ?? null, [examId, summaries]);

  if (loading) {
    return (
      <Card className="mx-auto max-w-3xl p-8 text-center">
        <div className="mx-auto mb-4 size-10 animate-spin rounded-full border-4 border-primary-100 border-t-primary" />
        <p className="font-semibold text-slate-700">Carregando prova...</p>
      </Card>
    );
  }

  if (!summary) {
    return (
      <Card className="mx-auto max-w-3xl p-8">
        <FileText className="text-primary" size={42} />
        <h1 className="mt-5 text-3xl font-bold">Prova não encontrada neste dispositivo</h1>
        <p className="mt-2 text-slate-600">Sincronize sua conta ou importe o PDF novamente para abrir esta prova offline.</p>
        <ButtonLink className="mt-6" href="/exams" variant="secondary">Voltar para minhas provas</ButtonLink>
      </Card>
    );
  }

  const progress = summary.attempt ? (summary.answeredCount / summary.exam.questionCount) * 100 : 0;

  return (
    <div className="mx-auto max-w-[1120px] space-y-6">
      <Card className="p-6 md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex min-h-9 items-center rounded-full bg-primary-50 px-4 text-sm font-bold text-primary">
              {EXAM_STATUS_LABELS[summary.exam.status]}
            </span>
            <h1 className="mt-5 text-4xl font-bold">{summary.exam.title}</h1>
            <p className="mt-2 text-slate-600">
              {[summary.exam.organization, summary.exam.contestName, summary.exam.positionName, summary.exam.year, `${summary.exam.questionCount} objetivas`, (summary.exam.discursiveQuestionCount ?? 0) > 0 ? `${summary.exam.discursiveQuestionCount} discursiva` : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {(summary.exam.discursiveQuestionCount ?? 0) > 0 ? (
              <div className="mt-4 flex max-w-2xl items-start gap-2 rounded-md border border-orange-200 bg-orange-50 p-3 text-sm font-semibold text-orange-900">
                <TriangleAlert className="mt-0.5 shrink-0" size={18} />
                A parte discursiva deve ser respondida diretamente nas páginas do PDF e não aparece no cartão-resposta.
              </div>
            ) : null}
          </div>

          <div className="flex flex-col items-stretch gap-2 sm:items-end">
            <ExamPdfDownloads examId={summary.exam.id} />
            {summary.result ? (
              <ButtonLink href={`/exams/${summary.exam.id}/result`} icon={<BarChart3 size={18} />}>Abrir relatório</ButtonLink>
            ) : summary.attempt ? (
              <ButtonLink href={`/exams/${summary.exam.id}/attempt/${summary.attempt.id}`} icon={<ArrowRight size={18} />}>Continuar resolução</ButtonLink>
            ) : (
              <StartExamButton
                examId={summary.exam.id}
                label="Iniciar resolução"
                discursiveQuestionCount={summary.exam.discursiveQuestionCount ?? 0}
              />
            )}
          </div>
        </div>
      </Card>

      <section className={`grid gap-6 ${(summary.exam.discursiveQuestionCount ?? 0) > 0 ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
        <MetricCard label="Objetivas" value={String(summary.exam.questionCount)} />
        {(summary.exam.discursiveQuestionCount ?? 0) > 0 ? (
          <MetricCard label="Discursivas" value={String(summary.exam.discursiveQuestionCount)} />
        ) : null}
        <MetricCard label="Respondidas" value={String(summary.answeredCount)} />
        <MetricCard label="Resultado" value={summary.result ? `${Math.round(summary.result.scorePercentage)}%` : "Em aberto"} />
      </section>

      {!summary.result && summary.attempt && (
        <Card className="p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-xl font-bold">Progresso da resolução</h2>
            <span className="font-semibold text-slate-600">
              {summary.answeredCount}/{summary.exam.questionCount}
            </span>
          </div>
          <div className="mt-5">
            <ProgressBar value={progress} />
          </div>
        </Card>
      )}
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm font-semibold uppercase text-slate-500">{label}</p>
      <p className="mt-3 text-3xl font-bold">{value}</p>
    </Card>
  );
}
