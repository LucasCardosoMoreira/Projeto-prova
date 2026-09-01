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
const QUESTION_MARKER = /\b(?:quest(?:[aã\uFFFD])o|q\.)\s*(\d{1,3})\s*(?:[-.:]|\u2013)?/gi;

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

  for (const match of source.matchAll(QUESTION_MARKER)) {
    const number = Number(match[1]);
    if (!Number.isInteger(number) || number < 1 || number > expectedCount || matches.some((item) => item.number === number)) continue;
    const pageStart = pageOffsets.find((page) => (match.index ?? 0) >= page.start && (match.index ?? 0) < page.end)?.pageNumber;
    if (pageStart) matches.push({ number, start: match.index ?? 0, pageStart });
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
        text: source.slice(match.start, end).replace(/\s+/g, " ").trim()
      };
    })
    .filter((question) => question.text.length > 20);
}
