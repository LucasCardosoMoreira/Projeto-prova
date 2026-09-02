import type { AnswerKeyItem, AnswerOption } from "@/types/domain";
import type { ExtractedPdfDocument } from "./pdf-extractor";

export interface ExtractedAnswerKey {
  items: AnswerKeyItem[];
  detectedTotal: number;
  highestQuestionNumber: number;
  resolvedCount: number;
  sequenceCoverage: number;
  confidence: number;
  versionsDetected: string[];
}

/**
 * Extrai e estrutura as respostas do PDF oficial do gabarito.
 */
export function extractAnswerKeyFromPdf(
  answerKeyDoc: ExtractedPdfDocument,
  expectedQuestionCount: number,
  selectedVersionCode?: string | null,
  hardQuestionLimit = 240
): ExtractedAnswerKey {
  const text = answerKeyDoc.fullText;
  const scopedText = isolateAnswerKeyVersion(text, selectedVersionCode);

  const answers = new Map<number, { answer: AnswerOption | null; status: "valid" | "cancelled" | "changed" }>();
  const maxQuestionNumber = Math.max(1, Math.min(300, hardQuestionLimit));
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
  const lines = scopedText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  for (const line of lines) {
    const matches = Array.from(
      line.matchAll(/(?:QUEST(?:[ÃA\uFFFD])O\s*|Q\s*)?0?(\d{1,3})\s*(?:[\.\:\-\–\—\)]+\s*|\s+)(\*?[A-EVF]\*?|CERTO|ERRADO|VERDADEIRO|FALSO|ANULAD[AO]?|NUL[AO]?|CANCELAD[AO]?|X|\#|\*)/gi)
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

  // 3. Listas verticais: a FGV, por exemplo, pode extrair como "1" em uma
  // linha e "E" na seguinte. O pareamento só aceita linhas inteiramente
  // numéricas e respostas isoladas para não confundir cabeçalhos com questões.
  for (let index = 0; index < lines.length - 1; index++) {
    const questionMatch = lines[index].match(/^0?(\d{1,3})$/);
    const answerMatch = lines[index + 1].match(/^(\*?[A-EVF]\*?|CERTO|ERRADO|VERDADEIRO|FALSO|ANULAD[AO]?|NUL[AO]?|CANCELAD[AO]?|X|\#|\*)$/i);
    if (questionMatch && answerMatch) addAnswer(questionMatch[1], answerMatch[1]);
  }

  // 4. Montar a lista completa até o maior número realmente encontrado.
  // answers.size não representa a última questão quando existem lacunas.
  const highestQuestionNumber = answers.size ? Math.max(...answers.keys()) : 0;
  const totalCount = Math.min(
    maxQuestionNumber,
    Math.max(expectedQuestionCount, highestQuestionNumber, 1)
  );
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

  const resolvedCount = items.filter((i) => i.status !== "unknown").length;
  const sequenceCoverage = highestQuestionNumber > 0
    ? answers.size / highestQuestionNumber
    : 0;
  const confidence = totalCount > 0 ? Math.min(1, Math.round((resolvedCount / totalCount) * 100) / 100) : 0;

  return {
    items,
    detectedTotal: totalCount,
    highestQuestionNumber,
    resolvedCount,
    sequenceCoverage: Math.round(sequenceCoverage * 100) / 100,
    confidence,
    versionsDetected: detectVersionLabels(text)
  };
}

function parseAnswer(rawValue: string): { answer: AnswerOption | null; status: "valid" | "cancelled" | "changed" } | null {
  const value = rawValue.trim().toUpperCase();
  if (value === "*" || /ANULAD|NUL|CANCELAD|X|\#/.test(value)) return { answer: null, status: "cancelled" };
  if (value === "CERTO") return { answer: "C", status: "valid" };
  if (value === "ERRADO") return { answer: "E", status: "valid" };
  if (value === "VERDADEIRO") return { answer: "V", status: "valid" };
  if (value === "FALSO") return { answer: "F", status: "valid" };
  const changed = value.includes("*");
  const option = value.replace(/\*/g, "");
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
  const values = Array.from(line.matchAll(/(?:^|\s)(\*?[A-EVF]\*?|X|\#|\*|CERTO|ERRADO|VERDADEIRO|FALSO|ANULAD[AO]?|NUL[AO]?|CANCELAD[AO]?)(?=\s|$)/gi))
    .map((match) => match[1]);
  return values.filter((value) => Boolean(parseAnswer(value)));
}

function isolateAnswerKeyVersion(text: string, selectedVersionCode?: string | null) {
  const selected = normaliseVersionCode(selectedVersionCode);
  if (!selected) return text;

  const markers = Array.from(
    text.matchAll(/(?:^|\n)([^\n]{0,180}?\b(?:PROVA|VERS(?:[AÃ\uFFFD])?O|TIPO|CADERNO)\s*:?\s*([A-D]|0?[1-4])\b[^\n]*|[^\n]{0,180}?\s-\s*([1-4])\s-\s*(?:TURNO|MANH[ÃA\uFFFD]|TARDE|NOITE)[^\n]*)/gim)
  ).map((match) => ({
    start: match.index ?? 0,
    code: normaliseVersionCode(match[2] || match[3])
  }));

  const selectedIndex = markers.findIndex((marker) => marker.code === selected);
  if (selectedIndex === -1) return text;

  const start = markers[selectedIndex].start;
  const end = markers.slice(selectedIndex + 1).find((marker) => marker.start > start)?.start ?? text.length;
  return text.slice(start, end);
}

function detectVersionLabels(text: string) {
  const labels = new Set<string>();
  for (const match of text.matchAll(/\b(?:PROVA|VERS(?:[AÃ\uFFFD])?O|TIPO|CADERNO)\s*:?\s*([A-D]|0?[1-4])\b/gi)) {
    const code = normaliseVersionCode(match[1]);
    if (code) labels.add(`Tipo ${code}`);
  }
  return labels.size ? [...labels] : ["Tipo A", "Tipo B", "Tipo C", "Tipo D"];
}

function normaliseVersionCode(value?: string | null) {
  const code = value?.trim().toUpperCase().replace(/^TIPO\s+/, "").replace(/^PROVA\s*:?\s*/, "");
  if (!code) return null;
  if (code === "1" || code === "01" || code === "A") return "A";
  if (code === "2" || code === "02" || code === "B") return "B";
  if (code === "3" || code === "03" || code === "C") return "C";
  if (code === "4" || code === "04" || code === "D") return "D";
  return code;
}
