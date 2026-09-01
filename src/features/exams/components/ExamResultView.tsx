"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Circle,
  ListChecks,
  RotateCcw,
  TriangleAlert,
  XCircle
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import {
  loadLatestResultBundle,
  saveQuestionClassifications,
  type LatestResultBundle
} from "@/features/offline/local-db";
import { synchronizeCloudState } from "@/features/offline/sync-queue";
import { cn } from "@/utils/cn";

type ExamResultViewProps = {
  examId: string;
};

type ContentGroup = {
  total: number;
  correct: number;
  incorrect: number;
  blank: number;
  cancelled: number;
  graded: number;
  topics: Map<string, ContentGroup>;
};

type QuestionOption = {
  label: string;
  text: string;
};

function createContentGroup(): ContentGroup {
  return {
    total: 0,
    correct: 0,
    incorrect: 0,
    blank: 0,
    cancelled: 0,
    graded: 0,
    topics: new Map()
  };
}

function addQuestionToGroup(
  group: ContentGroup,
  questionResult: LatestResultBundle["questionResults"][number] | undefined
) {
  group.total += 1;

  if (!questionResult) {
    return;
  }

  if (questionResult.result === "correct") {
    group.correct += 1;
    group.graded += 1;
    return;
  }

  if (questionResult.result === "incorrect") {
    group.incorrect += 1;
    group.graded += 1;
    return;
  }

  if (questionResult.result === "blank") {
    group.blank += 1;
    group.graded += 1;
    return;
  }

  if (questionResult.result === "cancelled") {
    group.cancelled += 1;
  }
}

function percentage(value: number, total: number) {
  if (!total) return 0;
  return Math.round((value / total) * 100);
}

function parseQuestionContent(text: string) {
  const source = text.replace(/\s+/g, " ").trim();
  const optionMatches = Array.from(source.matchAll(/(?:^|\s)\(?([A-E])\)\s*/gi));

  if (!optionMatches.length) {
    return { stem: source, options: [] as QuestionOption[] };
  }

  const firstOption = optionMatches[0];
  const rawStem = source.slice(0, firstOption.index ?? 0);
  const stem = rawStem
    .replace(/^\s*(?:QUEST(?:[A\u00c3\uFFFD])O|Q\.)\s*\d{1,3}\s*[:.\-]?\s*/i, "")
    .trim();
  const options = optionMatches.map((match, index) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = index < optionMatches.length - 1 ? optionMatches[index + 1].index : source.length;

    return {
      label: match[1].toUpperCase(),
      text: source.slice(start, end).trim()
    };
  });

  return { stem, options };
}

function resultLabel(result: LatestResultBundle["questionResults"][number] | undefined) {
  if (!result) return "Aguardando gabarito";
  if (result.result === "correct") return "Acertou";
  if (result.result === "incorrect") return "Errou";
  if (result.result === "blank") return "Em branco";
  return "Anulada";
}

function resultTone(result: LatestResultBundle["questionResults"][number] | undefined) {
  if (!result) return "border-border bg-surface text-slate-500";
  if (result.result === "correct") return "border-green-200 bg-green-50 text-success";
  if (result.result === "incorrect") return "border-red-200 bg-red-50 text-danger";
  if (result.result === "cancelled") return "border-orange-200 bg-orange-50 text-warning";
  return "border-border bg-slate-50 text-slate-500";
}

export function ExamResultView({ examId }: ExamResultViewProps) {
  const router = useRouter();
  const [bundle, setBundle] = useState<LatestResultBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [classifying, setClassifying] = useState(false);
  const [selectedQuestion, setSelectedQuestion] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      let loaded: LatestResultBundle;

      try {
        await synchronizeCloudState();
        const initialBundle = await loadLatestResultBundle(examId);
        if (!initialBundle) {
          if (active) setBundle(null);
          return;
        }
        loaded = initialBundle;
        if (!active) return;
        setBundle(loaded);
      } catch {
        if (active) setBundle(null);
        return;
      } finally {
        if (active) setLoading(false);
      }

      const pendingClassifications = loaded.questionAnalyses.filter(
        (question) => !question.discipline && question.textContent.trim().length > 20
      );

      if (!pendingClassifications.length) return;

      setClassifying(true);
      try {
        const response = await fetch("/api/ai/analyze-exam", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: `${loaded.exam.title}.pdf`,
            questionCount: loaded.exam.questionCount,
            positionHint: loaded.exam.positionName,
            questions: pendingClassifications.map((question) => ({
              number: question.questionNumber,
              text: question.textContent
            }))
          })
        });
        const data = await response.json();

        if (!active || !data?.configured || !data.questionClassifications?.length) return;

        await saveQuestionClassifications(examId, data.questionClassifications);
        const refreshed = await loadLatestResultBundle(examId);
        if (active) setBundle(refreshed);
      } catch {
        // The report remains available when an optional classification request fails.
      } finally {
        if (active) setClassifying(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [examId]);

  const resultByQuestion = useMemo(
    () => new Map(bundle?.questionResults.map((item) => [item.questionNumber, item]) ?? []),
    [bundle]
  );
  const analysisByQuestion = useMemo(
    () => new Map(bundle?.questionAnalyses.map((item) => [item.questionNumber, item]) ?? []),
    [bundle]
  );
  const questionNumbers = useMemo(() => {
    const questions = new Set([...resultByQuestion.keys(), ...analysisByQuestion.keys()]);
    return Array.from(questions).sort((a, b) => a - b);
  }, [analysisByQuestion, resultByQuestion]);

  useEffect(() => {
    if (!questionNumbers.length) return;
    if (!selectedQuestion || !questionNumbers.includes(selectedQuestion)) {
      setSelectedQuestion(questionNumbers[0]);
    }
  }, [questionNumbers, selectedQuestion]);

  const analytics = useMemo(() => {
    if (!bundle) return [];

    const disciplines = new Map<string, ContentGroup>();
    const knownQuestions = questionNumbers.length ? questionNumbers : bundle.questionResults.map((item) => item.questionNumber);

    knownQuestions.forEach((questionNumber) => {
      const analysis = analysisByQuestion.get(questionNumber);
      const questionResult = resultByQuestion.get(questionNumber);
      const discipline = analysis?.discipline || "Sem classificacao";
      const topic = analysis?.topic || analysis?.subtopic || "Sem assunto detalhado";
      const disciplineGroup = disciplines.get(discipline) ?? createContentGroup();
      const topicGroup = disciplineGroup.topics.get(topic) ?? createContentGroup();

      addQuestionToGroup(disciplineGroup, questionResult);
      addQuestionToGroup(topicGroup, questionResult);
      disciplineGroup.topics.set(topic, topicGroup);
      disciplines.set(discipline, disciplineGroup);
    });

    return Array.from(disciplines.entries())
      .map(([discipline, group]) => ({
        discipline,
        ...group,
        coverage: percentage(group.total, bundle.exam.questionCount),
        accuracy: percentage(group.correct, group.graded),
        topics: Array.from(group.topics.entries())
          .map(([topic, topicGroup]) => ({
            topic,
            ...topicGroup,
            coverage: percentage(topicGroup.total, bundle.exam.questionCount),
            shareOfDiscipline: percentage(topicGroup.total, group.total),
            accuracy: percentage(topicGroup.correct, topicGroup.graded)
          }))
          .sort((a, b) => b.total - a.total)
      }))
      .sort((a, b) => b.total - a.total);
  }, [analysisByQuestion, bundle, questionNumbers, resultByQuestion]);

  if (loading) {
    return <div className="py-20 text-center text-slate-600">Carregando relatorio...</div>;
  }

  if (!bundle) {
    return <div className="py-20 text-center text-slate-600">Resultado nao encontrado.</div>;
  }

  const { exam, attempt, result } = bundle;
  const selectedAnalysis = selectedQuestion ? analysisByQuestion.get(selectedQuestion) : undefined;
  const selectedResult = selectedQuestion ? resultByQuestion.get(selectedQuestion) : undefined;
  const selectedContent = parseQuestionContent(selectedAnalysis?.textContent ?? "");

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary">Resultado da prova</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">{exam.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {attempt ? new Date(attempt.finishedAt ?? attempt.startedAt).toLocaleDateString("pt-BR") : "Sem tentativa"}
            {attempt?.elapsedSeconds ? ` · Duracao ${Math.floor(attempt.elapsedSeconds / 60)} min` : ""}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="secondary" onClick={() => router.push("/dashboard")}>Voltar para inicio</Button>
          <Button onClick={() => router.push(`/exams/${exam.id}/review`)}>
            <RotateCcw className="mr-2 h-4 w-4" /> Revisar no PDF
          </Button>
        </div>
      </div>

      <section className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <Card className="flex min-h-64 flex-col items-center justify-center p-6">
          <div className="relative flex h-52 w-52 items-center justify-center rounded-full" style={{ background: `conic-gradient(#16a34a ${result.scorePercentage * 3.6}deg, #e4e1ed 0deg)` }}>
            <div className="flex h-40 w-40 flex-col items-center justify-center rounded-full bg-surface">
              <strong className="text-4xl font-bold">{Math.round(result.scorePercentage)}%</strong>
              <span className="text-sm text-slate-600">Acerto</span>
            </div>
          </div>
          <strong className="mt-6 text-lg">{result.correctCount}/{exam.questionCount} questoes</strong>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <ResultMetric icon={<CheckCircle2 className="h-6 w-6 text-success" />} label="Acertos" value={result.correctCount} />
          <ResultMetric icon={<XCircle className="h-6 w-6 text-danger" />} label="Erros" value={result.incorrectCount} />
          <ResultMetric icon={<Circle className="h-6 w-6 text-slate-600" />} label="Em branco" value={result.blankCount} />
          <ResultMetric icon={<TriangleAlert className="h-6 w-6 text-warning" />} label="Anuladas" value={result.cancelledCount} />
        </div>
      </section>

      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-2 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold">Mapa de questoes</h2>
            <p className="mt-1 text-sm text-slate-600">Selecione uma questao para ver enunciado, alternativas, gabarito e conteudo.</p>
          </div>
          <span className="text-sm font-medium text-slate-600">{questionNumbers.length} questoes disponiveis</span>
        </div>
        <div className="mt-5 grid grid-cols-5 gap-2 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-[repeat(15,minmax(0,1fr))]">
          {questionNumbers.map((questionNumber) => {
            const questionResult = resultByQuestion.get(questionNumber);
            const isSelected = selectedQuestion === questionNumber;
            return (
              <button
                key={questionNumber}
                type="button"
                onClick={() => setSelectedQuestion(questionNumber)}
                className={cn(
                  "h-11 rounded-md border text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  resultTone(questionResult),
                  isSelected && "ring-2 ring-primary ring-offset-2"
                )}
                aria-pressed={isSelected}
                aria-label={`Ver detalhes da questao ${questionNumber}`}
              >
                {questionNumber}
              </button>
            );
          })}
        </div>
      </Card>

      {selectedQuestion ? (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-2 border-b border-border bg-surface-muted px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">{selectedQuestion}</span>
              <div>
                <h2 className="text-lg font-bold">Detalhe da questao</h2>
                <p className="text-sm text-slate-600">{resultLabel(selectedResult)}</p>
              </div>
            </div>
            {classifying ? <span className="text-sm font-medium text-primary">Classificando conteudos...</span> : null}
          </div>
          <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_290px] lg:p-6">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-600">Enunciado</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-900 sm:text-base">
                {selectedContent.stem || "O texto desta questao nao ficou disponivel na importacao."}
              </p>
              {selectedContent.options.length ? (
                <ol className="mt-5 space-y-3">
                  {selectedContent.options.map((option) => (
                    <li key={option.label} className="flex gap-3 rounded-md border border-border p-3 text-sm leading-6">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/5 font-bold text-primary">{option.label}</span>
                      <span>{option.text}</span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
            <aside className="space-y-4 border-t border-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
              <QuestionFact label="Sua resposta" value={selectedResult?.userAnswer ?? "Em branco"} />
              <QuestionFact label="Gabarito oficial" value={selectedResult?.correctAnswer ?? "Ainda nao identificado"} />
              <QuestionFact label="Resultado" value={resultLabel(selectedResult)} />
              <div className="border-t border-border pt-4">
                <p className="text-sm font-semibold text-slate-600">Conteudo</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <ContentTag>{selectedAnalysis?.discipline ?? "Aguardando classificacao"}</ContentTag>
                  {selectedAnalysis?.topic ? <ContentTag>{selectedAnalysis.topic}</ContentTag> : null}
                  {selectedAnalysis?.subtopic ? <ContentTag>{selectedAnalysis.subtopic}</ContentTag> : null}
                </div>
              </div>
            </aside>
          </div>
        </Card>
      ) : null}

      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-3 border-b border-border pb-5">
          <BookOpen className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
          <div>
            <h2 className="text-xl font-bold">Composicao e aproveitamento por materia</h2>
            <p className="mt-1 text-sm text-slate-600">Participacao mostra quanto cada conteudo representou na prova. Aproveitamento considera apenas questoes com gabarito corrigido.</p>
          </div>
        </div>
        {analytics.length ? (
          <div className="mt-5 divide-y divide-border">
            {analytics.map((discipline) => (
              <section key={discipline.discipline} className="py-5 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                  <div className="min-w-52">
                    <h3 className="font-bold text-slate-900">{discipline.discipline}</h3>
                    <p className="mt-1 text-sm text-slate-600">{discipline.total} questoes da prova</p>
                  </div>
                  <div className="grid flex-1 gap-4 sm:grid-cols-2">
                    <ContentProgress label="Participacao na prova" value={discipline.coverage} detail={`${discipline.total} de ${exam.questionCount} questoes`} />
                    <ContentProgress label="Aproveitamento" value={discipline.accuracy} detail={discipline.graded ? `${discipline.correct} acertos, ${discipline.incorrect} erros` : "Aguardando gabarito"} />
                  </div>
                </div>
                <div className="mt-5 grid gap-3 md:grid-cols-2">
                  {discipline.topics.map((topic) => (
                    <div key={topic.topic} className="border-l-2 border-primary/20 pl-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-medium text-slate-900">{topic.topic}</p>
                        <span className="shrink-0 text-sm font-bold text-primary">{topic.shareOfDiscipline}%</span>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">{topic.total} questoes, {topic.coverage}% da prova</p>
                      <p className="mt-2 text-sm font-medium text-slate-900">
                        {topic.graded ? `${topic.accuracy}% de aproveitamento: ${topic.correct} acertos e ${topic.incorrect} erros` : "Aguardando gabarito para calcular desempenho"}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="py-10 text-center text-slate-600">
            <ListChecks className="mx-auto mb-3 h-8 w-8" />
            Os conteudos desta prova ainda nao estao disponiveis.
          </div>
        )}
      </Card>

      <div className="flex justify-start">
        <Button variant="ghost" onClick={() => router.push("/dashboard")}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Voltar para inicio
        </Button>
      </div>
    </div>
  );
}

function ResultMetric({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return (
    <Card className="min-h-36 p-6">
      <div className="flex items-center gap-3 font-semibold">{icon}<span>{label}</span></div>
      <p className="mt-6 text-4xl font-bold">{value}</p>
    </Card>
  );
}

function QuestionFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-sm font-semibold text-slate-600">{label}</p>
      <p className="mt-1 text-lg font-bold text-slate-900">{value}</p>
    </div>
  );
}

function ContentTag({ children }: { children: ReactNode }) {
  return <span className="rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">{children}</span>;
}

function ContentProgress({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-slate-900">{label}</p>
        <strong className="text-lg text-primary">{value}%</strong>
      </div>
      <ProgressBar value={value} className="mt-2" />
      <p className="mt-2 text-xs text-slate-600">{detail}</p>
    </div>
  );
}
