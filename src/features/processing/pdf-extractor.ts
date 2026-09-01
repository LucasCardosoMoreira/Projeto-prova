"use client";

export interface ExtractedPdfDocument {
  numPages: number;
  fullText: string;
  pages: Array<{
    pageNumber: number;
    text: string;
  }>;
}

type PdfJsModule = {
  GlobalWorkerOptions: {
    workerSrc: string;
  };
  getDocument: (options: { data: ArrayBuffer } | { url: string }) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNum: number) => Promise<{
        getTextContent: () => Promise<{
          items: Array<{ str?: string; transform?: number[] }>;
        }>;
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

/**
 * Extrai todo o conteúdo textual nativo do PDF página a página usando PDF.js.
 */
export async function extractPdfText(file: File, maxPages = 120): Promise<ExtractedPdfDocument> {
  const arrayBuffer = await file.arrayBuffer();

  const pdfjs = (await import("pdfjs-dist")) as unknown as PdfJsModule;
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();

  const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
  const doc = await loadingTask.promise;

  const totalPages = doc.numPages;
  const pagesToExtract = Math.min(totalPages, maxPages);

  const pages: Array<{ pageNumber: number; text: string }> = [];

  for (let pageNum = 1; pageNum <= pagesToExtract; pageNum++) {
    try {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const rows = new Map<number, Array<{ x: number; text: string }>>();
      content.items.forEach((item, index) => {
        const text = item.str ? normalizePdfText(item.str) : "";
        if (!text) return;

        const x = item.transform?.[4] ?? index;
        const y = Math.round(item.transform?.[5] ?? -index);
        rows.set(y, [...(rows.get(y) ?? []), { x, text }]);
      });

      const pageText = [...rows.entries()]
        .sort(([a], [b]) => b - a)
        .map(([, row]) => row.sort((a, b) => a.x - b.x).map((item) => item.text).join(" "))
        .join("\n");

      pages.push({
        pageNumber: pageNum,
        text: pageText
      });
    } catch {
      // Continua se uma página específica falhar
    }
  }

  const fullText = pages.map((p) => p.text).join("\n\n");

  if (doc.destroy) {
    await doc.destroy().catch(() => undefined);
  }

  return {
    numPages: totalPages,
    fullText,
    pages
  };
}
