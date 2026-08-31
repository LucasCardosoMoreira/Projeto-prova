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
          items: Array<{ str?: string }>;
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
      const pageText = content.items
        .map((item) => item.str || "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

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
