"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  RefreshCcw,
  Target,
  TrendingUp,
  XCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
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
  type PerformanceRange,
  type PerformanceViewModel
} from "@/features/analytics/performance-data";

type DisciplineSort = "questions" | "weakest" | "best" | "name";

export function AnalyticsDashboard() {
  const [dataset, setDataset] = useState<PerformanceDataset | null>(null);
  const [range, setRange] = useState<PerformanceRange>("all");
  const [sort, setSort] = useState<DisciplineSort>("questions");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    setSyncWarning(false);

    try {
      await synchronizeCloudState().catch(() => setSyncWarning(true));
      setDataset(await loadPerformanceDataset());
    } catch {
      setError("Não foi possível carregar seus resultados neste momento.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const view = useMemo(
    () => buildPerformanceView(dataset ?? emptyDataset, range),
    [dataset, range]
  );
  const sortedDisciplines = useMemo(
    () => sortDisciplines(view.disciplines, sort),
    [view.disciplines, sort]
  );

  if (loading) return <PerformanceLoading />;

  if (error && !dataset) {
    return (
      <div className="mx-auto max-w-[1480px]">
        <Card className="p-8 text-center sm:p-12">
          <XCircle className="mx-auto text-danger" size={44} />
          <h1 className="mt-4 text-2xl font-bold">Não conseguimos abrir seu desempenho</h1>
          <p className="mt-2 text-slate-600">{error}</p>
          <Button className="mt-6" icon={<RefreshCcw size={18} />} onClick={() => void loadData()}>
            Tentar novamente
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1480px] space-y-6 sm:space-y-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl">Meu desempenho</h1>
          <p className="mt-2 text-base text-slate-600 sm:text-lg">
            Resultados reais das suas provas, organizados por disciplina e assunto.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="secondary"
            icon={<RefreshCcw className={refreshing ? "animate-spin" : ""} size={18} />}
            onClick={() => void loadData(true)}
            disabled={refreshing}
          >
            Atualizar
          </Button>
          <Button
            variant="secondary"
            icon={<Download size={18} />}
            onClick={() => exportPerformanceCsv(view)}
            disabled={!view.exams}
          >
            Exportar CSV
          </Button>
        </div>
      </header>

      {syncWarning ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Exibindo os dados salvos neste dispositivo. A atualização da conta será tentada novamente depois.
        </div>
      ) : null}

      <div className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex w-full rounded-lg border border-border bg-white p-1 sm:w-auto" aria-label="Período analisado">
          {([
            ["30d", "30 dias"],
            ["90d", "90 dias"],
            ["all", "Todo período"]
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setRange(value)}
              className={`min-h-10 flex-1 rounded-md px-3 text-sm font-semibold transition sm:flex-none ${
                range === value ? "bg-primary text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
              aria-pressed={range === value}
            >
              {label}
            </button>
          ))}
        </div>
        {view.total > 0 ? (
          <p className="text-sm text-slate-600">
            {view.classificationCoverage}% das questões possuem disciplina identificada
          </p>
        ) : null}
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumo do desempenho">
        <Metric
          icon={<TrendingUp />}
          label="Aproveitamento"
          value={`${view.accuracy}%`}
          detail={formatTrend(view.trend)}
          tone={view.trend !== null && view.trend < 0 ? "danger" : "success"}
        />
        <Metric icon={<FileText />} label="Questões corrigidas" value={String(view.total)} detail={`${view.blank} em branco`} />
        <Metric icon={<Target />} label="Acertos" value={String(view.correct)} detail={`${view.incorrect} erros`} tone="success" />
        <Metric icon={<BookOpen />} label="Provas concluídas" value={String(view.exams)} detail={rangeLabel(range)} />
      </section>

      {!view.exams ? (
        <EmptyPerformance hasOtherPeriods={Boolean(dataset?.results.length)} onShowAll={() => setRange("all")} />
      ) : (
        <>
          <section className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,0.7fr)]">
            <Card className="min-w-0 p-5 sm:p-6">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-xl font-bold">Evolução do desempenho</h2>
                  <p className="mt-1 text-sm text-slate-600">Nota obtida em cada prova concluída.</p>
                </div>
                <span className="text-sm font-semibold text-slate-600">{view.history.length} resultados</span>
              </div>
              <PerformanceChart history={view.history} />
            </Card>

            <Card className="p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                  <Target size={21} />
                </span>
                <div>
                  <h2 className="text-xl font-bold">Prioridades de estudo</h2>
                  <p className="text-sm text-slate-600">Assuntos com menor aproveitamento.</p>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                {view.priorities.length ? view.priorities.slice(0, 4).map((topic) => (
                  <Link
                    key={`${topic.disciplineId}:${topic.id}`}
                    href={`/performance/disciplines/${topic.disciplineId}`}
                    className="block rounded-lg border border-border p-3 transition hover:border-primary hover:bg-primary-50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{topic.label}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">{topic.disciplineLabel} · {topic.total} questões</p>
                      </div>
                      <span className="font-bold text-danger">{topic.accuracy}%</span>
                    </div>
                  </Link>
                )) : (
                  <p className="rounded-lg border border-dashed border-border p-5 text-sm text-slate-600">
                    As prioridades aparecerão quando houver questões classificadas.
                  </p>
                )}
              </div>
            </Card>
          </section>

          <Card className="overflow-hidden">
            <div className="flex flex-col gap-4 border-b border-border p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div>
                <h2 className="text-xl font-bold">Desempenho por disciplina</h2>
                <p className="mt-1 text-sm text-slate-600">Participação e aproveitamento calculados questão por questão.</p>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                Ordenar por
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as DisciplineSort)}
                  className="h-11 rounded-lg border border-border bg-white px-3 font-medium outline-none ring-primary/20 focus:ring-4"
                >
                  <option value="questions">Mais questões</option>
                  <option value="weakest">Menor aproveitamento</option>
                  <option value="best">Maior aproveitamento</option>
                  <option value="name">Nome</option>
                </select>
              </label>
            </div>
            <div className="divide-y divide-border">
              {sortedDisciplines.map((discipline) => (
                <DisciplineRow key={discipline.id} discipline={discipline} />
              ))}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b border-border p-5 sm:p-6">
              <h2 className="text-xl font-bold">Histórico de provas</h2>
              <p className="mt-1 text-sm text-slate-600">Resultados mais recentes dentro do período selecionado.</p>
            </div>
            <div className="divide-y divide-border">
              {[...view.history].reverse().slice(0, 8).map((item) => (
                <HistoryRow key={item.resultId} item={item} />
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

const emptyDataset: PerformanceDataset = {
  exams: [],
  results: [],
  questionResults: [],
  questionAnalyses: []
};

function PerformanceLoading() {
  return (
    <div className="mx-auto max-w-[1480px] space-y-6" aria-busy="true" aria-label="Carregando desempenho">
      <div className="h-20 animate-pulse rounded-lg bg-slate-200" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => <div key={item} className="h-36 animate-pulse rounded-lg bg-slate-200" />)}
      </div>
      <div className="h-80 animate-pulse rounded-lg bg-slate-200" />
    </div>
  );
}

function EmptyPerformance({ hasOtherPeriods, onShowAll }: { hasOtherPeriods: boolean; onShowAll: () => void }) {
  return (
    <Card className="p-8 text-center sm:p-12">
      <TrendingUp className="mx-auto text-primary" size={48} />
      <h2 className="mt-4 text-2xl font-bold">{hasOtherPeriods ? "Nenhuma prova neste período" : "Seu painel começa na primeira prova concluída"}</h2>
      <p className="mx-auto mt-2 max-w-xl text-slate-600">
        {hasOtherPeriods
          ? "Amplie o período para consultar seus resultados anteriores."
          : "Finalize uma prova com gabarito para gerar evolução, disciplinas, assuntos e prioridades de estudo."}
      </p>
      {hasOtherPeriods ? (
        <Button className="mt-6" variant="secondary" onClick={onShowAll}>Ver todo o período</Button>
      ) : (
        <Link href="/exams" className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">
          Ir para minhas provas <ArrowRight size={18} />
        </Link>
      )}
    </Card>
  );
}

function Metric({
  icon,
  label,
  value,
  detail,
  tone
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  tone?: "success" | "danger";
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-600">{label}</p>
          <p className="mt-4 text-3xl font-bold text-slate-950">{value}</p>
          <p className={`mt-1 text-sm ${tone === "success" ? "text-success" : tone === "danger" ? "text-danger" : "text-slate-500"}`}>{detail}</p>
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">{icon}</span>
      </div>
    </Card>
  );
}

function PerformanceChart({ history }: { history: PerformanceHistoryItem[] }) {
  const width = 900;
  const height = 270;
  const left = 48;
  const right = 20;
  const top = 20;
  const bottom = 42;
  const usableWidth = width - left - right;
  const usableHeight = height - top - bottom;
  const points = history.map((item, index) => ({
    ...item,
    x: history.length === 1 ? left + usableWidth / 2 : left + (index / (history.length - 1)) * usableWidth,
    y: top + ((100 - item.score) / 100) * usableHeight
  }));
  const path = points.map((point) => `${point.x},${point.y}`).join(" ");

  return (
    <div className="mt-6 overflow-x-auto pb-2">
      <svg className="h-[270px] min-w-[620px] w-full" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Evolução das notas por prova">
        {[0, 25, 50, 75, 100].map((value) => {
          const y = top + ((100 - value) / 100) * usableHeight;
          return (
            <g key={value}>
              <line x1={left} x2={width - right} y1={y} y2={y} stroke="#e2e8f0" />
              <text x={left - 10} y={y + 4} textAnchor="end" fontSize="12" fill="#64748b">{value}%</text>
            </g>
          );
        })}
        {points.length > 1 ? <polyline points={path} fill="none" stroke="#4f46e5" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" /> : null}
        {points.map((point, index) => (
          <g key={point.resultId}>
            <circle cx={point.x} cy={point.y} r="6" fill="#4f46e5" stroke="white" strokeWidth="3">
              <title>{point.examTitle}: {point.score}%</title>
            </circle>
            <text x={point.x} y={point.y - 13} textAnchor="middle" fontSize="12" fontWeight="700" fill="#312e81">{point.score}%</text>
            {(history.length <= 6 || index === 0 || index === history.length - 1) ? (
              <text x={point.x} y={height - 14} textAnchor="middle" fontSize="11" fill="#64748b">
                {formatShortDate(point.date)}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
    </div>
  );
}

function DisciplineRow({ discipline }: { discipline: PerformanceDiscipline }) {
  return (
    <Link
      href={`/performance/disciplines/${discipline.id}`}
      className="grid gap-4 p-5 transition hover:bg-slate-50 sm:p-6 lg:grid-cols-[minmax(180px,1fr)_110px_130px_minmax(180px,0.8fr)_24px] lg:items-center"
    >
      <div className="min-w-0">
        <p className="truncate font-bold text-slate-950">{discipline.label}</p>
        <p className="mt-1 text-sm text-slate-500">{discipline.participation}% de participação na prova</p>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase text-slate-500">Questões</p>
        <p className="mt-1 font-bold">{discipline.total}</p>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase text-slate-500">Resultado</p>
        <p className="mt-1 text-sm"><span className="font-bold text-success">{discipline.correct}</span> acertos · <span className="font-bold text-danger">{discipline.incorrect}</span> erros</p>
      </div>
      <div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="font-semibold text-slate-600">Aproveitamento</span>
          <span className="font-bold">{discipline.accuracy}%</span>
        </div>
        <ProgressBar value={discipline.accuracy} className="mt-2" />
      </div>
      <ArrowRight className="hidden text-slate-400 lg:block" size={20} />
    </Link>
  );
}

function HistoryRow({ item }: { item: PerformanceHistoryItem }) {
  return (
    <Link
      href={`/exams/${item.examId}/result`}
      className="grid gap-3 p-5 transition hover:bg-slate-50 sm:grid-cols-[minmax(0,1fr)_120px_150px_24px] sm:items-center sm:p-6"
    >
      <div className="min-w-0">
        <p className="truncate font-bold text-slate-950">{item.examTitle}</p>
        <p className="mt-1 text-sm text-slate-500">{formatLongDate(item.date)} · {item.total} questões</p>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase text-slate-500">Nota</p>
        <p className="mt-1 text-2xl font-bold text-primary">{item.score}%</p>
      </div>
      <div className="flex gap-4 text-sm sm:block">
        <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 size={16} /> {item.correct} acertos</span>
        <span className="inline-flex items-center gap-1 text-danger sm:mt-1"><XCircle size={16} /> {item.incorrect} erros</span>
      </div>
      <ArrowRight className="hidden text-slate-400 sm:block" size={20} />
    </Link>
  );
}

function sortDisciplines(disciplines: PerformanceDiscipline[], sort: DisciplineSort) {
  const list = [...disciplines];
  if (sort === "weakest") return list.sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
  if (sort === "best") return list.sort((a, b) => b.accuracy - a.accuracy || b.total - a.total);
  if (sort === "name") return list.sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  return list.sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "pt-BR"));
}

function formatTrend(trend: number | null) {
  if (trend === null) return "Aguardando comparação";
  if (trend === 0) return "Estável em relação à anterior";
  return `${trend > 0 ? "+" : ""}${trend} pontos vs. prova anterior`;
}

function rangeLabel(range: PerformanceRange) {
  if (range === "30d") return "Nos últimos 30 dias";
  if (range === "90d") return "Nos últimos 90 dias";
  return "Em todo o histórico";
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" }).format(new Date(value));
}

function formatLongDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

function exportPerformanceCsv(view: PerformanceViewModel) {
  const rows = [
    ["Disciplina", "Assunto", "Questões", "Acertos", "Erros", "Em branco", "Anuladas", "Aproveitamento"],
    ...view.disciplines.flatMap((discipline) => discipline.topics.map((topic) => [
      discipline.label,
      topic.label,
      topic.total,
      topic.correct,
      topic.incorrect,
      topic.blank,
      topic.cancelled,
      `${topic.accuracy}%`
    ]))
  ];
  const csv = rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `provalab-desempenho-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function csvCell(value: string | number) {
  return `"${String(value).replace(/"/g, '""')}"`;
}
