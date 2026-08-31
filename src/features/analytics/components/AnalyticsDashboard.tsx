"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, Download, FileText, Target, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { loadLocalExamSummaries, type ExamSummary } from "@/features/offline/local-db";

export function AnalyticsDashboard() {
  const [summaries, setSummaries] = useState<ExamSummary[]>([]);

  useEffect(() => {
    loadLocalExamSummaries().then(setSummaries).catch(() => setSummaries([]));
  }, []);

  const stats = useMemo(() => {
    const results = summaries.flatMap((summary) => (summary.result ? [summary.result] : []));
    const correct = results.reduce((total, result) => total + result.correctCount, 0);
    const incorrect = results.reduce((total, result) => total + result.incorrectCount, 0);
    const questions = correct + incorrect + results.reduce((total, result) => total + result.blankCount, 0);

    return {
      average: results.length ? Math.round(results.reduce((total, result) => total + result.scorePercentage, 0) / results.length) : 0,
      questions,
      correct,
      exams: results.length
    };
  }, [summaries]);

  const hasResults = stats.exams > 0;

  return (
    <div className="mx-auto max-w-[1480px] space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-4xl font-bold text-primary-900">Meu desempenho</h1>
          <p className="mt-2 text-lg text-slate-600">Análise geral da sua evolução nos estudos.</p>
        </div>
        <Button variant="secondary" icon={<Download size={19} />}>Relatório</Button>
      </div>

      <section className="grid gap-5 md:grid-cols-4">
        <Metric icon={<TrendingUp />} label="Aproveitamento" value={`${stats.average}%`} />
        <Metric icon={<FileText />} label="Questões" value={String(stats.questions)} />
        <Metric icon={<Target />} label="Acertos" value={String(stats.correct)} />
        <Metric icon={<FileText />} label="Provas" value={String(stats.exams)} />
      </section>

      <Card className="p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-2xl font-bold">Evolução do desempenho</h2>
          <button className="flex size-12 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100" aria-label="Ordenar desempenho">
            <ArrowDown size={22} />
          </button>
        </div>
        {hasResults ? (
          <div className="mt-8 h-64 rounded-lg border border-border bg-primary-50 p-6">
            <svg className="h-full w-full" viewBox="0 0 800 240" role="img" aria-label="Linha de evolução">
              <path d="M20 198 C 160 170, 180 170, 260 132 S 410 80, 520 86 S 650 118, 780 52" fill="none" stroke="#4f46e5" strokeWidth="8" strokeLinecap="round" />
              <path d="M20 198 C 160 170, 180 170, 260 132 S 410 80, 520 86 S 650 118, 780 52 L 780 220 L 20 220 Z" fill="#4f46e5" opacity="0.08" />
            </svg>
          </div>
        ) : (
          <div className="mt-8 rounded-lg border border-dashed border-border p-10 text-center text-slate-600">
            Finalize uma prova para gerar sua primeira curva de evolução.
          </div>
        )}
      </Card>

      <Card className="p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-2xl font-bold">Desempenho por disciplina</h2>
          <Link href="/performance/disciplines/linux" className="text-sm font-semibold text-primary">Ver detalhe</Link>
        </div>
        <div className="mt-6 space-y-5">
          {hasResults ? (
            [
              ["Sem classificação", stats.questions, stats.correct, stats.average]
            ].map(([label, questions, correct, performance]) => (
              <div key={String(label)} className="grid gap-3 md:grid-cols-[1fr_120px_120px_180px] md:items-center">
                <span className="font-semibold">{label}</span>
                <span>{questions} questões</span>
                <span className="text-success">{correct} acertos</span>
                <div className="flex items-center gap-3">
                  <ProgressBar value={Number(performance)} className="flex-1" />
                  <span className="font-bold">{performance}%</span>
                </div>
              </div>
            ))
          ) : (
            <p className="text-slate-600">As disciplinas aparecerão quando as questões forem classificadas.</p>
          )}
        </div>
      </Card>
    </div>
  );
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <Card className="overflow-hidden p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase text-slate-600">{label}</p>
          <p className="mt-8 text-4xl font-bold">{value}</p>
        </div>
        <span className="flex size-16 items-center justify-center rounded-full bg-primary-100 text-primary">{icon}</span>
      </div>
    </Card>
  );
}
