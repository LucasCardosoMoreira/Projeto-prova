"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Award, BookOpen, ChevronRight, FileText, Landmark, Search, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button-link";
import { ProgressBar } from "@/components/ui/progress";
import { loadLocalExamSummaries, type ExamSummary } from "@/features/offline/local-db";

interface BoardStats {
  boardName: string;
  examCount: number;
  questionCount: number;
  answeredCount: number;
  completedExams: number;
  averageScore: number;
  exams: ExamSummary[];
}

export function BoardsView() {
  const [summaries, setSummaries] = useState<ExamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBoard, setSelectedBoard] = useState<string | null>(null);

  useEffect(() => {
    loadLocalExamSummaries()
      .then(setSummaries)
      .catch(() => setSummaries([]))
      .finally(() => setLoading(false));
  }, []);

  const boardStatsList = useMemo(() => {
    const map = new Map<string, BoardStats>();

    for (const summary of summaries) {
      const boardName =
        summary.exam.organization ??
        (summary.exam.title.toLowerCase().includes("cebraspe") ? "Cebraspe" :
         summary.exam.title.toLowerCase().includes("fgv") ? "FGV" :
         summary.exam.title.toLowerCase().includes("fcc") ? "FCC" :
         summary.exam.title.toLowerCase().includes("vunesp") ? "Vunesp" :
         summary.exam.title.toLowerCase().includes("ifg") ? "IFG / CS-UFG" :
         "Outras Bancas");

      const existing = map.get(boardName) ?? {
        boardName,
        examCount: 0,
        questionCount: 0,
        answeredCount: 0,
        completedExams: 0,
        averageScore: 0,
        exams: []
      };

      existing.examCount += 1;
      existing.questionCount += summary.exam.questionCount;
      existing.answeredCount += summary.answeredCount;
      existing.exams.push(summary);

      if (summary.result) {
        existing.completedExams += 1;
      }

      map.set(boardName, existing);
    }

    // Calcula médias
    const list: BoardStats[] = [];
    for (const stats of map.values()) {
      const scoredExams = stats.exams.filter((e) => e.result !== null);
      if (scoredExams.length > 0) {
        const sum = scoredExams.reduce((acc, e) => acc + (e.result?.scorePercentage ?? 0), 0);
        stats.averageScore = Math.round(sum / scoredExams.length);
      }
      list.push(stats);
    }

    return list.sort((a, b) => b.examCount - a.examCount);
  }, [summaries]);

  const filteredBoards = useMemo(() => {
    if (!searchQuery.trim()) return boardStatsList;
    const q = searchQuery.toLowerCase().trim();
    return boardStatsList.filter((b) => b.boardName.toLowerCase().includes(q));
  }, [boardStatsList, searchQuery]);

  const activeBoardData = useMemo(() => {
    if (!selectedBoard) return null;
    return boardStatsList.find((b) => b.boardName === selectedBoard) ?? null;
  }, [boardStatsList, selectedBoard]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1480px] p-8 text-center">
        <div className="mx-auto mb-4 size-10 animate-spin rounded-full border-4 border-primary-100 border-t-primary" />
        <p className="font-semibold text-slate-700">Carregando painel de bancas...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1480px] space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-4xl font-bold text-slate-950 md:text-5xl">Bancas Examinadoras</h1>
          <p className="mt-2 text-lg text-slate-600">
            Estatísticas e histórico construídos com base nas provas que você resolveu no ProvaLab.
          </p>
        </div>

        <div className="relative min-w-[300px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Buscar banca examinadora..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-12 w-full rounded-lg border border-border bg-white pl-10 pr-4 text-sm outline-none ring-primary/20 transition focus:ring-4"
          />
        </div>
      </div>

      {boardStatsList.length === 0 ? (
        <Card className="p-12 text-center">
          <Landmark className="mx-auto text-primary" size={52} />
          <h2 className="mt-4 text-2xl font-bold">Nenhuma banca identificada ainda</h2>
          <p className="mt-2 text-slate-600">
            Importe e resolva suas primeiras provas em PDF para gerar estatísticas personalizadas por banca.
          </p>
          <ButtonLink href="/exams/new" className="mt-6">
            Importar primeira prova
          </ButtonLink>
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
          {/* Grid de Bancas */}
          <section className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {filteredBoards.map((board) => (
                <Card
                  key={board.boardName}
                  onClick={() => setSelectedBoard(board.boardName)}
                  className={`cursor-pointer p-6 transition hover:border-primary/50 hover:shadow-md ${
                    selectedBoard === board.boardName ? "border-primary ring-2 ring-primary/20" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="flex size-12 items-center justify-center rounded-xl bg-primary-100 text-primary">
                        <Landmark size={24} />
                      </span>
                      <div>
                        <h2 className="text-xl font-bold text-slate-900">{board.boardName}</h2>
                        <p className="text-xs text-slate-500 font-semibold">
                          {board.examCount} {board.examCount === 1 ? "prova" : "provas"} · {board.questionCount} questões
                        </p>
                      </div>
                    </div>

                    {board.completedExams > 0 && (
                      <span className="rounded-full bg-green-50 px-3 py-1 text-sm font-bold text-success">
                        {board.averageScore}%
                      </span>
                    )}
                  </div>

                  <div className="mt-6 space-y-2">
                    <div className="flex justify-between text-xs font-semibold text-slate-600">
                      <span>Aproveitamento médio</span>
                      <span>{board.completedExams > 0 ? `${board.averageScore}%` : "Em resolução"}</span>
                    </div>
                    <ProgressBar value={board.averageScore} />
                  </div>
                </Card>
              ))}
            </div>
          </section>

          {/* Painel lateral de detalhes da banca selecionada */}
          <aside className="space-y-6">
            {activeBoardData ? (
              <Card className="p-6">
                <div className="flex items-center gap-3 border-b border-border pb-4">
                  <span className="flex size-12 items-center justify-center rounded-xl bg-primary text-white">
                    <Landmark size={24} />
                  </span>
                  <div>
                    <h2 className="text-xl font-bold">{activeBoardData.boardName}</h2>
                    <p className="text-xs text-slate-500">Histórico de provas</p>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <span className="text-xs font-semibold text-slate-500">Total de Questões</span>
                    <p className="mt-1 text-2xl font-bold">{activeBoardData.questionCount}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <span className="text-xs font-semibold text-slate-500">Taxa de Acerto</span>
                    <p className="mt-1 text-2xl font-bold text-success">
                      {activeBoardData.completedExams > 0 ? `${activeBoardData.averageScore}%` : "—"}
                    </p>
                  </div>
                </div>

                <div className="mt-6">
                  <h3 className="text-sm font-bold text-slate-700 uppercase mb-3">Provas desta banca</h3>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {activeBoardData.exams.map((item) => (
                      <Link
                        key={item.exam.id}
                        href={`/exams/${item.exam.id}`}
                        className="flex items-center justify-between rounded-lg border border-border p-3 text-sm hover:bg-slate-50 transition"
                      >
                        <div className="min-w-0 flex-1 pr-2">
                          <p className="truncate font-semibold text-slate-900">{item.exam.title}</p>
                          <p className="text-xs text-slate-500">{item.exam.questionCount} questões</p>
                        </div>
                        <ChevronRight size={16} className="text-slate-400" />
                      </Link>
                    ))}
                  </div>
                </div>
              </Card>
            ) : (
              <Card className="p-6 text-center text-slate-500">
                <Landmark className="mx-auto text-slate-300 mb-3" size={40} />
                <p className="text-sm">Selecione uma banca para visualizar os detalhes e provas associadas.</p>
              </Card>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
