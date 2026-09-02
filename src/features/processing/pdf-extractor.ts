"use client";

export interface ExtractedPdfDocument {
  numPages: number;
  fullText: string;
  textQuality?: {
    score: number;
    reliable: boolean;
  };
  pages: Array<{
    pageNumber: number;
    text: string;
    qualityScore?: number;
  }>;
}

export interface PdfPageImage {
  pageNumber: number;
  data: string;
  mimeType: "image/jpeg";
}

type PdfJsModule = {
  GlobalWorkerOptions: {
    workerSrc: string;
  };
  getDocument: (options: Record<string, unknown>) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNum: number) => Promise<{
        getTextContent: () => Promise<{
          items: Array<{ str?: string; transform?: number[] }>;
        }>;
        getViewport: (options: { scale: number }) => { width: number; height: number };
        render: (options: { canvas: HTMLCanvasElement; canvasContext: CanvasRenderingContext2D; viewport: unknown }) => {
          promise: Promise<void>;
        };
      }>;
      destroy?: () => Promise<void>;
    }>;
  };
};

function decodeEscapedUnicode(value: string) {
  return value.replace(/\\\\u([0-9a-f]{4})/gi, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16)));
}

function repairMojibake(value: string) {
  if (!/[ÃÂâ]/.test(value)) return value;

  try {
    const bytes = Uint8Array.from(Array.from(value), (character) => character.charCodeAt(0));
    const repaired = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return repaired.includes("�") ? value : repaired;
  } catch {
    return value;
  }
}

/**
 * PDFs de concursos frequentemente misturam tabelas geradas em sistemas
 * antigos. Esta etapa preserva Unicode e recupera os casos usuais de
 * texto UTF-8 lido como Windows-1252 antes de enviar o conteúdo para a IA.
 */
function normalizePdfText(value: string) {
  const ligatures: Record<string, string> = { "ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl" };

  return repairMojibake(decodeEscapedUnicode(value))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ")
    .replace(/\u00A0/g, " ")
    .replace(/[\uFB00-\uFB04]/g, (ligature) => ligatures[ligature] ?? ligature)
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

function getTextQuality(value: string) {
  const compact = value.replace(/\s/g, "");
  if (compact.length < 40) return 0;

  const readable = (compact.match(/[A-Za-z\u00c0-\u024f0-9.,;:!?()\[\]\/\\'"\-]/g) ?? []).length;
  const replacement = (compact.match(/[\uFFFD#]/g) ?? []).length;
  const score = Math.max(0, Math.min(1, (readable / compact.length) - (replacement / compact.length) * 2));
  return Math.round(score * 100) / 100;
}

type PositionedText = { x: number; y: number; text: string };

function formatPositionedText(items: PositionedText[]) {
  const rows = new Map<number, PositionedText[]>();
  items.forEach((item) => rows.set(item.y, [...(rows.get(item.y) ?? []), item]));

  return [...rows.entries()]
    .sort(([a], [b]) => b - a)
    .map(([, row]) => row.sort((a, b) => a.x - b.x).map((item) => item.text).join(" "))
    .join("\n");
}

function buildPageText(items: PositionedText[], pageWidth: number) {
  const splitX = pageWidth / 2;
  const leftItems = items.filter((item) => item.x < splitX);
  const rightItems = items.filter((item) => item.x >= splitX);
  const leftRows = [...new Set(leftItems.map((item) => item.y))];
  const rightRows = [...new Set(rightItems.map((item) => item.y))];
  const alignedRows = leftRows.filter((leftY) => rightRows.some((rightY) => Math.abs(leftY - rightY) <= 3)).length;
  const numericMarkers = items.filter((item) => /^\d{1,3}$/.test(item.text));
  const hasNumberedBlocksOnBothSides = numericMarkers.some((item) => item.x < splitX) &&
    numericMarkers.some((item) => item.x >= splitX);
  const isTwoColumnPage = leftItems.length >= 12 && rightItems.length >= 12 &&
    (alignedRows >= 4 || hasNumberedBlocksOnBothSides);

  if (!isTwoColumnPage) return formatPositionedText(items);

  // Em cadernos com duas colunas, ler cada linha inteira mistura duas questoes.
  // A ordem correta para analise e coluna esquerda de cima para baixo, depois direita.
  return `${formatPositionedText(leftItems)}\n${formatPositionedText(rightItems)}`.trim();
}

/**
 * Extrai todo o conteúdo textual nativo do PDF página a página usando PDF.js.
 */
export async function extractPdfText(file: File, maxPages = 120): Promise<ExtractedPdfDocument> {
  const arrayBuffer = await file.arrayBuffer();

  const pdfjs = (await import("pdfjs-dist")) as unknown as PdfJsModule;
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();

  const loadingTask = pdfjs.getDocument({ data: arrayBuffer, disableFontFace: false, useSystemFonts: true });
  const doc = await loadingTask.promise;

  const totalPages = doc.numPages;
  const pagesToExtract = Math.min(totalPages, maxPages);

  const pages: Array<{ pageNumber: number; text: string; qualityScore: number }> = [];

  for (let pageNum = 1; pageNum <= pagesToExtract; pageNum++) {
    try {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const viewport = page.getViewport({ scale: 1 });
      const items: PositionedText[] = [];
      content.items.forEach((item, index) => {
        const text = item.str ? normalizePdfText(item.str) : "";
        if (!text) return;

        const x = item.transform?.[4] ?? index;
        const y = Math.round(item.transform?.[5] ?? -index);
        items.push({ x, y, text });
      });

      const pageText = buildPageText(items, viewport.width);

      pages.push({
        pageNumber: pageNum,
        text: pageText,
        qualityScore: getTextQuality(pageText)
      });
    } catch {
      // Continua se uma página específica falhar
    }
  }

  const fullText = pages.map((p) => p.text).join("\n\n");
  const qualityScore = pages.length
    ? Math.round((pages.reduce((sum, page) => sum + page.qualityScore, 0) / pages.length) * 100) / 100
    : 0;

  if (doc.destroy) {
    await doc.destroy().catch(() => undefined);
  }

  return {
    numPages: totalPages,
    fullText,
    textQuality: {
      score: qualityScore,
      reliable: qualityScore >= 0.78
    },
    pages
  };
}

/**
 * Cria imagens leves das primeiras paginas quando a camada textual do PDF nao
 * representa o documento com fidelidade. Elas sao usadas apenas pela IA no
 * momento da importacao e nao sao armazenadas.
 */
export async function renderPdfPageImages(file: File, maxPages = 2): Promise<PdfPageImage[]> {
  if (typeof document === "undefined") return [];

  const pdfjs = (await import("pdfjs-dist")) as unknown as PdfJsModule;
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer(), disableFontFace: false, useSystemFonts: true });
  const doc = await loadingTask.promise;
  const images: PdfPageImage[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= Math.min(doc.numPages, maxPages); pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(1.4, 1000 / Math.max(baseViewport.width, 1));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      if (!context) continue;

      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
      images.push({
        pageNumber,
        mimeType: "image/jpeg",
        data: dataUrl.replace(/^data:image\/jpeg;base64,/, "")
      });
    }
  } finally {
    await doc.destroy?.().catch(() => undefined);
  }

  return images;
}
