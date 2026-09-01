"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, CheckCircle2, Circle, RotateCcw, TriangleAlert, XCircle } from "lucide-react";
import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { loadLatestResultBundle, type LatestResultBundle } from "@/features/offline/local-db";
import { synchronizeCloudState } from "@/features/offline/sync-queue";

export function ExamResultView({ examId }: { examId: string }) {
  const [bundle, setBundle] = useState<LatestResultBundle | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    synchronizeCloudState()
      .catch(() => undefined)
      .then(() => loadLatestResultBundle(examId))
      .then(setBundle)
      .catch(() => setBundle(null))
      .finally(() => setLoading(false));
  }, [examId]);

  const grouped = useMemo(() => {
    return {
      correct: bundle?.questionResults.filter((item) => item.result === "correct") ?? [],
      incorrect: bundle?.questionResults.filter((item) => item.result === "incorrect") ?? [],
      blank: bundle?.questionResults.filter((item) => item.result === "blank") ?? [],
      cancelled: bundle?.questionResults.filter((item) => item.result === "cancelled") ?? []
    };
  }, [bundle]);

  const disciplineRows = useMemo(() => {
    if (!bundle) return [];

    const analysesByQuestion = new Map(bundle.questionAnalyses.map((item) => [item.questionNumber, item]));
    const groups = new Map<string, { total: number; correct: number; topics: Set<string> }>();

    for (const result of bundle.questionResults) {
      const analysis = analysesByQuestion.get(result.questionNumber);
      const name = analysis?.discipline ?? "Sem classificação";
      const group = groups.get(name) ?? { total: 0, correct: 0, topics: new Set<string>() };
      group.total += 1;
      if (result.result === "correct") group.correct += 1;
      if (analysis?.topic) group.topics.add(analysis.topic);
      groups.set(name, group);
    }

    return [...groups.entries()]
      .map(([discipline, group]) => ({
        discipline,
        total: group.total,
        correct: group.correct,
        percentage: group.total ? (group.correct / group.total) * 100 : 0,
        topics: [...group.topics]
      }))
      .sort((a, b) => b.total - a.total || a.discipline.localeCompare(b.discipline));
  }, [bundle]);

  if (loading) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <div className="mx-auto mb-4 size-10 animate-spin rounded-full border-4 border-primary-100 border-t-primary" />
        <p className="font-semibold text-slate-700">Carregando resultado...</p>
      </Card>
    );
  }

  if (!bundle) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-3xl font-bold">Resultado não encontrado</h1>
        <p className="mt-2 text-slate-600">Finalize uma tentativa para gerar o relatório.</p>
        <ButtonLink href="/exams" className="mt-6" variant="secondary" icon={<ArrowLeft size={18} />}>Voltar para biblioteca</ButtonLink>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-[1320px] space-y-8">
      <header className="flex flex-col gap-5 border-b border-border pb-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-success">
            <CheckCircle2 size={18} /> Prova finalizada
          </p>
          <h1 className="mt-3 text-4xl font-bold text-primary-900 md:text-5xl">{bundle.exam.title}</h1>
          <p className="mt-3 text-lg text-slate-600">
            {bundle.attempt?.finishedAt ? new Date(bundle.attempt.finishedAt).toLocaleDateString("pt-BR") : "Resultado salvo"} · Duração {formatElapsed(bundle.attempt?.elapsedSeconds ?? 0)}
          </p>
        </div>
        <div className="flex gap-3">
          <ButtonLink href="/dashboard" variant="secondary">Voltar para início</ButtonLink>
          {bundle.attempt && (
            <ButtonLink href={`/exams/${bundle.exam.id}/review`} icon={<RotateCcw size={18} />}>Revisar no PDF</ButtonLink>
          )}
        </div>
      </header>

      <section className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Card className="grid place-items-center p-6">
          <div className="relative size-64">
            <svg className="size-full rotate-[-90deg]" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="48" fill="none" stroke="#e4e1ed" strokeWidth="12" />
              <circle
                cx="60"
                cy="60"
                r="48"
                fill="none"
                stroke="#16a34a"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${bundle.result.scorePercentage * 3.02} 302`}
              />
            </svg>
            <div className="absolute inset-0 grid place-items-center text-center">
              <div>
                <p className="text-5xl font-bold">{Math.round(bundle.result.scorePercentage)}%</p>
                <p className="mt-1 text-slate-600">Acerto</p>
              </div>
            </div>
          </div>
          <p className="mt-4 text-2xl font-bold">{bundle.result.correctCount}/{bundle.exam.questionCount} questões</p>
        </Card>

        <div className="grid gap-5 sm:grid-cols-2">
          <ResultMetric icon={<CheckCircle2 />} label="Acertos" value={bundle.result.correctCount} tone="success" />
          <ResultMetric icon={<XCircle />} label="Erros" value={bundle.result.incorrectCount} tone="danger" />
          <ResultMetric icon={<Circle />} label="Em branco" value={bundle.result.blankCount} />
          <ResultMetric icon={<TriangleAlert />} label="Anuladas" value={bundle.result.cancelledCount} tone="warning" />
        </div>
      </section>

      <Card className="p-6">
        <h2 className="text-2xl font-bold">Mapa de questões</h2>
        <div className="mt-6 grid grid-cols-5 gap-2 md:grid-cols-10 lg:grid-cols-[repeat(15,minmax(0,1fr))]">
          {bundle.questionResults.map((item) => (
            <span
              key={item.id}
              className={`flex min-h-11 items-center justify-center rounded-lg border text-sm font-bold ${
                item.result === "correct"
                  ? "border-green-200 bg-green-50 text-success"
                  : item.result === "incorrect"
                    ? "border-red-200 bg-red-50 text-danger"
                    : item.result === "cancelled"
                      ? "border-orange-200 bg-orange-50 text-warning"
                      : "border-border bg-slate-50 text-slate-500"
              }`}
              title={`Questão ${item.questionNumber}: ${item.result}`}
            >
              {item.questionNumber}
            </span>
          ))}
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-2xl font-bold">Desempenho por disciplina</h2>
        <div className="mt-6 space-y-5">
          {disciplineRows.map((row) => (
            <div key={row.discipline} className="grid gap-2 border-b border-border pb-5 last:border-0 last:pb-0 md:grid-cols-[minmax(180px,1fr)_120px_minmax(180px,1fr)_70px] md:items-center">
              <div>
                <p className="font-semibold">{row.discipline}</p>
                {row.topics.length > 0 && <p className="mt-1 text-sm text-slate-600">{row.topics.join(" · ")}</p>}
              </div>
              <span className="text-sm text-slate-600">{row.correct}/{row.total} questões</span>
              <ProgressBar value={row.percentage} />
              <span className="font-bold">{Math.round(row.percentage)}%</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function ResultMetric({ icon, label, value, tone }: { icon: ReactNode; label: string; value: number; tone?: "success" | "danger" | "warning" }) {
  const toneClass = tone === "success" ? "text-success" : tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-slate-700";

  return (
    <Card className="p-6">
      <p className={`flex items-center gap-3 text-lg font-bold ${toneClass}`}>{icon}{label}</p>
      <p className="mt-6 text-4xl font-bold">{value}</p>
    </Card>
  );
}

function formatElapsed(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return `${hours}h ${String(minutes).padStart(2, "0")}min`;
}
