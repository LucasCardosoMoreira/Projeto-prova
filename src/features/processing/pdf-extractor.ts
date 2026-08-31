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
        const text = item.str?.replace(/\s+/g, " ").trim();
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
