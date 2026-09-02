"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { useRouter } from "next/navigation";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import {
  ArrowLeft,
  CheckCircle2,
  Filter,
  Maximize2,
  Minimize2,
  RotateCcw,
  TriangleAlert,
  XCircle,
  ZoomIn,
  ZoomOut
} from "lucide-react";
import { ButtonLink } from "@/components/ui/button-link";
import { ExamPdfDownloads } from "@/features/exams/components/ExamPdfDownloads";
import { Card } from "@/components/ui/card";
import { PdfPageCanvas } from "@/features/pdf/components/PdfPageCanvas";
import {
  loadAttemptBundle,
  loadLatestResultBundle,
  type AttemptBundle,
  type LatestResultBundle
} from "@/features/offline/local-db";
import type { AnnotationStroke, QuestionResultStatus } from "@/types/domain";
import { cn } from "@/utils/cn";
import { synchronizeCloudState } from "@/features/offline/sync-queue";

export function PdfReviewWorkspace({ examId }: { examId: string }) {
  const router = useRouter();
  const [bundle, setBundle] = useState<AttemptBundle | null>(null);
  const [resultBundle, setResultBundle] = useState<LatestResultBundle | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1.1);
  const [panelOpen, setPanelOpen] = useState(true);
  const [selectedQuestion, setSelectedQuestion] = useState<number | null>(null);
  const [filter, setFilter] = useState<"all" | "incorrect" | "correct" | "blank" | "cancelled">("all");
  const [strokesByPage, setStrokesByPage] = useState<Record<number, AnnotationStroke[]>>({});
  const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const touchPanRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);

  useEffect(() => {
    let revokedUrl: string | null = null;

    async function load() {
      await synchronizeCloudState().catch(() => undefined);
      const res = await loadLatestResultBundle(examId);
      setResultBundle(res);

      if (res?.attempt?.id) {
        const loaded = await loadAttemptBundle(examId, res.attempt.id);
        if (loaded?.examFile?.blob) {
          const url = URL.createObjectURL(loaded.examFile.blob);
          revokedUrl = url;
          setObjectUrl(url);
        }

        if (loaded) {
          setBundle(loaded);
          setStrokesByPage(
            Object.fromEntries(loaded.annotationPages.map((page) => [page.pageNumber, page.strokes]))
          );
        }
      }
      setLoading(false);
    }

    load().catch(() => setLoading(false));

    return () => {
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [examId]);

  useEffect(() => {
    if (!objectUrl) return;
    const url: string = objectUrl;
    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;

    async function openPdf() {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();
      loadingTask = pdfjs.getDocument({ url, disableFontFace: false, useSystemFonts: true });
      const document = await loadingTask.promise;
      if (!cancelled) setPdf(document);
    }

    openPdf().catch(() => setPdf(null));

    return () => {
      cancelled = true;
      loadingTask?.destroy();
    };
  }, [objectUrl]);

  const pageNumbers = useMemo(
    () => Array.from({ length: pdf?.numPages ?? 0 }, (_, index) => index + 1),
    [pdf?.numPages]
  );

  const questionResults = useMemo(() => {
    return resultBundle?.questionResults ?? [];
  }, [resultBundle]);

  const filteredQuestions = useMemo(() => {
    if (filter === "all") return questionResults;
    return questionResults.filter((item) => item.result === filter);
  }, [filter, questionResults]);

  const errorCount = useMemo(() => questionResults.filter((q) => q.result === "incorrect").length, [questionResults]);
  const correctCount = useMemo(() => questionResults.filter((q) => q.result === "correct").length, [questionResults]);
  const blankCount = useMemo(() => questionResults.filter((q) => q.result === "blank").length, [questionResults]);
  const cancelledCount = useMemo(() => questionResults.filter((q) => q.result === "cancelled").length, [questionResults]);

  function handlePdfPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType !== "touch") return;
    touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touchPointersRef.current.size === 2) {
      const [first, second] = [...touchPointersRef.current.values()];
      pinchRef.current = { distance: Math.hypot(first.x - second.x, first.y - second.y), zoom };
      touchPanRef.current = null;
      return;
    }
    touchPanRef.current = { x: event.clientX, y: event.clientY, scrollLeft: event.currentTarget.scrollLeft, scrollTop: event.currentTarget.scrollTop };
  }

  function handlePdfPointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType !== "touch" || !touchPointersRef.current.has(event.pointerId)) return;
    touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touchPointersRef.current.size === 2 && pinchRef.current) {
      event.preventDefault();
      const [first, second] = [...touchPointersRef.current.values()];
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      setZoom(Math.max(0.45, Math.min(2.6, pinchRef.current.zoom * (distance / Math.max(pinchRef.current.distance, 1)))));
      return;
    }
    if (touchPanRef.current) {
      event.currentTarget.scrollLeft = touchPanRef.current.scrollLeft - (event.clientX - touchPanRef.current.x);
      event.currentTarget.scrollTop = touchPanRef.current.scrollTop - (event.clientY - touchPanRef.current.y);
    }
  }

  function handlePdfPointerUp(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType !== "touch") return;
    touchPointersRef.current.delete(event.pointerId);
    if (touchPointersRef.current.size < 2) pinchRef.current = null;
    if (!touchPointersRef.current.size) touchPanRef.current = null;
  }

  function handlePdfWheel(event: ReactWheelEvent<HTMLElement>) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setZoom((current) => Math.max(0.45, Math.min(2.6, current * (event.deltaY > 0 ? 0.9 : 1.1))));
  }

  if (loading) {
    return (
      <main className="grid h-screen place-items-center bg-background">
        <div className="rounded-lg border border-border bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 size-10 animate-spin rounded-full border-4 border-primary-100 border-t-primary" />
          <p className="font-semibold text-slate-700">Carregando caderno para revisão...</p>
        </div>
      </main>
    );
  }

  if (!resultBundle || !bundle) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4">
        <Card className="max-w-md p-8 text-center">
          <RotateCcw className="mx-auto text-primary" size={48} />
          <h1 className="mt-4 text-2xl font-bold">Tentativa não encontrada</h1>
          <p className="mt-2 text-slate-600">Finalize a prova para revisar seus acertos e erros no PDF original.</p>
          <ButtonLink className="mt-6 w-full" href={`/exams/${examId}`}>
            Voltar para detalhes
          </ButtonLink>
        </Card>
      </main>
    );
  }

  return (
    <main className="h-screen overflow-hidden bg-surface-dim text-slate-950">
      {/* Topbar compacta de Revisão */}
      <header className="flex h-14 items-center justify-between border-b border-border bg-white px-3 md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            className="flex size-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100"
            onClick={() => router.push(`/exams/${examId}/result`)}
            aria-label="Voltar para relatório"
            type="button"
          >
            <ArrowLeft size={22} />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-primary-900 md:text-xl">
              Revisão: {bundle.exam.title}
            </h1>
            <p className="text-xs font-medium text-slate-600">
              {resultBundle.result.correctCount}/{bundle.exam.questionCount} acertos (
              {Math.round(resultBundle.result.scorePercentage)}%) · PDF Original com anotações
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden lg:block"><ExamPdfDownloads examId={examId} compact /></div>
          <button
            className="flex size-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100"
            onClick={() => setZoom((value) => Math.max(0.65, value - 0.15))}
            aria-label="Diminuir zoom"
            type="button"
          >
            <ZoomOut size={22} />
          </button>
          <span className="hidden min-w-14 text-center text-sm font-bold text-slate-700 md:inline">
            {Math.round(zoom * 100)}%
          </span>
          <button
            className="flex size-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100"
            onClick={() => setZoom((value) => Math.min(2.25, value + 0.15))}
            aria-label="Aumentar zoom"
            type="button"
          >
            <ZoomIn size={22} />
          </button>
          <button
            className="hidden size-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 md:flex"
            onClick={() => setPanelOpen((value) => !value)}
            aria-label="Alternar painel de correção"
            type="button"
          >
            {panelOpen ? <Minimize2 size={21} /> : <Maximize2 size={21} />}
          </button>
          <ButtonLink href={`/exams/${examId}/result`} variant="secondary" className="hidden sm:inline-flex">
            Ver Resultado
          </ButtonLink>
        </div>
      </header>

      <div className="flex h-[calc(100vh-56px)] overflow-hidden">
        {/* Visualizador de PDF com os rabiscos preservados em modo leitura */}
          <section className="relative flex-1 overflow-auto px-4 pb-32 pt-6 md:px-8" style={{ touchAction: "none" }} onPointerDown={handlePdfPointerDown} onPointerMove={handlePdfPointerMove} onPointerUp={handlePdfPointerUp} onPointerCancel={handlePdfPointerUp} onWheel={handlePdfWheel}>
          <div className="mx-auto flex w-max min-w-full flex-col items-center gap-7">
            {pdf ? (
              pageNumbers.map((pageNumber) => (
                <div key={pageNumber} className="scroll-mt-8">
                  <PdfPageCanvas
                    pdf={pdf}
                    pageNumber={pageNumber}
                    zoom={zoom}
                    tool="selection"
                    color="#dc2626"
                    strokeWidth={5}
                    strokes={strokesByPage[pageNumber] ?? []}
                    onStrokesChange={() => undefined}
                  />
                </div>
              ))
            ) : (
              <div className="mt-16 rounded-lg border border-border bg-white p-8 text-center shadow-sm">
                <h2 className="text-2xl font-bold">Não foi possível abrir o PDF</h2>
                <p className="mt-2 text-slate-600">Verifique se o arquivo está disponível localmente.</p>
              </div>
            )}
          </div>
        </section>

        {/* Painel lateral de correção e revisão de erros */}
        {panelOpen && (
          <aside className="fixed inset-x-0 bottom-0 z-30 flex max-h-[70vh] flex-col border-t border-border bg-white shadow-2xl md:static md:h-auto md:max-h-none md:w-[420px] md:shrink-0 md:border-l md:border-t-0 md:shadow-none">
            <header className="border-b border-border px-5 py-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold">Gabarito e Correção</h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {errorCount} erros · {correctCount} acertos · {cancelledCount} anuladas
                  </p>
                </div>
                <button
                  className="flex size-10 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 md:hidden"
                  onClick={() => setPanelOpen(false)}
                  type="button"
                  aria-label="Fechar painel"
                >
                  <Minimize2 size={20} />
                </button>
              </div>

              {/* Filtros rápidos */}
              <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold">
                <FilterButton
                  active={filter === "all"}
                  label={`Todas (${questionResults.length})`}
                  onClick={() => setFilter("all")}
                />
                <FilterButton
                  active={filter === "incorrect"}
                  label={`Erros (${errorCount})`}
                  onClick={() => setFilter("incorrect")}
                  tone="danger"
                />
                <FilterButton
                  active={filter === "correct"}
                  label={`Acertos (${correctCount})`}
                  onClick={() => setFilter("correct")}
                  tone="success"
                />
                <FilterButton
                  active={filter === "blank"}
                  label={`Branco (${blankCount})`}
                  onClick={() => setFilter("blank")}
                />
                {cancelledCount > 0 && (
                  <FilterButton
                    active={filter === "cancelled"}
                    label={`Anuladas (${cancelledCount})`}
                    onClick={() => setFilter("cancelled")}
                    tone="warning"
                  />
                )}
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {filteredQuestions.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSelectedQuestion(item.questionNumber)}
                  className={cn(
                    "cursor-pointer rounded-xl border p-4 transition",
                    selectedQuestion === item.questionNumber
                      ? "border-primary bg-primary-50/40 ring-2 ring-primary/30"
                      : "border-border bg-white hover:border-border-strong",
                    item.result === "incorrect" && "border-red-200 bg-red-50/30",
                    item.result === "correct" && "border-green-200 bg-green-50/30",
                    item.result === "cancelled" && "border-orange-200 bg-orange-50/30"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 text-base">
                      Questão {String(item.questionNumber).padStart(2, "0")}
                    </span>
                    <ResultBadge result={item.result} />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-lg bg-white/80 p-2 border border-slate-100">
                      <span className="block text-xs font-semibold text-slate-500">Sua resposta</span>
                      <span className={cn(
                        "mt-0.5 text-base font-bold",
                        item.userAnswer ? "text-slate-900" : "text-slate-400 italic"
                      )}>
                        {item.userAnswer ?? "Em branco"}
                      </span>
                    </div>

                    <div className="rounded-lg bg-white/80 p-2 border border-slate-100">
                      <span className="block text-xs font-semibold text-slate-500">Gabarito oficial</span>
                      <span className="mt-0.5 text-base font-bold text-success">
                        {item.result === "cancelled" ? "ANULADA" : item.correctAnswer ?? "—"}
                      </span>
                    </div>
                  </div>
                </div>
              ))}

              {filteredQuestions.length === 0 && (
                <div className="py-12 text-center text-slate-500 text-sm">
                  Nenhuma questão encontrada com o filtro selecionado.
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </main>
  );
}

function FilterButton({
  active,
  label,
  onClick,
  tone
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  tone?: "danger" | "success" | "warning";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full px-2.5 py-1 transition",
        active
          ? "bg-slate-900 text-white"
          : tone === "danger"
            ? "bg-red-100 text-danger hover:bg-red-200"
            : tone === "success"
              ? "bg-green-100 text-success hover:bg-green-200"
              : tone === "warning"
                ? "bg-orange-100 text-warning hover:bg-orange-200"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      )}
    >
      {label}
    </button>
  );
}

function ResultBadge({ result }: { result: QuestionResultStatus }) {
  if (result === "correct") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-success">
        <CheckCircle2 size={14} /> CORRETA
      </span>
    );
  }

  if (result === "incorrect") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-danger">
        <XCircle size={14} /> ERRADA
      </span>
    );
  }

  if (result === "cancelled") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-bold text-warning">
        <TriangleAlert size={14} /> ANULADA
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
      EM BRANCO
    </span>
  );
}
