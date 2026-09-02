"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, FileText, Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { LibraryLoadingState } from "@/components/ui/library-loading-state";
import { DeleteExamButton } from "@/features/exams/components/DeleteExamButton";
import { StartExamButton } from "@/features/exams/components/StartExamButton";
import { loadLocalExamSummaries, type ExamSummary } from "@/features/offline/local-db";
import { synchronizeCloudState } from "@/features/offline/sync-queue";

export function ExamLibrary() {
  const [summaries, setSummaries] = useState<ExamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    const syncPromise = synchronizeCloudState().catch(() => undefined);

    async function load() {
      const local = await loadLocalExamSummaries().catch(() => [] as ExamSummary[]);
      if (!active) return;
      setSummaries(local);
      if (local.length > 0) setLoading(false);

      await syncPromise;
      const synchronized = await loadLocalExamSummaries().catch(() => local);
      if (!active) return;
      setSummaries(synchronized);
      setLoading(false);
    }

    load().catch(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return summaries;

    return summaries.filter((summary) =>
      [summary.exam.title, summary.exam.organization, summary.exam.contestName, summary.exam.year?.toString()]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalized)
    );
  }, [query, summaries]);

  const removeSummary = (examId: string) => {
    setSummaries((current) => current.filter((summary) => summary.exam.id !== examId));
  };

  if (loading) return <LibraryLoadingState label="Carregando suas provas..." />;

  return (
    <div className="mx-auto max-w-[1480px] space-y-8">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="text-4xl font-bold">Minhas provas</h1>
          <p className="mt-2 text-lg text-slate-600">Gerencie seu histórico de resoluções e simulações.</p>
        </div>
        <div className="flex flex-col gap-3 md:flex-row">
          <label className="relative block w-full md:min-w-[320px]">
            <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={22} />
            <input
              className="min-h-14 w-full rounded-lg border border-border bg-white pl-12 pr-4 text-lg outline-none ring-primary/20 transition focus:ring-4"
              placeholder="Buscar por prova, banca ou ano..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <Button variant="secondary" icon={<SlidersHorizontal size={19} />}>Filtros</Button>
        </div>
      </div>

      <div className="flex gap-8 overflow-x-auto border-b border-border pb-px text-lg font-semibold whitespace-nowrap">
        <span className="border-b-2 border-primary pb-4 text-primary">Todas {summaries.length}</span>
        <span className="pb-4 text-slate-600">Em andamento {summaries.filter((summary) => summary.attempt?.status === "in_progress").length}</span>
        <span className="pb-4 text-slate-600">Finalizadas {summaries.filter((summary) => summary.result).length}</span>
      </div>

      <section className="space-y-4">
        {filtered.map((summary) => (
          <Card key={summary.exam.id} className="p-5">
            <div className="grid gap-5 md:grid-cols-[auto_1fr_auto] md:items-center">
              <span className="flex size-14 items-center justify-center rounded-lg bg-primary-100 text-primary">
                <FileText size={25} />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-xl font-bold">{summary.exam.title}</h2>
                <p className="mt-1 text-slate-600">
                  {[summary.exam.organization, summary.exam.year, `${summary.exam.questionCount} questões`].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                {summary.result ? (
                  <ButtonLink href={`/exams/${summary.exam.id}/result`} variant="secondary">Relatório {Math.round(summary.result.scorePercentage)}%</ButtonLink>
                ) : summary.attempt ? (
                  <>
                    <div className="w-36">
                      <ProgressBar value={(summary.answeredCount / summary.exam.questionCount) * 100} />
                      <p className="mt-2 text-center text-sm font-semibold text-slate-600">
                        {summary.answeredCount}/{summary.exam.questionCount}
                      </p>
                    </div>
                    <ButtonLink href={`/exams/${summary.exam.id}/attempt/${summary.attempt.id}`} icon={<ArrowRight size={19} />}>Continuar</ButtonLink>
                  </>
                ) : (
                  <StartExamButton examId={summary.exam.id} />
                )}
                <DeleteExamButton examId={summary.exam.id} examTitle={summary.exam.title} onDeleted={removeSummary} />
              </div>
            </div>
          </Card>
        ))}

        {filtered.length === 0 && (
          <Card className="p-8 text-center">
            <h2 className="text-2xl font-bold">Nenhuma prova encontrada</h2>
            <p className="mt-2 text-slate-600">Importe um PDF de prova e um PDF de gabarito para começar.</p>
            <ButtonLink href="/exams/new" className="mt-6">Nova prova</ButtonLink>
          </Card>
        )}
      </section>
    </div>
  );
}
