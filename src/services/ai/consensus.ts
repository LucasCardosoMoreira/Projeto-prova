import type { AnswerKeyItem, ExamMetadataDraft } from "@/types/domain";
import type { AIProviderName, QuestionClassification } from "./types";

export interface ProviderAnalysis {
  provider: AIProviderName;
  metadata: ExamMetadataDraft | null;
  answerKeyItems: AnswerKeyItem[] | null;
  questionClassifications: QuestionClassification[] | null;
}

const normalise = (value: string | null | undefined) => value?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase() || "";

function chooseMetadata(analyses: ProviderAnalysis[], fallbackQuestionCount: number): ExamMetadataDraft | null {
  const available = analyses.map((analysis) => analysis.metadata).filter((value): value is ExamMetadataDraft => Boolean(value));
  if (!available.length) return null;

  const best = [...available].sort((a, b) => (b.metadataConfidence || 0) - (a.metadataConfidence || 0))[0];
  const pick = <K extends keyof ExamMetadataDraft>(field: K): ExamMetadataDraft[K] => {
    const values = available.map((value) => value[field]).filter((value) => value !== null && value !== undefined);
    const agreement = values.find((value) => values.filter((candidate) => normalise(String(candidate)) === normalise(String(value))).length > 1);
    return (agreement ?? best[field]) as ExamMetadataDraft[K];
  };

  return {
    ...best,
    title: pick("title"),
    organization: pick("organization"),
    contestName: pick("contestName"),
    positionName: pick("positionName"),
    year: pick("year"),
    boardName: pick("boardName"),
    questionCount: pick("questionCount") || fallbackQuestionCount,
    discursiveQuestionCount: pick("discursiveQuestionCount") ?? 0,
    versionName: pick("versionName"),
    versionCode: pick("versionCode"),
    metadataConfidence: available.length > 1 ? Math.min(0.99, Math.max(...available.map((value) => value.metadataConfidence || 0)) + 0.05) : best.metadataConfidence,
    versionConfidence: pick("versionConfidence"),
    answerKeyConfidence: pick("answerKeyConfidence")
  };
}

function mergeAnswerKeys(analyses: ProviderAnalysis[]): AnswerKeyItem[] {
  const items = analyses.flatMap((analysis) => analysis.answerKeyItems || []);
  const byQuestion = new Map<number, AnswerKeyItem[]>();
  for (const item of items) byQuestion.set(item.questionNumber, [...(byQuestion.get(item.questionNumber) || []), item]);

  return [...byQuestion.entries()].sort(([a], [b]) => a - b).map(([, candidates]) => {
    // Uma IA sem evidência não deve apagar uma resposta que a outra conseguiu ler.
    const evidenced = candidates.filter((item) => item.status !== "unknown" && (item.status === "cancelled" || Boolean(item.correctAnswer)));
    if (!evidenced.length) return candidates[0];

    const unique = new Set(evidenced.map((item) => `${item.status}:${normalise(item.correctAnswer)}`));
    if (unique.size === 1) return evidenced[0];

    const first = evidenced[0];
    return { ...first, correctAnswer: null, status: "unknown" as const };
  });
}

function mergeClassifications(analyses: ProviderAnalysis[]): QuestionClassification[] {
  const byQuestion = new Map<number, QuestionClassification[]>();
  for (const item of analyses.flatMap((analysis) => analysis.questionClassifications || [])) {
    byQuestion.set(item.questionNumber, [...(byQuestion.get(item.questionNumber) || []), item]);
  }
  return [...byQuestion.entries()].sort(([a], [b]) => a - b).map(([, candidates]) => {
    const sorted = [...candidates].sort((a, b) => b.confidence - a.confidence);
    const top = sorted[0];
    const matching = sorted.filter((item) => normalise(item.discipline) === normalise(top.discipline) && normalise(item.topic) === normalise(top.topic) && normalise(item.subtopic) === normalise(top.subtopic));
    return matching.length > 1 ? { ...top, confidence: Math.min(0.99, top.confidence + 0.05) } : top;
  });
}

export function createConsensus(analyses: ProviderAnalysis[], fallbackQuestionCount: number) {
  return {
    metadata: chooseMetadata(analyses, fallbackQuestionCount),
    answerKeyItems: mergeAnswerKeys(analyses),
    questionClassifications: mergeClassifications(analyses)
  };
}
