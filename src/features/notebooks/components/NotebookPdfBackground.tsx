"use client";

import { useEffect, useRef } from "react";

export function NotebookPdfBackground({ file, pageNumber, zoom }: { file: Blob | null; pageNumber: number; zoom: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!file) return;
    const sourceFile = file;
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;

    async function render() {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      const host = canvas?.parentElement;
      if (!canvas || !context || !host) return;
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();
      const loading = pdfjs.getDocument({ data: await sourceFile.arrayBuffer(), disableFontFace: false, useSystemFonts: true });
      const document = await loading.promise;
      destroy = async () => { await loading.destroy(); };
      const page = await document.getPage(pageNumber);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const bounds = host.getBoundingClientRect();
      const scale = Math.max(0.1, Math.min(bounds.width / Math.max(base.width, 1), bounds.height / Math.max(base.height, 1)));
      const viewport = page.getViewport({ scale });
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(bounds.width * ratio));
      canvas.height = Math.max(1, Math.floor(bounds.height * ratio));
      canvas.style.width = `${bounds.width}px`;
      canvas.style.height = `${bounds.height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, bounds.width, bounds.height);
      context.translate((bounds.width - viewport.width) / 2, (bounds.height - viewport.height) / 2);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
    }

    render().catch(() => undefined);
    return () => {
      cancelled = true;
      destroy?.().catch(() => undefined);
    };
  }, [file, pageNumber, zoom]);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" aria-label={`Página ${pageNumber} do PDF`} />;
}
