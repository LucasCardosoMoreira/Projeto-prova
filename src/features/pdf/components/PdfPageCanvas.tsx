"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { AnnotationStroke, AnnotationTool } from "@/types/domain";

type PdfDocument = {
  getPage: (pageNumber: number) => Promise<{
    getViewport: (options: { scale: number }) => { width: number; height: number };
    render: (options: {
      canvas: HTMLCanvasElement;
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
    }) => { promise: Promise<unknown>; cancel: () => void };
  }>;
};

export function PdfPageCanvas({
  pdf,
  pageNumber,
  zoom,
  tool,
  color,
  strokeWidth,
  strokes,
  onStrokesChange
}: {
  pdf: PdfDocument;
  pageNumber: number;
  zoom: number;
  tool: AnnotationTool;
  color: string;
  strokeWidth: number;
  strokes: AnnotationStroke[];
  onStrokesChange: (pageNumber: number, strokes: AnnotationStroke[]) => void;
}) {
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const annotationCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveStrokeRef = useRef<AnnotationStroke | null>(null);
  const activePenPointerIdRef = useRef<number | null>(null);
  const [pageSize, setPageSize] = useState({ width: 1, height: 1 });
  const visibleStrokes = useMemo(() => strokes.filter((stroke) => stroke.points.length > 0), [strokes]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { promise: Promise<unknown>; cancel: () => void } | null = null;

    async function renderPage() {
      const canvas = pdfCanvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;

      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;

      const viewport = page.getViewport({ scale: zoom });
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, viewport.width, viewport.height);
      setPageSize({ width: viewport.width, height: viewport.height });

      renderTask = page.render({ canvas, canvasContext: context, viewport });
      await renderTask.promise.catch(() => undefined);
    }

    renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pageNumber, pdf, zoom]);

  useEffect(() => {
    paintAnnotations();
  }, [visibleStrokes, pageSize]);

  function paintAnnotations(live?: AnnotationStroke | null) {
    const canvas = annotationCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(pageSize.width * ratio);
    canvas.height = Math.floor(pageSize.height * ratio);
    canvas.style.width = `${pageSize.width}px`;
    canvas.style.height = `${pageSize.height}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, pageSize.width, pageSize.height);

    const allStrokes = [...visibleStrokes, ...(live ? [live] : [])];

    for (const stroke of allStrokes) {
      if (stroke.points.length === 0) continue;

      context.save();
      context.globalAlpha = stroke.opacity;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = stroke.color;
      context.fillStyle = stroke.color;
      context.lineWidth = stroke.width;
      context.globalCompositeOperation = stroke.tool === "highlighter" ? "multiply" : "source-over";

      if (stroke.points.length === 1) {
        // Ponto isolado (ex: pingo no i, ponto final, toque rápido)
        const pt = stroke.points[0];
        const cx = pt.x * pageSize.width;
        const cy = pt.y * pageSize.height;
        context.beginPath();
        context.arc(cx, cy, Math.max(stroke.width / 2, 1.5), 0, Math.PI * 2);
        context.fill();
      } else {
        context.beginPath();
        stroke.points.forEach((point, index) => {
          const x = point.x * pageSize.width;
          const y = point.y * pageSize.height;
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        context.stroke();
      }

      context.restore();
    }
  }

  function getRelativePoint(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();

    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(rect.width, 1))),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(rect.height, 1))),
      pressure: event.pressure > 0 ? event.pressure : 0.5,
      t: performance.now()
    };
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    // No modo de seleção/navegação, deixa os eventos passarem para scroll/pan
    if (tool === "selection") return;

    // Palm rejection: se já temos uma stylus desenhando, ignora toque de dedo acidental
    if (event.pointerType === "touch" && activePenPointerIdRef.current !== null) {
      return;
    }

    if (event.pointerType === "pen") {
      activePenPointerIdRef.current = event.pointerId;
    }

    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignora se não for suportado
    }

    const point = getRelativePoint(event);

    if (tool === "eraser") {
      onStrokesChange(pageNumber, eraseNearPoint(strokes, point.x, point.y));
      return;
    }

    const calculatedWidth =
      tool === "highlighter"
        ? Math.max(14, strokeWidth * 2.8)
        : Math.max(1.5, strokeWidth * (event.pointerType === "pen" ? Math.max(point.pressure ?? 0.5, 0.3) : 1));

    const newStroke: AnnotationStroke = {
      id: crypto.randomUUID(),
      pageNumber,
      tool,
      color,
      width: calculatedWidth,
      opacity: tool === "highlighter" ? 0.35 : 0.95,
      points: [point],
      createdAt: new Date().toISOString()
    };

    liveStrokeRef.current = newStroke;
    paintAnnotations(newStroke);
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (tool === "selection") return;

    // Palm rejection
    if (event.pointerType === "touch" && activePenPointerIdRef.current !== null) {
      return;
    }

    const point = getRelativePoint(event);

    if (tool === "eraser") {
      if (event.buttons > 0 || event.pressure > 0) {
        event.preventDefault();
        onStrokesChange(pageNumber, eraseNearPoint(strokes, point.x, point.y));
      }
      return;
    }

    const liveStroke = liveStrokeRef.current;
    if (!liveStroke) return;

    event.preventDefault();
    liveStroke.points.push(point);
    paintAnnotations(liveStroke);
  }

  function handlePointerUp(event: PointerEvent<HTMLCanvasElement>) {
    if (tool === "selection") return;

    if (event.pointerType === "pen" && activePenPointerIdRef.current === event.pointerId) {
      activePenPointerIdRef.current = null;
    }

    const liveStroke = liveStrokeRef.current;
    if (!liveStroke) return;

    event.preventDefault();
    liveStrokeRef.current = null;

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignora se não for suportado
    }

    if (liveStroke.points.length >= 1) {
      onStrokesChange(pageNumber, [...strokes, liveStroke]);
    }
  }

  return (
    <div
      className="pdf-page-shadow relative bg-white select-none"
      style={{ width: pageSize.width, minHeight: pageSize.height }}
    >
      {/* Canvas com a página do PDF */}
      <canvas ref={pdfCanvasRef} aria-label={`Página ${pageNumber} do PDF`} />

      {/* Canvas interativo com anotações sobrepostas */}
      <canvas
        ref={annotationCanvasRef}
        className="absolute inset-0"
        aria-label={`Anotações da página ${pageNumber}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          // touchAction "none" desativa o scroll do navegador durante a escrita para que o toque desenhe na tela!
          touchAction: tool === "selection" ? "pan-y pinch-zoom" : "none",
          cursor: tool === "selection" ? "default" : tool === "eraser" ? "cell" : "crosshair"
        }}
      />
    </div>
  );
}

function eraseNearPoint(strokes: AnnotationStroke[], x: number, y: number) {
  const threshold = 0.035;

  return strokes.filter((stroke) => {
    return !stroke.points.some((point) => {
      const dx = point.x - x;
      const dy = point.y - y;
      return Math.sqrt(dx * dx + dy * dy) < threshold;
    });
  });
}
