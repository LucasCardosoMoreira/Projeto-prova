import type { ExtractedPdfDocument } from "./pdf-extractor";

export interface ExtractedQuestion {
  number: number;
  pageStart: number;
  pageEnd: number;
  text: string;
}

// Alguns PDFs têm o mapa de fontes incompleto e PDF.js devolve "QUEST�O".
// O caractere de substituição é tratado como um acento desconhecido, não como
// ausência de marcador da questão.
const QUESTION_MARKER = /(?:^|\n)\s*[\u25ac\u25a0\u25a1\-\u2013\u2014]*\s*(?:quest(?:[aã\uFFFD])o|q\.)\s*(\d{1,3})\s*(?:[-.:\u25ac\u25a0\u25a1]|\u2013)*/gim;
const CEBRASPE_ITEM_MARKER = /(?:^|\n)\s*(\d{1,3})\s+(?=[A-Z\u00C0-\u00DC])/gm;
const NUMBERED_QUESTION_MARKER = /(?:^|\n)[ \t]*(\d{1,3})(?:[ \t]*[.)\-:\u2013][ \t]+|[ \t]+(?=[A-Z\u00C0-\u00DC])|[ \t]*(?=\n))/gm;
const PAGE_SEPARATOR = "\n\f\n";

function collectOptionMarkers(source: string) {
  return Array.from(source.matchAll(/(?:^|\n|[ \t])\(?([A-E])\)[ \t]+/gi)).map((match) => match[1].toUpperCase());
}

function stopAtCompletedObjectivePage(source: string) {
  const pageEnd = source.indexOf("\f");
  if (pageEnd < 0) return source;
  const firstPage = source.slice(0, pageEnd);
  return new Set(collectOptionMarkers(firstPage)).size >= 3 ? firstPage : source;
}

export function findNumberedObjectiveQuestionMarkers(source: string, maxQuestionNumber = 300) {
  const candidates = Array.from(source.matchAll(NUMBERED_QUESTION_MARKER)).map((match) => ({
    number: Number(match[1]),
    start: match.index ?? 0
  }));

  const valid = candidates.filter((candidate, index) => {
    if (candidate.number < 1 || candidate.number > maxQuestionNumber) return false;
    const nextSequential = candidates.slice(index + 1).find((item) => item.number === candidate.number + 1);
    const end = nextSequential?.start ?? source.length;
    const block = stopAtCompletedObjectivePage(source.slice(candidate.start, end));
    const optionMarkers = collectOptionMarkers(block);
    const optionLabels = new Set(optionMarkers);
    return optionLabels.size >= 3 && optionMarkers.length <= 6 && block.trim().length >= 80;
  });

  const bestByNumber = new Map<number, { number: number; start: number }>();
  for (const candidate of valid) {
    if (!bestByNumber.has(candidate.number)) bestByNumber.set(candidate.number, candidate);
  }
  return [...bestByNumber.values()].sort((a, b) => a.start - b.start);
}

/**
 * Separa o texto nativo da prova em blocos de questao sem renderizar o gabarito
 * ou qualquer resposta para a interface de importacao.
 */
export function extractQuestionsFromPdf(document: ExtractedPdfDocument, expectedCount: number): ExtractedQuestion[] {
  const matches: Array<{ number: number; start: number; pageStart: number }> = [];
  let source = "";
  const pageOffsets: Array<{ pageNumber: number; start: number; end: number }> = [];

  for (const page of document.pages) {
    const start = source.length;
    source += `${page.text}${PAGE_SEPARATOR}`;
    pageOffsets.push({ pageNumber: page.pageNumber, start, end: source.length });
  }

  const isCebraspe = /\b(cebraspe|cespe)\b/i.test(source) || (/\b(julgue|certo|errado)\b/i.test(source) && /\bitem/i.test(source));
  const marker = isCebraspe ? CEBRASPE_ITEM_MARKER : QUESTION_MARKER;

  for (const match of source.matchAll(marker)) {
    const number = Number(match[1]);
    if (!Number.isInteger(number) || number < 1 || number > expectedCount || matches.some((item) => item.number === number)) continue;
    const pageStart = pageOffsets.find((page) => (match.index ?? 0) >= page.start && (match.index ?? 0) < page.end)?.pageNumber;
    if (pageStart) matches.push({ number, start: match.index ?? 0, pageStart });
  }

  if (!isCebraspe) {
    for (const markerMatch of findNumberedObjectiveQuestionMarkers(source, expectedCount)) {
      if (matches.some((item) => item.number === markerMatch.number)) continue;
      const pageStart = pageOffsets.find((page) => markerMatch.start >= page.start && markerMatch.start < page.end)?.pageNumber;
      if (pageStart) matches.push({ ...markerMatch, pageStart });
    }
  }

  return matches
    .sort((a, b) => a.start - b.start)
    .map((match, index) => {
      const end = matches[index + 1]?.start ?? source.length;
      const pageEnd = pageOffsets.find((page) => end > page.start && end <= page.end)?.pageNumber ?? document.pages.at(-1)?.pageNumber ?? match.pageStart;
      const questionText = stopAtCompletedObjectivePage(source.slice(match.start, end));
      return {
        number: match.number,
        pageStart: match.pageStart,
        pageEnd,
        text: questionText
          .replace(/\f/g, "\n")
          .replace(/[ \t]+/g, " ")
          .replace(/ *\n */g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
      };
    })
    .filter((question) => question.text.length > 20);
}
