"use client";

import { useEffect, useRef } from "react";

export function NotebookPdfBackground({ file, pageNumber }: { file: Blob | null; pageNumber: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!file) return;
    const sourceFile = file;
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;

    async function render() {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();
      const loading = pdfjs.getDocument({ data: await sourceFile.arrayBuffer(), disableFontFace: false, useSystemFonts: true });
      const document = await loading.promise;
      destroy = async () => { await loading.destroy(); };
      const page = await document.getPage(pageNumber);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2, 1000 / Math.max(base.width, 1)) });
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
    }

    render().catch(() => undefined);
    return () => {
      cancelled = true;
      destroy?.().catch(() => undefined);
    };
  }, [file, pageNumber]);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full object-contain" aria-label={`Página ${pageNumber} do PDF`} />;
}
