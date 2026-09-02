"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BarChart3, BookOpen, CircleAlert, Play, UploadCloud } from "lucide-react";
import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { DeleteExamButton } from "@/features/exams/components/DeleteExamButton";
import { loadLocalExamSummaries, type ExamSummary } from "@/features/offline/local-db";
import { synchronizeCloudState } from "@/features/offline/sync-queue";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export function DashboardHome() {
  const [summaries, setSummaries] = useState<ExamSummary[]>([]);
  const [displayName, setDisplayName] = useState("estudante");

  useEffect(() => {
    synchronizeCloudState()
      .catch(() => undefined)
      .finally(() => loadLocalExamSummaries().then(setSummaries).catch(() => setSummaries([])));

    const supabase = createSupabaseBrowserClient();
    supabase?.auth.getUser().then(({ data }) => {
      const name =
        data.user?.user_metadata?.display_name ??
        data.user?.user_metadata?.name ??
        data.user?.email?.split("@")[0];

      if (name) setDisplayName(name);
    });
  }, []);

  const active = summaries.find((summary) => summary.attempt && !summary.result);
  const corrected = summaries.filter((summary) => summary.result);
  const average = corrected.length
    ? Math.round(corrected.reduce((total, summary) => total + (summary.result?.scorePercentage ?? 0), 0) / corrected.length)
    : 0;

  const attention = useMemo(
    () => [
      { label: "Gabaritos a revisar", value: summaries.filter((summary) => summary.exam.status === "needs_review").length },
      { label: "Provas em andamento", value: summaries.filter((summary) => summary.attempt?.status === "in_progress").length },
      { label: "Pendentes de sincronização", value: summaries.filter((summary) => summary.exam.syncStatus !== "synced").length }
    ],
    [summaries]
  );

  const removeSummary = (examId: string) => {
    setSummaries((current) => current.filter((summary) => summary.exam.id !== examId));
  };

  return (
    <div className="mx-auto min-w-0 max-w-[1480px] space-y-8">
      <div className="flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-primary">Resolva. Corrija. Evolua.</p>
          <h1 className="mt-2 break-words text-3xl font-bold text-slate-950 sm:text-4xl md:text-5xl">Bom dia, {displayName}</h1>
          <p className="mt-3 text-lg text-slate-600">Pronto para continuar seus estudos hoje?</p>
        </div>
        <ButtonLink href="/exams/new" className="w-full sm:w-auto" icon={<UploadCloud size={19} />}>Nova prova</ButtonLink>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,0.75fr)]">
        <section className="space-y-6">
          <Card className="p-6 md:p-8">
            {active ? (
              <>
                <div className="mb-6 flex min-w-0 flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <span className="rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-white">Prioridade</span>
                    <h2 className="mt-5 text-2xl font-bold">Continuar prova</h2>
                    <p className="mt-2 break-words text-xl font-semibold text-primary sm:text-2xl">{active.exam.title}</p>
                  </div>
                  <Link
                    href={`/exams/${active.exam.id}/attempt/${active.attempt!.id}`}
                    className="flex size-14 shrink-0 items-center justify-center self-start rounded-lg bg-primary-50 text-primary transition hover:bg-primary-100 sm:size-16"
                    aria-label="Retomar resolução"
                  >
                      <Play size={26} fill="currentColor" />
                  </Link>
                </div>
                <div className="grid gap-4 md:grid-cols-4">
                  <MiniMetric label="Respondidas" value={`${active.answeredCount}/${active.exam.questionCount}`} />
                  <MiniMetric label="Status" value={active.attempt?.status === "paused" ? "Pausada" : "Em prova"} />
                  <MiniMetric label="Página" value={String(active.attempt?.currentPage ?? 1)} />
                  <MiniMetric label="Sincronização" value={active.exam.syncStatus === "synced" ? "Nuvem" : "Offline"} />
                </div>
                <ButtonLink href={`/exams/${active.exam.id}/attempt/${active.attempt!.id}`} className="mt-6 w-full" icon={<ArrowRight size={19} />}>Retomar resolução</ButtonLink>
              </>
            ) : (
              <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
                <div>
                  <h2 className="text-2xl font-bold">Comece com seus PDFs reais</h2>
                  <p className="mt-2 max-w-2xl text-slate-600">
                    Importe a prova e o gabarito oficial. O arquivo original será preservado e aberto no workspace com escrita por cima do PDF.
                  </p>
                </div>
                <ButtonLink href="/exams/new" icon={<ArrowRight size={19} />}>Importar prova</ButtonLink>
              </div>
            )}
          </Card>

          <section>
            <h2 className="mb-4 text-xl font-bold">Em andamento</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {summaries
                .filter((summary) => summary.attempt && !summary.result)
                .slice(0, 4)
                .map((summary) => (
                  <Card key={summary.exam.id} className="p-5">
                    <div className="flex min-w-0 items-center gap-4">
                      <span className="flex size-14 items-center justify-center rounded-lg bg-primary-100 text-primary">
                        <BookOpen size={24} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{summary.exam.title}</p>
                        <ProgressBar value={(summary.answeredCount / summary.exam.questionCount) * 100} className="mt-3" />
                      </div>
                      <span className="text-sm font-semibold text-slate-600">{summary.answeredCount}/{summary.exam.questionCount}</span>
                      <DeleteExamButton examId={summary.exam.id} examTitle={summary.exam.title} onDeleted={removeSummary} />
                    </div>
                    <ButtonLink
                      href={`/exams/${summary.exam.id}/attempt/${summary.attempt!.id}`}
                      className="mt-4 w-full"
                      icon={<ArrowRight size={18} />}
                    >
                      Continuar prova
                    </ButtonLink>
                  </Card>
                ))}
              {!summaries.some((summary) => summary.attempt && !summary.result) && (
                <Card className="p-6 text-slate-600">
                  Nenhuma prova em andamento no momento.
                </Card>
              )}
            </div>
          </section>
        </section>

        <aside className="space-y-6">
          <Card className="p-6">
            <div className="flex items-center gap-3">
              <BarChart3 className="text-primary" />
              <h2 className="text-xl font-bold">Desempenho recente</h2>
            </div>
            <p className="mt-8 text-5xl font-bold">{average}%</p>
            <p className="mt-2 text-slate-600">Média geral nas provas corrigidas.</p>
          </Card>

          <Card className="border-orange-200 p-6">
            <div className="flex items-center gap-3 text-warning">
              <CircleAlert />
              <h2 className="text-xl font-bold text-slate-950">Pontos de atenção</h2>
            </div>
            <div className="mt-6 space-y-5">
              {attention.map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-4">
                  <span className="text-slate-700">{item.label}</span>
                  <span className="text-xl font-bold text-slate-950">{item.value}</span>
                </div>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-white px-4 py-3">
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </div>
  );
}
