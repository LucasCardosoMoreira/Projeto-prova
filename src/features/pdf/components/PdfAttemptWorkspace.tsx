"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from "react";
import { useRouter } from "next/navigation";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import { ArrowLeft, CheckCircle2, ClipboardList, FileUp, Maximize2, Minimize2, Pause, Save, Timer, TriangleAlert, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnnotationToolbar } from "@/features/pdf/components/AnnotationToolbar";
import { ExamPdfDownloads } from "@/features/exams/components/ExamPdfDownloads";
import { PdfPageCanvas } from "@/features/pdf/components/PdfPageCanvas";
import { AnswerSheetDrawer } from "@/features/answer-sheet/AnswerSheetDrawer";
import {
  finishAttempt,
  loadAttemptBundle,
  saveAnswer,
  saveDetectedExamStructure,
  saveReprocessedQuestionTexts,
  savePageAnnotations,
  seedStandalonePdfAttempt,
  updateAttemptProgress,
  type AttemptBundle,
  type OfflineAttempt
} from "@/features/offline/local-db";
import type { AnnotationStroke, AnnotationTool, AnswerOption } from "@/types/domain";
import { flushSyncQueue, synchronizeCloudState } from "@/features/offline/sync-queue";
import { extractPdfText } from "@/features/processing/pdf-extractor";
import { detectExamFromPdf } from "@/features/processing/exam-detector";
import { extractQuestionsFromPdf } from "@/features/processing/question-extractor";

export function PdfAttemptWorkspace({ examId, attemptId }: { examId: string; attemptId: string }) {
  const router = useRouter();
  const [bundle, setBundle] = useState<AttemptBundle | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [tool, setTool] = useState<AnnotationTool>("selection");
  const [color, setColor] = useState("#dc2626");
  const [strokeWidth, setStrokeWidth] = useState(5);
  const [zoom, setZoom] = useState(1);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showDiscursiveNotice, setShowDiscursiveNotice] = useState(false);
  const [saveLabel, setSaveLabel] = useState("Salvo");
  const [currentPage, setCurrentPage] = useState(1);
  const [currentQuestion, setCurrentQuestion] = useState(1);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [strokesByPage, setStrokesByPage] = useState<Record<number, AnnotationStroke[]>>({});
  const saveTimers = useRef<Record<number, number>>({});
  const progressRef = useRef({ currentPage: 1, currentQuestion: 1, elapsedSeconds: 0 });
  const pdfViewportRef = useRef<HTMLElement | null>(null);
  const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const touchPanRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);

  useEffect(() => {
    const viewportWidth = window.innerWidth;
    setZoom(viewportWidth < 640 ? 0.58 : viewportWidth < 1024 ? 0.9 : 1.1);
    setSheetOpen(viewportWidth >= 1024);
  }, []);

  useEffect(() => {
    let revokedUrl: string | null = null;

    async function load() {
      await synchronizeCloudState().catch(() => undefined);
      let loaded = await loadAttemptBundle(examId, attemptId);

      if (loaded?.examFile?.blob) {
        const knownAnswerNumbers = loaded.answerKeyItems
          .filter((item) => item.status !== "unknown")
          .map((item) => item.questionNumber);
        const lastKnownAnswer = knownAnswerNumbers.length ? Math.max(...knownAnswerNumbers) : 0;
        const answerSequenceCoverage = lastKnownAnswer > 0
          ? new Set(knownAnswerNumbers).size / lastKnownAnswer
          : 0;
        const hasSuspiciousTrailingQuestions = lastKnownAnswer >= 10 && loaded.exam.questionCount - lastKnownAnswer >= 5;
        const hasReliableAnswerKeyMismatch = lastKnownAnswer >= 10 &&
          answerSequenceCoverage >= 0.7 &&
          loaded.exam.questionCount !== lastKnownAnswer;

        if (hasSuspiciousTrailingQuestions || hasReliableAnswerKeyMismatch) {
          try {
            const file = new File([loaded.examFile.blob], loaded.examFile.originalName, { type: loaded.examFile.mimeType });
            const extractedDocument = await extractPdfText(file);
            const structure = detectExamFromPdf(extractedDocument, loaded.examFile.originalName);
            const reconciledQuestionCount = Math.max(
              answerSequenceCoverage >= 0.7 ? lastKnownAnswer : 0,
              structure.confidence.questions >= 0.85 ? structure.metadata.questionCount : 0
            );
            if (reconciledQuestionCount > 0) {
              await saveDetectedExamStructure(
                examId,
                reconciledQuestionCount,
                structure.detectedDiscursiveCount
              );
              const extractedQuestions = extractQuestionsFromPdf(extractedDocument, reconciledQuestionCount);
              if (extractedQuestions.length / reconciledQuestionCount >= 0.7) {
                await saveReprocessedQuestionTexts(examId, extractedQuestions);
              }
              await flushSyncQueue().catch(() => undefined);
              loaded = await loadAttemptBundle(examId, attemptId);
            }
          } catch {
            // Mantem a prova acessivel se a revisao automatica da estrutura falhar.
          }
        }
      }

      if (loaded?.examFile?.blob) {
        const url = URL.createObjectURL(loaded.examFile.blob);
        revokedUrl = url;
        setObjectUrl(url);
      }

      if (loaded) {
        const resumedStatus = loaded.attempt.status === "paused" ? "in_progress" : loaded.attempt.status;
        const lastSavedAt = new Date(loaded.attempt.updatedAt).getTime();
        const resumedElapsed =
          loaded.attempt.status === "in_progress" && Number.isFinite(lastSavedAt)
            ? loaded.attempt.elapsedSeconds + Math.max(0, Math.floor((Date.now() - lastSavedAt) / 1000))
            : loaded.attempt.elapsedSeconds;
        const resumedAttempt = {
          ...loaded.attempt,
          status: resumedStatus,
          elapsedSeconds: resumedElapsed
        };

        setCurrentPage(loaded.attempt.currentPage);
        setCurrentQuestion(Math.min(loaded.attempt.currentQuestion, loaded.exam.questionCount));
        setElapsedSeconds(resumedElapsed);
        setBundle({ ...loaded, attempt: resumedAttempt });
        const discursiveNoticeKey = `provalab:discursive-notice:${examId}`;
        setShowDiscursiveNotice(
          (loaded.exam.discursiveQuestionCount ?? 0) > 0 && localStorage.getItem(discursiveNoticeKey) !== "seen"
        );
        setStrokesByPage(
          Object.fromEntries(loaded.annotationPages.map((page) => [page.pageNumber, page.strokes]))
        );

        if (loaded.attempt.status === "paused") {
          updateAttemptProgress({
            attemptId,
            currentPage: loaded.attempt.currentPage,
            currentQuestion: loaded.attempt.currentQuestion,
            elapsedSeconds: resumedElapsed,
            status: "in_progress"
          }).catch(() => undefined);
        }
      } else {
        setBundle(null);
      }

      setLoading(false);
    }

    load().catch(() => setLoading(false));

    return () => {
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [attemptId, examId]);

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

  useEffect(() => {
    progressRef.current = { currentPage, currentQuestion, elapsedSeconds };
  }, [currentPage, currentQuestion, elapsedSeconds]);

  const persistProgress = useCallback(
    (status?: OfflineAttempt["status"]) => {
      const latest = progressRef.current;
      return updateAttemptProgress({
        attemptId,
        currentPage: latest.currentPage,
        currentQuestion: latest.currentQuestion,
        elapsedSeconds: latest.elapsedSeconds,
        status
      });
    },
    [attemptId]
  );

  const timerRunning = bundle?.attempt.status === "in_progress";

  useEffect(() => {
    if (!timerRunning) return;

    const timer = window.setInterval(() => {
      setElapsedSeconds((value) => value + 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [timerRunning]);

  useEffect(() => {
    function syncWhenOnline() {
      flushSyncQueue().catch(() => undefined);
    }

    window.addEventListener("online", syncWhenOnline);
    return () => window.removeEventListener("online", syncWhenOnline);
  }, []);

  useEffect(() => {
    if (!bundle) return;

    const timer = window.setInterval(() => {
      persistProgress().catch(() => undefined);
    }, 15000);

    return () => window.clearInterval(timer);
  }, [bundle, persistProgress]);

  useEffect(() => {
    if (!bundle) return;

    function saveWhenHidden() {
      if (document.visibilityState === "hidden") {
        persistProgress().catch(() => undefined);
      }
    }

    function saveBeforePageLeaves() {
      persistProgress().catch(() => undefined);
    }

    document.addEventListener("visibilitychange", saveWhenHidden);
    window.addEventListener("pagehide", saveBeforePageLeaves);

    return () => {
      document.removeEventListener("visibilitychange", saveWhenHidden);
      window.removeEventListener("pagehide", saveBeforePageLeaves);
    };
  }, [bundle, persistProgress]);

  const answers = useMemo(() => new Map(bundle?.answers.filter((answer) => answer.selectedAnswer).map((answer) => [answer.questionNumber, answer.selectedAnswer as AnswerOption]) ?? []), [bundle]);
  const flagged = useMemo(() => new Set(bundle?.answers.filter((answer) => answer.flagged).map((answer) => answer.questionNumber) ?? []), [bundle]);
  const pageNumbers = useMemo(() => Array.from({ length: pdf?.numPages ?? 0 }, (_, index) => index + 1), [pdf?.numPages]);

  async function handleAnswer(questionNumber: number, answer: AnswerOption) {
    if (!bundle) return;
    const saved = await saveAnswer({ attemptId, examId, questionNumber, selectedAnswer: answer });
    setCurrentQuestion(questionNumber);
    setBundle({
      ...bundle,
      answers: [...bundle.answers.filter((item) => item.id !== saved.id), saved]
    });
    setSaveLabel("Salvo");
  }

  async function handleToggleFlag(questionNumber: number) {
    if (!bundle) return;
    const existing = bundle.answers.find((answer) => answer.questionNumber === questionNumber);
    const saved = await saveAnswer({
      attemptId,
      examId,
      questionNumber,
      flagged: !existing?.flagged
    });
    setBundle({
      ...bundle,
      answers: [...bundle.answers.filter((item) => item.id !== saved.id), saved]
    });
  }

  function handleStrokesChange(pageNumber: number, strokes: AnnotationStroke[]) {
    setSaveLabel("Salvando");
    setStrokesByPage((current) => ({ ...current, [pageNumber]: strokes }));
    window.clearTimeout(saveTimers.current[pageNumber]);
    saveTimers.current[pageNumber] = window.setTimeout(() => {
      savePageAnnotations({ attemptId, examId, pageNumber, strokes })
        .then(() => setSaveLabel("Salvo"))
        .catch(() => setSaveLabel("Offline"));
    }, 500);
  }

  function undoLastStroke() {
    const pageStrokes = strokesByPage[currentPage] ?? [];
    if (pageStrokes.length === 0) return;
    handleStrokesChange(currentPage, pageStrokes.slice(0, -1));
  }

  async function pauseAttempt() {
    await persistProgress("paused");
    router.push("/dashboard");
  }

  async function handleFinish() {
    await persistProgress("submitted");
    await finishAttempt(examId, attemptId);
    router.push(`/exams/${examId}/result`);
  }

  async function handleStandaloneFile(file: File | null) {
    if (!file) return;
    const created = await seedStandalonePdfAttempt(file);
    router.replace(`/exams/${created.exam.id}/attempt/${created.attempt.id}`);
  }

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
    return <WorkspaceLoading />;
  }

  if (!bundle) {
    return <StandalonePicker onFile={handleStandaloneFile} />;
  }

  return (
    <main className="h-[100dvh] overflow-hidden bg-surface-dim text-slate-950">
      <header className="flex h-16 items-center justify-between border-b border-border bg-white px-2 sm:px-3 md:h-14 md:px-6">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
          <button className="flex size-10 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 sm:size-11" onClick={() => router.push("/exams")} aria-label="Voltar para biblioteca" type="button">
            <ArrowLeft size={22} />
          </button>
          <div className="min-w-0">
            <h1 className="max-w-[44vw] truncate text-base font-bold text-primary-900 sm:max-w-none sm:text-lg md:text-xl">{bundle.exam.title}</h1>
            <p className="text-xs font-medium text-slate-600">Questão {currentQuestion}/{bundle.exam.questionCount}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
          <div className="hidden lg:block"><ExamPdfDownloads examId={examId} compact /></div>
          <TopPill icon={<Timer size={18} />} label={formatElapsed(elapsedSeconds)} />
          <TopPill icon={<Save size={18} />} label={saveLabel} success={saveLabel === "Salvo"} />
          <button className="flex size-10 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 sm:size-11" onClick={() => setZoom((value) => Math.max(0.5, value - 0.15))} aria-label="Diminuir zoom do PDF" type="button">
            <ZoomOut size={22} />
          </button>
          <span className="hidden min-w-14 text-center text-sm font-bold text-slate-700 xl:inline">{Math.round(zoom * 100)}%</span>
          <button className="flex size-10 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 sm:size-11" onClick={() => setZoom((value) => Math.min(2.25, value + 0.15))} aria-label="Aumentar zoom do PDF" type="button">
            <ZoomIn size={22} />
          </button>
          <button className="hidden size-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 lg:flex" onClick={() => setSheetOpen((value) => !value)} aria-label="Alternar cartão-resposta" type="button">
            {sheetOpen ? <Minimize2 size={21} /> : <Maximize2 size={21} />}
          </button>
          <button className="flex size-10 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 sm:size-11" onClick={pauseAttempt} aria-label="Pausar e voltar depois" type="button">
            <Pause size={21} />
          </button>
          <button className="flex size-10 items-center justify-center rounded-full text-primary hover:bg-primary-50 lg:hidden" onClick={() => setSheetOpen(true)} aria-label="Abrir cartão-resposta" type="button">
            <ClipboardList size={21} />
          </button>
          <Button className="hidden md:inline-flex" onClick={handleFinish} icon={<CheckCircle2 size={18} />}>Finalizar</Button>
        </div>
      </header>

      <div className="flex h-[calc(100dvh-64px)] overflow-hidden md:h-[calc(100dvh-56px)]">
        <section ref={pdfViewportRef} className="relative flex-1 overflow-auto overscroll-contain px-2 pb-40 pt-3 sm:px-4 sm:pt-5 md:px-8 md:pb-32 md:pt-6" style={{ touchAction: "none" }} onPointerDown={handlePdfPointerDown} onPointerMove={handlePdfPointerMove} onPointerUp={handlePdfPointerUp} onPointerCancel={handlePdfPointerUp} onWheel={handlePdfWheel}>
          <div className="flex w-max min-w-full flex-col items-center gap-5 md:gap-7">
            {pdf ? (
              pageNumbers.map((pageNumber) => (
                <LazyPdfPage key={pageNumber} pageNumber={pageNumber} zoom={zoom} initial={pageNumber <= 2} onVisible={setCurrentPage}>
                  <PdfPageCanvas
                    pdf={pdf}
                    pageNumber={pageNumber}
                    zoom={zoom}
                    tool={tool}
                    color={color}
                    strokeWidth={strokeWidth}
                    strokes={strokesByPage[pageNumber] ?? []}
                    onStrokesChange={handleStrokesChange}
                  />
                </LazyPdfPage>
              ))
            ) : (
              <div className="mt-16 rounded-lg border border-border bg-white p-8 text-center shadow-sm">
                <h2 className="text-2xl font-bold">Não foi possível abrir o PDF</h2>
                <p className="mt-2 text-slate-600">Confirme se o arquivo importado é um PDF válido.</p>
              </div>
            )}
          </div>
        </section>

        <AnswerSheetDrawer
          open={sheetOpen}
          questionCount={bundle.exam.questionCount}
          currentQuestion={currentQuestion}
          answers={answers}
          flagged={flagged}
          onToggle={() => setSheetOpen((value) => !value)}
          onAnswer={handleAnswer}
          onToggleFlag={handleToggleFlag}
        />
      </div>

      <AnnotationToolbar
        tool={tool}
        color={color}
        width={strokeWidth}
        onToolChange={setTool}
        onColorChange={setColor}
        onWidthChange={setStrokeWidth}
        onUndo={undoLastStroke}
      />

      <div className="fixed inset-x-3 bottom-[4.75rem] z-40 grid grid-cols-2 gap-2 sm:hidden">
        <button className="flex min-h-12 items-center justify-center gap-2 rounded-lg border border-border bg-white px-3 text-sm font-bold text-primary shadow-lg" type="button" onClick={() => setSheetOpen(true)}>
          <ClipboardList size={18} />
          Cartão
        </button>
        <button className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-bold text-white shadow-lg" type="button" onClick={handleFinish}>
          <CheckCircle2 size={18} />
          Finalizar
        </button>
      </div>

      {showDiscursiveNotice && (bundle.exam.discursiveQuestionCount ?? 0) > 0 ? (
        <div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/50 px-4">
          <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-2xl" role="alertdialog" aria-modal="true" aria-labelledby="attempt-discursive-title">
            <div className="flex items-start gap-3">
              <TriangleAlert className="mt-0.5 shrink-0 text-orange-600" size={26} />
              <div>
                <h2 id="attempt-discursive-title" className="text-xl font-bold">Esta prova tem parte discursiva</h2>
                <p className="mt-2 leading-6 text-slate-700">
                  Além das {bundle.exam.questionCount} questões objetivas, foi identificada {bundle.exam.discursiveQuestionCount} questão discursiva ou redação. Ela deve ser respondida diretamente nas páginas do PDF.
                </p>
              </div>
            </div>
            <Button
              className="mt-6 w-full"
              onClick={() => {
                localStorage.setItem(`provalab:discursive-notice:${examId}`, "seen");
                setShowDiscursiveNotice(false);
              }}
              icon={<CheckCircle2 size={19} />}
            >
              Entendi, iniciar prova
            </Button>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function LazyPdfPage({
  pageNumber,
  zoom,
  initial,
  onVisible,
  children
}: {
  pageNumber: number;
  zoom: number;
  initial: boolean;
  onVisible: (pageNumber: number) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [shouldRender, setShouldRender] = useState(initial);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldRender(true);
          if (entry.intersectionRatio >= 0.5) onVisible(pageNumber);
        }
      },
      { threshold: [0.2, 0.5], rootMargin: "700px 0px" }
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [onVisible, pageNumber]);

  return (
    <div ref={ref} className="scroll-mt-8">
      {shouldRender ? (
        children
      ) : (
        <div
          className="grid place-items-center rounded-lg border border-border bg-white text-sm font-semibold text-slate-500 pdf-page-shadow"
          style={{ width: 760 * zoom, height: 1075 * zoom }}
        >
          Página {pageNumber}
        </div>
      )}
    </div>
  );
}

function WorkspaceLoading() {
  return (
    <main className="grid h-screen place-items-center bg-background">
      <div className="rounded-lg border border-border bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 size-10 animate-spin rounded-full border-4 border-primary-100 border-t-primary" />
        <p className="font-semibold text-slate-700">Abrindo caderno de prova...</p>
      </div>
    </main>
  );
}

function StandalonePicker({ onFile }: { onFile: (file: File | null) => void }) {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-xl rounded-lg border border-border bg-white p-8 text-center shadow-sm">
        <FileUp className="mx-auto text-primary" size={52} />
        <h1 className="mt-5 text-3xl font-bold">Abra um PDF real</h1>
        <p className="mt-2 text-slate-600">Esta tentativa não foi encontrada neste dispositivo. Selecione um PDF para abrir o workspace local.</p>
        <label className="mt-6 inline-flex min-h-12 cursor-pointer items-center justify-center rounded-lg bg-primary px-5 text-sm font-bold text-white">
          Selecionar PDF
          <input className="sr-only" type="file" accept="application/pdf,.pdf" onChange={(event) => onFile(event.target.files?.item(0) ?? null)} />
        </label>
      </div>
    </main>
  );
}

function TopPill({ icon, label, success = false }: { icon: ReactNode; label: string; success?: boolean }) {
  return (
    <span className={`hidden min-h-10 items-center gap-2 rounded-full px-3 text-sm font-bold md:inline-flex ${success ? "text-success" : "text-slate-800"}`}>
      {icon}
      {label}
    </span>
  );
}

function formatElapsed(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  return [hours, minutes, secs].map((value) => String(value).padStart(2, "0")).join(":");
}
