import type { DetectionResult } from "./exam-detector";
import type { ExtractedAnswerKey } from "./answer-key-extractor";
import type { ExtractedQuestion } from "./question-extractor";

export type DeterministicCountSource =
  | "exam_and_answer_key"
  | "answer_key"
  | "exam_questions"
  | "declared_metadata";

export interface DeterministicImportValidation {
  status: "verified" | "warning" | "blocked";
  canProceed: boolean;
  questionCount: number;
  countSource: DeterministicCountSource;
  mappedQuestionCount: number;
  resolvedAnswerCount: number;
  questionCoverage: number;
  answerKeyCoverage: number;
  missingQuestionNumbers: number[];
  missingAnswerNumbers: number[];
  warnings: string[];
}

export function reconcileObjectiveQuestionCount(input: {
  detection: DetectionResult;
  extractedKey: ExtractedAnswerKey;
  extractedQuestions: ExtractedQuestion[];
}) {
  const detectedCount = normalizeCount(input.detection.metadata.questionCount);
  const questionNumbers = uniqueNumbers(input.extractedQuestions.map((question) => question.number));
  const highestMappedQuestion = questionNumbers.at(-1) ?? 0;
  const mappedSequenceCoverage = highestMappedQuestion > 0
    ? questionNumbers.length / highestMappedQuestion
    : 0;
  const highestKeyQuestion = normalizeCount(input.extractedKey.highestQuestionNumber);
  const strongKeyCount = highestKeyQuestion >= 5 && input.extractedKey.sequenceCoverage >= 0.7
    ? highestKeyQuestion
    : 0;
  const strongMappedCount = highestMappedQuestion >= 5 && mappedSequenceCoverage >= 0.65
    ? highestMappedQuestion
    : 0;
  const strongDeclaredCount = input.detection.confidence.questions >= 0.85 ? detectedCount : 0;
  const strongestCount = Math.max(strongKeyCount, strongMappedCount, strongDeclaredCount);
  const questionCount = strongestCount || detectedCount || 1;

  let countSource: DeterministicCountSource = "declared_metadata";
  if (strongKeyCount === questionCount && strongMappedCount === questionCount) {
    countSource = "exam_and_answer_key";
  } else if (strongKeyCount === questionCount) {
    countSource = "answer_key";
  } else if (strongMappedCount === questionCount) {
    countSource = "exam_questions";
  }

  return {
    questionCount,
    countSource,
    confidence: countSource === "exam_and_answer_key" ? 1 : countSource === "declared_metadata" ? input.detection.confidence.questions : 0.94
  };
}

export function validateDeterministicImport(input: {
  questionCount: number;
  countSource: DeterministicCountSource;
  extractedKey: ExtractedAnswerKey;
  extractedQuestions: ExtractedQuestion[];
  nativeTextReliable: boolean;
}): DeterministicImportValidation {
  const expectedNumbers = Array.from({ length: input.questionCount }, (_, index) => index + 1);
  const mappedNumbers = new Set(
    input.extractedQuestions
      .map((question) => question.number)
      .filter((number) => number >= 1 && number <= input.questionCount)
  );
  const resolvedNumbers = new Set(
    input.extractedKey.items
      .filter((item) => item.questionNumber <= input.questionCount && item.status !== "unknown")
      .map((item) => item.questionNumber)
  );
  const missingQuestionNumbers = expectedNumbers.filter((number) => !mappedNumbers.has(number));
  const missingAnswerNumbers = expectedNumbers.filter((number) => !resolvedNumbers.has(number));
  const questionCoverage = mappedNumbers.size / input.questionCount;
  const answerKeyCoverage = resolvedNumbers.size / input.questionCount;
  const warnings: string[] = [];

  if (!input.nativeTextReliable) {
    warnings.push("O PDF da prova não possui camada textual confiável e precisa de OCR.");
  }
  if (missingQuestionNumbers.length) {
    warnings.push(`${missingQuestionNumbers.length} enunciado(s) ainda não foram separados com segurança.`);
  }
  if (missingAnswerNumbers.length) {
    warnings.push(`${missingAnswerNumbers.length} resposta(s) do gabarito ainda não foram vinculadas.`);
  }

  const blocked = !input.nativeTextReliable || questionCoverage < 0.7 || answerKeyCoverage < 0.7;
  const verified = questionCoverage === 1 && answerKeyCoverage === 1;

  return {
    status: blocked ? "blocked" : verified ? "verified" : "warning",
    canProceed: !blocked,
    questionCount: input.questionCount,
    countSource: input.countSource,
    mappedQuestionCount: mappedNumbers.size,
    resolvedAnswerCount: resolvedNumbers.size,
    questionCoverage: roundCoverage(questionCoverage),
    answerKeyCoverage: roundCoverage(answerKeyCoverage),
    missingQuestionNumbers,
    missingAnswerNumbers,
    warnings
  };
}

function uniqueNumbers(numbers: number[]) {
  return [...new Set(numbers.filter((number) => Number.isInteger(number) && number >= 1 && number <= 300))]
    .sort((a, b) => a - b);
}

function normalizeCount(value: number) {
  return Math.max(0, Math.min(300, Math.round(value || 0)));
}

function roundCoverage(value: number) {
  return Math.round(value * 100) / 100;
}
