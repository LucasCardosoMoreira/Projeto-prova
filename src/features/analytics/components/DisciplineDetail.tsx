"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  RefreshCcw,
  RotateCcw,
  Target,
  TriangleAlert,
  XCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import {
  loadPerformanceDataset,
  type PerformanceDataset
} from "@/features/offline/local-db";
import { synchronizeCloudState } from "@/features/offline/sync-queue";
import {
  buildPerformanceView,
  type PerformanceDiscipline,
  type PerformanceHistoryItem,
  type PerformanceQuestionItem
} from "@/features/analytics/performance-data";

export function DisciplineDetail({ slug }: { slug: string }) {
  const [dataset, setDataset] = useState<PerformanceDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(false);
    try {
      await synchronizeCloudState().catch(() => undefined);
      setDataset(await loadPerformanceDataset());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const view = useMemo(() => buildPerformanceView(dataset ?? emptyDataset), [dataset]);
  const discipline = view.disciplines.find((item) => item.id === slug);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1480px] space-y-6" aria-busy="true">
        <div className="h-28 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-96 animate-pulse rounded-lg bg-slate-200" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="mx-auto max-w-3xl p-8 text-center">
        <XCircle className="mx-auto text-danger" size={44} />
        <h1 className="mt-4 text-2xl font-bold">Não foi possível carregar esta disciplina</h1>
        <Button className="mt-6" icon={<RefreshCcw size={18} />} onClick={() => void loadData()}>Tentar novamente</Button>
      </Card>
    );
  }

  if (!discipline) {
    return (
      <Card className="mx-auto max-w-3xl p-8 text-center sm:p-12">
        <BookOpen className="mx-auto text-primary" size={46} />
        <h1 className="mt-4 text-2xl font-bold">Disciplina não encontrada</h1>
        <p className="mt-2 text-slate-600">Ela pode ter sido renomeada durante uma nova classificação das questões.</p>
        <ButtonLink href="/performance" className="mt-6" icon={<ArrowLeft size={18} />}>Voltar ao desempenho</ButtonLink>
      </Card>
    );
  }

  const weakestTopics = [...discipline.topics]
    .filter((topic) => topic.graded > 0)
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)
    .slice(0, 3);

  return (
    <div className="mx-auto max-w-[1480px] space-y-6 sm:space-y-8">
      <header className="border-b border-border pb-6 sm:pb-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <Link href="/performance" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-primary">
              <ArrowLeft size={18} /> Visão geral de desempenho
            </Link>
            <h1 className="mt-6 break-words text-3xl font-bold text-slate-950 sm:text-4xl">{discipline.label}</h1>
            <p className="mt-2 text-slate-600">Análise baseada em todas as questões corrigidas desta disciplina.</p>
          </div>
          <Button
            variant="secondary"
            icon={<RefreshCcw className={refreshing ? "animate-spin" : ""} size={18} />}
            onClick={() => void loadData(true)}
            disabled={refreshing}
          >
            Atualizar
          </Button>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumo da disciplina">
        <MiniStat icon={<FileText />} label="Questões corrigidas" value={String(discipline.total)} />
        <MiniStat icon={<CheckCircle2 />} label="Acertos" value={String(discipline.correct)} tone="success" />
        <MiniStat icon={<XCircle />} label="Erros" value={String(discipline.incorrect)} tone="danger" />
        <MiniStat icon={<Target />} label="Aproveitamento" value={`${discipline.accuracy}%`} />
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.6fr)]">
        <Card className="min-w-0 p-5 sm:p-6">
          <div>
            <h2 className="text-xl font-bold">Evolução nesta disciplina</h2>
            <p className="mt-1 text-sm text-slate-600">Aproveitamento da disciplina em cada prova.</p>
          </div>
          <DisciplineHistory history={discipline.history} />
        </Card>

        <aside className="space-y-6">
          <Card className="border-amber-200 bg-amber-50 p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                <TriangleAlert size={21} />
              </span>
              <h2 className="text-xl font-bold">Prioridades de estudo</h2>
            </div>
            <div className="mt-5 space-y-3">
              {weakestTopics.length ? weakestTopics.map((topic) => (
                <div key={topic.id} className="border-t border-amber-200 pt-3 first:border-0 first:pt-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{topic.label}</p>
                      <p className="mt-1 text-xs text-slate-600">{topic.total} questões · {topic.incorrect} erros</p>
                    </div>
                    <span className="font-bold text-danger">{topic.accuracy}%</span>
                  </div>
                </div>
              )) : <p className="text-sm text-slate-700">Ainda não há assuntos corrigidos suficientes para calcular prioridades.</p>}
            </div>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
            <ButtonLink href="#questoes-da-disciplina" icon={<FileText size={18} />}>Ver questões</ButtonLink>
            <ButtonLink href="/error-notebook" variant="secondary" icon={<RotateCcw size={18} />}>Revisar erros</ButtonLink>
          </div>
        </aside>
      </section>

      <Card className="overflow-hidden">
        <div className="border-b border-border p-5 sm:p-6">
          <h2 className="text-xl font-bold">Desempenho por assunto</h2>
          <p className="mt-1 text-sm text-slate-600">Veja onde a disciplina mais aparece e onde seu aproveitamento precisa melhorar.</p>
        </div>
        <div className="divide-y divide-border">
          {discipline.topics.map((topic) => (
            <div key={topic.id} className="grid gap-4 p-5 sm:p-6 lg:grid-cols-[minmax(180px,1fr)_120px_140px_minmax(180px,0.8fr)] lg:items-center">
              <div>
                <p className="font-bold text-slate-950">{topic.label}</p>
                <p className="mt-1 text-sm text-slate-500">{Math.round((topic.total / discipline.total) * 100)}% da disciplina</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Questões</p>
                <p className="mt-1 font-bold">{topic.total}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Resultado</p>
                <p className="mt-1 text-sm"><span className="text-success">{topic.correct} acertos</span> · <span className="text-danger">{topic.incorrect} erros</span></p>
              </div>
              <div>
                <div className="flex items-center justify-between text-sm font-semibold"><span>Aproveitamento</span><span>{topic.accuracy}%</span></div>
                <ProgressBar value={topic.accuracy} className="mt-2" />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card id="questoes-da-disciplina" className="scroll-mt-24 overflow-hidden">
        <div className="border-b border-border p-5 sm:p-6">
          <h2 className="text-xl font-bold">Questões desta disciplina</h2>
          <p className="mt-1 text-sm text-slate-600">Abra o relatório da prova para consultar enunciado, alternativas e gabarito.</p>
        </div>
        <div className="divide-y divide-border">
          {discipline.questions.slice(0, 30).map((question) => <QuestionRow key={question.id} question={question} />)}
        </div>
        {discipline.questions.length > 30 ? (
          <p className="border-t border-border p-4 text-center text-sm text-slate-600">Mostrando as 30 questões mais recentes de {discipline.questions.length}.</p>
        ) : null}
      </Card>
    </div>
  );
}

const emptyDataset: PerformanceDataset = { exams: [], results: [], questionResults: [], questionAnalyses: [] };

function MiniStat({ icon, label, value, tone }: { icon: ReactNode; label: string; value: string; tone?: "success" | "danger" }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-600">{label}</p>
          <p className={`mt-4 text-3xl font-bold ${tone === "success" ? "text-success" : tone === "danger" ? "text-danger" : "text-slate-950"}`}>{value}</p>
        </div>
        <span className="flex size-10 items-center justify-center rounded-lg bg-primary-50 text-primary">{icon}</span>
      </div>
    </Card>
  );
}

function DisciplineHistory({ history }: { history: PerformanceHistoryItem[] }) {
  if (!history.length) return <p className="mt-6 rounded-lg border border-dashed border-border p-8 text-center text-slate-600">Nenhum resultado disponível.</p>;

  return (
    <div className="mt-6 space-y-4">
      {history.map((item) => (
        <Link key={item.resultId} href={`/exams/${item.examId}/result`} className="grid gap-3 rounded-lg border border-border p-4 transition hover:border-primary hover:bg-primary-50 sm:grid-cols-[minmax(0,1fr)_80px_minmax(120px,0.7fr)_20px] sm:items-center">
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-950">{item.examTitle}</p>
            <p className="mt-1 text-xs text-slate-500">{formatDate(item.date)} · {item.total} questões da disciplina</p>
          </div>
          <span className="text-2xl font-bold text-primary">{item.score}%</span>
          <ProgressBar value={item.score} />
          <ArrowRight className="hidden text-slate-400 sm:block" size={18} />
        </Link>
      ))}
    </div>
  );
}

function QuestionRow({ question }: { question: PerformanceQuestionItem }) {
  const status = question.result === "correct"
    ? { label: "Acertou", className: "bg-green-50 text-success", icon: <CheckCircle2 size={16} /> }
    : question.result === "incorrect"
      ? { label: "Errou", className: "bg-red-50 text-danger", icon: <XCircle size={16} /> }
      : question.result === "cancelled"
        ? { label: "Anulada", className: "bg-amber-50 text-amber-700", icon: <TriangleAlert size={16} /> }
        : { label: "Em branco", className: "bg-slate-100 text-slate-700", icon: <FileText size={16} /> };

  return (
    <Link href={`/exams/${question.examId}/result`} className="grid gap-3 p-5 transition hover:bg-slate-50 sm:p-6 lg:grid-cols-[70px_minmax(0,1fr)_minmax(160px,0.5fr)_120px_20px] lg:items-center">
      <span className="font-bold text-primary">Questão {question.questionNumber}</span>
      <div className="min-w-0">
        <p className="truncate font-semibold text-slate-950">{question.examTitle}</p>
        <p className="mt-1 text-xs text-slate-500">{formatDate(question.date)}</p>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase text-slate-500">Assunto</p>
        <p className="mt-1 truncate text-sm font-medium">{question.topicLabel}</p>
      </div>
      <span className={`inline-flex w-fit items-center gap-1 rounded-md px-2 py-1 text-sm font-semibold ${status.className}`}>{status.icon}{status.label}</span>
      <ArrowRight className="hidden text-slate-400 lg:block" size={18} />
    </Link>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}
