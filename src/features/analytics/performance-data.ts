import type {
  OfflineExam,
  OfflineExamResult,
  OfflineQuestionAnalysis,
  OfflineQuestionResult,
  PerformanceDataset
} from "@/features/offline/local-db";
import type { QuestionResultStatus } from "@/types/domain";

export type PerformanceRange = "30d" | "90d" | "all";

export interface PerformanceTopic {
  id: string;
  label: string;
  disciplineId: string;
  disciplineLabel: string;
  total: number;
  correct: number;
  incorrect: number;
  blank: number;
  cancelled: number;
  graded: number;
  accuracy: number;
}

export interface PerformanceHistoryItem {
  resultId: string;
  examId: string;
  examTitle: string;
  date: string;
  score: number;
  total: number;
  correct: number;
  incorrect: number;
  blank: number;
  cancelled: number;
}

export interface PerformanceQuestionItem {
  id: string;
  examId: string;
  examTitle: string;
  resultId: string;
  questionNumber: number;
  date: string;
  disciplineId: string;
  disciplineLabel: string;
  topicLabel: string;
  result: QuestionResultStatus;
  userAnswer: string | null;
  correctAnswer: string | null;
}

export interface PerformanceDiscipline {
  id: string;
  label: string;
  total: number;
  correct: number;
  incorrect: number;
  blank: number;
  cancelled: number;
  graded: number;
  accuracy: number;
  participation: number;
  topics: PerformanceTopic[];
  history: PerformanceHistoryItem[];
  questions: PerformanceQuestionItem[];
}

export interface PerformanceViewModel {
  range: PerformanceRange;
  exams: number;
  total: number;
  correct: number;
  incorrect: number;
  blank: number;
  cancelled: number;
  graded: number;
  accuracy: number;
  trend: number | null;
  classified: number;
  classificationCoverage: number;
  history: PerformanceHistoryItem[];
  disciplines: PerformanceDiscipline[];
  priorities: PerformanceTopic[];
}

interface MutableAggregate {
  total: number;
  correct: number;
  incorrect: number;
  blank: number;
  cancelled: number;
}

interface MutableDiscipline extends MutableAggregate {
  id: string;
  label: string;
  topics: Map<string, MutableAggregate & { id: string; label: string }>;
  questions: PerformanceQuestionItem[];
}

const EMPTY_AGGREGATE: MutableAggregate = {
  total: 0,
  correct: 0,
  incorrect: 0,
  blank: 0,
  cancelled: 0
};

export function toPerformanceId(value: string) {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || "sem-classificacao";
}

export function buildPerformanceView(
  dataset: PerformanceDataset,
  range: PerformanceRange = "all",
  now = new Date()
): PerformanceViewModel {
  const cutoff = getCutoff(range, now);
  const results = dataset.results.filter((result) => !cutoff || new Date(result.createdAt) >= cutoff);
  const resultIds = new Set(results.map((result) => result.id));
  const questionResults = dataset.questionResults.filter((result) => resultIds.has(result.examResultId));
  const examsById = new Map(dataset.exams.map((exam) => [exam.id, exam]));
  const resultsById = new Map(results.map((result) => [result.id, result]));
  const analysesByQuestion = buildAnalysisIndex(dataset.questionAnalyses);

  const totals = questionResults.reduce<MutableAggregate>((aggregate, result) => {
    addResult(aggregate, result.result);
    return aggregate;
  }, { ...EMPTY_AGGREGATE });

  const history = results.map((result) => toHistoryItem(result, examsById.get(result.examId)));
  const disciplineMap = new Map<string, MutableDiscipline>();
  let classified = 0;

  for (const questionResult of questionResults) {
    const result = resultsById.get(questionResult.examResultId);
    if (!result) continue;

    const exam = examsById.get(result.examId);
    const analysis = analysesByQuestion.get(`${result.examId}:${questionResult.questionNumber}`);
    const disciplineLabel = cleanClassification(analysis?.discipline, "Sem classificação");
    const topicLabel = cleanClassification(analysis?.topic, "Sem assunto detalhado");
    const disciplineId = toPerformanceId(disciplineLabel);
    const topicId = toPerformanceId(topicLabel);

    if (analysis?.discipline?.trim()) classified += 1;

    const discipline: MutableDiscipline = disciplineMap.get(disciplineId) ?? {
      ...EMPTY_AGGREGATE,
      id: disciplineId,
      label: disciplineLabel,
      topics: new Map(),
      questions: []
    };
    addResult(discipline, questionResult.result);

    const topic = discipline.topics.get(topicId) ?? {
      ...EMPTY_AGGREGATE,
      id: topicId,
      label: topicLabel
    };
    addResult(topic, questionResult.result);
    discipline.topics.set(topicId, topic);

    discipline.questions.push({
      id: questionResult.id,
      examId: result.examId,
      examTitle: exam?.title ?? "Prova sem título",
      resultId: result.id,
      questionNumber: questionResult.questionNumber,
      date: result.createdAt,
      disciplineId,
      disciplineLabel,
      topicLabel,
      result: questionResult.result,
      userAnswer: questionResult.userAnswer,
      correctAnswer: questionResult.correctAnswer
    });
    disciplineMap.set(disciplineId, discipline);
  }

  const disciplines = [...disciplineMap.values()]
    .map((discipline) => finalizeDiscipline(discipline, totals.total, results, examsById))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "pt-BR"));
  const priorities = disciplines
    .flatMap((discipline) => discipline.topics)
    .filter((topic) => topic.graded > 0 && topic.disciplineId !== "sem-classificacao")
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)
    .slice(0, 6);
  const graded = totals.correct + totals.incorrect + totals.blank;
  const accuracy = percentage(totals.correct, graded);
  const last = history.at(-1);
  const previous = history.at(-2);

  return {
    range,
    exams: results.length,
    ...totals,
    graded,
    accuracy,
    trend: last && previous ? Math.round(last.score - previous.score) : null,
    classified,
    classificationCoverage: percentage(classified, questionResults.length),
    history,
    disciplines,
    priorities
  };
}

function getCutoff(range: PerformanceRange, now: Date) {
  if (range === "all") return null;
  const days = range === "30d" ? 30 : 90;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

function buildAnalysisIndex(analyses: OfflineQuestionAnalysis[]) {
  const index = new Map<string, OfflineQuestionAnalysis>();
  for (const analysis of analyses) {
    index.set(`${analysis.examId}:${analysis.questionNumber}`, analysis);
  }
  return index;
}

function cleanClassification(value: string | null | undefined, fallback: string) {
  const cleaned = value?.replace(/\s+/g, " ").trim();
  return cleaned || fallback;
}

function addResult(aggregate: MutableAggregate, result: QuestionResultStatus) {
  aggregate.total += 1;
  aggregate[result] += 1;
}

function percentage(value: number, total: number) {
  return total > 0 ? Math.round((value / total) * 100) : 0;
}

function toHistoryItem(result: OfflineExamResult, exam?: OfflineExam): PerformanceHistoryItem {
  return {
    resultId: result.id,
    examId: result.examId,
    examTitle: exam?.title ?? "Prova sem título",
    date: result.createdAt,
    score: Math.round(result.scorePercentage),
    total: result.correctCount + result.incorrectCount + result.blankCount + result.cancelledCount,
    correct: result.correctCount,
    incorrect: result.incorrectCount,
    blank: result.blankCount,
    cancelled: result.cancelledCount
  };
}

function finalizeDiscipline(
  discipline: MutableDiscipline,
  allQuestions: number,
  results: OfflineExamResult[],
  examsById: Map<string, OfflineExam>
): PerformanceDiscipline {
  const graded = discipline.correct + discipline.incorrect + discipline.blank;
  const topics = [...discipline.topics.values()]
    .map((topic) => {
      const topicGraded = topic.correct + topic.incorrect + topic.blank;
      return {
        ...topic,
        disciplineId: discipline.id,
        disciplineLabel: discipline.label,
        graded: topicGraded,
        accuracy: percentage(topic.correct, topicGraded)
      };
    })
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "pt-BR"));

  const questionIds = new Set(discipline.questions.map((question) => question.id));
  const history = results.flatMap((result) => {
    const questions = discipline.questions.filter(
      (question) => question.resultId === result.id && questionIds.has(question.id)
    );
    if (!questions.length) return [];
    const aggregate = questions.reduce<MutableAggregate>((value, question) => {
      addResult(value, question.result);
      return value;
    }, { ...EMPTY_AGGREGATE });
    const historyGraded = aggregate.correct + aggregate.incorrect + aggregate.blank;
    return [{
      resultId: result.id,
      examId: result.examId,
      examTitle: examsById.get(result.examId)?.title ?? "Prova sem título",
      date: result.createdAt,
      score: percentage(aggregate.correct, historyGraded),
      ...aggregate
    }];
  });

  return {
    id: discipline.id,
    label: discipline.label,
    total: discipline.total,
    correct: discipline.correct,
    incorrect: discipline.incorrect,
    blank: discipline.blank,
    cancelled: discipline.cancelled,
    graded,
    accuracy: percentage(discipline.correct, graded),
    participation: percentage(discipline.total, allQuestions),
    topics,
    history,
    questions: discipline.questions.sort((a, b) => b.date.localeCompare(a.date) || a.questionNumber - b.questionNumber)
  };
}
