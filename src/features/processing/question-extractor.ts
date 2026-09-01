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
const QUESTION_MARKER = /(?:^|\n)\s*(?:quest(?:[aã\uFFFD])o|q\.)\s*(\d{1,3})\s*(?:[-.:]|\u2013)?/gim;
const CEBRASPE_ITEM_MARKER = /(?:^|\n)\s*(\d{1,3})\s+(?=[A-Z\u00C0-\u00DC])/gm;

export function findNumberedObjectiveQuestionMarkers(source: string, maxQuestionNumber = 300) {
  const candidates = Array.from(source.matchAll(/(?:^|\n)\s*(\d{1,3})\s*(?=\n|$)/gm)).map((match) => ({
    number: Number(match[1]),
    start: match.index ?? 0
  }));

  return candidates.filter((candidate, index) => {
    if (candidate.number < 1 || candidate.number > maxQuestionNumber) return false;
    const end = candidates[index + 1]?.start ?? source.length;
    const block = source.slice(candidate.start, end);
    const optionLabels = new Set(
      Array.from(block.matchAll(/\(\s*([A-E])\s*\)/gi)).map((match) => match[1].toUpperCase())
    );
    return optionLabels.size >= 3;
  });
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
    source += `${page.text}\n`;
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

  if (!isCebraspe && matches.length < Math.min(5, expectedCount)) {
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
      return {
        number: match.number,
        pageStart: match.pageStart,
        pageEnd,
        text: source
          .slice(match.start, end)
          .replace(/[ \t]+/g, " ")
          .replace(/ *\n */g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
      };
    })
    .filter((question) => question.text.length > 20);
}
