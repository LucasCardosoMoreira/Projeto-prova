import type { AnswerKeyItem, AnswerOption } from "@/types/domain";
import type { ExtractedPdfDocument } from "./pdf-extractor";

export interface ExtractedAnswerKey {
  items: AnswerKeyItem[];
  detectedTotal: number;
  confidence: number;
  versionsDetected: string[];
}

/**
 * Extrai e estrutura as respostas do PDF oficial do gabarito.
 */
export function extractAnswerKeyFromPdf(
  answerKeyDoc: ExtractedPdfDocument,
  expectedQuestionCount: number,
  selectedVersionCode?: string | null
): ExtractedAnswerKey {
  const text = answerKeyDoc.fullText;

  const answers = new Map<number, { answer: AnswerOption | null; status: "valid" | "cancelled" | "changed" }>();
  const maxQuestionNumber = Math.max(expectedQuestionCount, 240);
  const addAnswer = (rawQuestion: string, rawAnswer: string) => {
    const questionNumber = Number(rawQuestion);
    const parsed = parseAnswer(rawAnswer);

    if (!parsed || questionNumber < 1 || questionNumber > maxQuestionNumber) return;
    if (!answers.has(questionNumber) || parsed.status === "cancelled") {
      answers.set(questionNumber, parsed);
    }
  };

  // 1. Procurar padrões tabulares e textuais:
  // "01 - A", "1. C", "01. C", "1 C", "1: A", "01: B"
  // "01 - ANULADA", "01 - ANULADO", "1 - NULA", "1 - *"
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  for (const line of lines) {
    const matches = Array.from(
      line.matchAll(/(?:QUEST(?:[ÃA\uFFFD])O\s*|Q\s*)?0?(\d{1,3})\s*(?:[\.\:\-\–\—\)]+\s*|\s+)([A-EVF]\*?|CERTO|ERRADO|VERDADEIRO|FALSO|ANULAD[AO]?|NUL[AO]?|CANCELAD[AO]?|X|\#)/gi)
    );

    for (const match of matches) {
      addAnswer(match[1], match[2]);
    }
  }

  // 2. Tabelas em duas linhas: "1 2 3 4" seguida de "A B C D".
  for (let index = 0; index < lines.length; index++) {
    const numbers = numberRow(lines[index]);
    if (numbers.length < 2) continue;

    for (let answerLine = index + 1; answerLine <= Math.min(index + 3, lines.length - 1); answerLine++) {
      const values = answerRow(lines[answerLine]);
      if (values.length < 2 || Math.abs(numbers.length - values.length) > 1) continue;

      numbers.slice(0, values.length).forEach((questionNumber, answerIndex) => addAnswer(questionNumber, values[answerIndex]));
      break;
    }
  }

  // 3. Montar a lista completa de questões de 1 até expectedQuestionCount
  const totalCount = Math.max(expectedQuestionCount, answers.size, 1);
  const now = new Date().toISOString();

  const items: AnswerKeyItem[] = Array.from({ length: totalCount }, (_, index) => {
    const questionNumber = index + 1;
    const found = answers.get(questionNumber);

    if (found) {
      return {
        id: crypto.randomUUID(),
        answerKeyId: "",
        questionNumber,
        correctAnswer: found.answer,
        status: found.status,
        createdAt: now
      };
    }

    return {
      id: crypto.randomUUID(),
      answerKeyId: "",
      questionNumber,
      correctAnswer: null,
      status: "unknown",
      createdAt: now
    };
  });

  const filledCount = items.filter((i) => i.status !== "unknown").length;
  const confidence = totalCount > 0 ? Math.min(1, Math.round((filledCount / totalCount) * 100) / 100) : 0;

  return {
    items,
    detectedTotal: totalCount,
    confidence,
    versionsDetected: ["Tipo A", "Tipo B", "Tipo C", "Tipo D"]
  };
}

function parseAnswer(rawValue: string): { answer: AnswerOption | null; status: "valid" | "cancelled" | "changed" } | null {
  const value = rawValue.trim().toUpperCase();
  if (/ANULAD|NUL|CANCELAD|X|\#/.test(value)) return { answer: null, status: "cancelled" };
  if (value === "CERTO") return { answer: "C", status: "valid" };
  if (value === "ERRADO") return { answer: "E", status: "valid" };
  if (value === "VERDADEIRO") return { answer: "V", status: "valid" };
  if (value === "FALSO") return { answer: "F", status: "valid" };
  const changed = value.endsWith("*");
  const option = value.replace(/\*$/, "");
  if (["A", "B", "C", "D", "E", "V", "F"].includes(option)) {
    return { answer: option as AnswerOption, status: changed ? "changed" : "valid" };
  }
  return null;
}

function numberRow(line: string) {
  if (/[A-ZÀ-Ú]/i.test(line.replace(/\b\d{1,3}\b/g, ""))) return [];
  return line.match(/\b\d{1,3}\b/g) ?? [];
}

function answerRow(line: string) {
  const values = Array.from(line.matchAll(/\b([A-EVF]\*?|X|CERTO|ERRADO|VERDADEIRO|FALSO|ANULAD[AO]?|NUL[AO]?|CANCELAD[AO]?)(?=\s|$)/gi))
    .map((match) => match[1]);
  return values.filter((value) => Boolean(parseAnswer(value)));
}
