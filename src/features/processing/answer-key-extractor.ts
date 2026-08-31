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

  // Mapa de questão -> resposta encontrada
  const answers = new Map<number, { answer: AnswerOption | null; status: "valid" | "cancelled" | "changed" }>();

  // 1. Procurar padrões tabulares e textuais:
  // "01 - A", "1. C", "01. C", "1 C", "1: A", "01: B"
  // "01 - ANULADA", "01 - ANULADO", "1 - NULA", "1 - *"
  const lines = text.split("\n");

  for (const line of lines) {
    // Regex para padrão com hífen, ponto, dois pontos ou espaço:
    // Ex: "01 - A", "1 . B", "12 : C", "05 D", "QUESTAO 1 - A", "Q1: C"
    const matches = Array.from(
      line.matchAll(/(?:QUEST[ÃA]O\s+|Q\s*)?(\d{1,3})\s*[\.\:\-\–\s]\s*([A-Ea-e]|ANULAD[AO]|NUL[AO]|CANCELAD[AO]|\*|X|\#)\b/gi)
    );

    for (const match of matches) {
      const num = Number(match[1]);
      const rawAns = match[2].trim().toUpperCase();

      if (num > 0 && num <= Math.max(expectedQuestionCount, 240)) {
        if (/ANULAD|NUL|CANCELAD|\*|X|\#/i.test(rawAns)) {
          answers.set(num, { answer: null, status: "cancelled" });
        } else if (["A", "B", "C", "D", "E"].includes(rawAns)) {
          answers.set(num, { answer: rawAns as AnswerOption, status: "valid" });
        }
      }
    }
  }

  // 2. Se a abordagem por linha não pegou tudo (ex: tabela compacta "1 A 2 B 3 C 4 D ...")
  if (answers.size < expectedQuestionCount * 0.5) {
    const compactMatches = Array.from(
      text.matchAll(/\b(\d{1,3})\s+([A-E])\b/g)
    );

    for (const match of compactMatches) {
      const num = Number(match[1]);
      const ans = match[2].toUpperCase();

      if (num > 0 && num <= expectedQuestionCount && !answers.has(num)) {
        answers.set(num, { answer: ans as AnswerOption, status: "valid" });
      }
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
