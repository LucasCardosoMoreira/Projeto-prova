"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { ExternalLink, FileText, Grip, LocateFixed, Minus, Play, Plus, StickyNote } from "lucide-react";
import type { NotebookElement } from "@/types/domain";
import type { OfflineNotebookFile, OfflineNotebookPage } from "@/features/offline/local-db";
import { getNotebookPageAspect, pageBackgroundStyle, viewportToWorld, worldToViewport } from "@/features/notebooks/notebook-utils";
import { NotebookPdfBackground } from "@/features/notebooks/components/NotebookPdfBackground";

export type NotebookTool = "hand" | "pen" | "highlighter" | "eraser" | "selection" | "text" | "shape";
export type NotebookShape = "rectangle" | "circle" | "triangle" | "line";

type StrokePayload = { points: Array<{ x: number; y: number; pressure?: number; t: number }>; color: string; width: number; opacity: number; tool: "pen" | "highlighter" };

export function NotebookCanvas({
  page,
  elements,
  files,
  tool,
  shape,
  color,
  width,
  selectedElementId,
  onCreateElement,
  onUpdateElement,
  onDeleteElement,
  onSelectElement,
  onViewportChange,
  embedded = false,
  onActivate
}: {
  page: OfflineNotebookPage;
  elements: NotebookElement[];
  files: OfflineNotebookFile[];
  tool: NotebookTool;
  shape: NotebookShape;
  color: string;
  width: number;
  selectedElementId: string | null;
  onCreateElement: (input: Omit<NotebookElement, "id" | "createdAt" | "updatedAt" | "deletedAt" | "userId" | "notebookId" | "pageId">, pageId?: string) => void;
  onUpdateElement: (element: NotebookElement) => void;
  onDeleteElement: (id: string) => void;
  onSelectElement: (id: string | null) => void;
  onViewportChange: (viewport: { x: number; y: number; zoom: number }) => void;
  embedded?: boolean;
  onActivate?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveStrokeRef = useRef<StrokePayload | null>(null);
  const eraserRef = useRef<{ pointerId: number; erasedIds: Set<string> } | null>(null);
  const panRef = useRef<{ x: number; y: number; cameraX: number; cameraY: number; scrollLeft: number; scrollTop: number } | null>(null);
  const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const [camera, setCamera] = useState({ x: page.viewportX, y: page.viewportY, zoom: page.viewportZoom });
  const cameraRef = useRef(camera);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);
  const isInfinite = page.pageType === "infinite";
  const fileById = useMemo(() => new Map(files.map((file) => [file.id, file])), [files]);
  const physicalAspect = getNotebookPageAspect(page);
  const sourceFile = page.sourceFileId ? fileById.get(page.sourceFileId) ?? null : null;

  useEffect(() => {
    const next = { x: page.viewportX, y: page.viewportY, zoom: page.viewportZoom };
    cameraRef.current = next;
    setCamera(next);
  }, [page.id, page.viewportX, page.viewportY, page.viewportZoom]);

  function setViewport(next: { x: number; y: number; zoom: number }, persist = false) {
    cameraRef.current = next;
    setCamera(next);
    if (persist) onViewportChange(next);
  }

  useEffect(() => {
    drawStrokes();
  }, [camera, elements, page.id]);

  function getCanvasPoint(event: PointerEvent<HTMLDivElement>) {
    const rect = hostRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const raw = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    if (isInfinite) return viewportToWorld(raw, cameraRef.current);
    return { x: Math.max(0, Math.min(1, raw.x / Math.max(rect.width, 1))), y: Math.max(0, Math.min(1, raw.y / Math.max(rect.height, 1))) };
  }

  function drawStrokes() {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !host || !context) return;
    const canvasWidth = Math.max(1, host.clientWidth);
    const canvasHeight = Math.max(1, host.clientHeight);
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(canvasWidth * ratio);
    canvas.height = Math.floor(canvasHeight * ratio);
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, canvasWidth, canvasHeight);

    const paint = (payload: StrokePayload) => {
      if (!payload.points.length) return;
      context.save();
      context.strokeStyle = payload.color;
      context.fillStyle = payload.color;
      context.globalAlpha = payload.opacity;
      context.lineWidth = payload.width;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.globalCompositeOperation = payload.tool === "highlighter" ? "multiply" : "source-over";
      const pointToCanvas = (point: StrokePayload["points"][number]) => isInfinite
        ? worldToViewport(point, camera)
        : { x: point.x * canvasWidth, y: point.y * canvasHeight };
      const first = pointToCanvas(payload.points[0]);
      if (payload.points.length === 1) {
        context.beginPath();
        context.arc(first.x, first.y, Math.max(payload.width / 2, 1.5), 0, Math.PI * 2);
        context.fill();
      } else {
        context.beginPath();
        context.moveTo(first.x, first.y);
        payload.points.slice(1).forEach((point) => {
          const next = pointToCanvas(point);
          context.lineTo(next.x, next.y);
        });
        context.stroke();
      }
      context.restore();
    };

    elements.filter((element) => element.elementType === "stroke" || element.elementType === "highlight").forEach((element) => paint(element.payload as StrokePayload));
    if (liveStrokeRef.current) paint(liveStrokeRef.current);
  }

  function commitText() {
    if (!textDraft?.value.trim()) {
      setTextDraft(null);
      return;
    }
    onCreateElement({ elementType: "text", x: textDraft.x, y: textDraft.y, width: isInfinite ? 380 : 0.42, height: null, rotation: 0, zIndex: nextZIndex(elements), payload: { text: textDraft.value.trim(), color: "#0f172a", fontSize: isInfinite ? 22 : 18, fontWeight: 500 } }, page.id);
    setTextDraft(null);
  }

  function eraseAt(point: { x: number; y: number }) {
    const activeEraser = eraserRef.current;
    if (!activeEraser) return;
    const target = findStrokeAt(elements, point, isInfinite ? 44 / cameraRef.current.zoom : 0.035, activeEraser.erasedIds);
    if (!target) return;
    activeEraser.erasedIds.add(target.id);
    onDeleteElement(target.id);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    onActivate?.();
    if (embedded && tool === "hand") return;
    if (event.pointerType === "touch") {
      touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPointersRef.current.size === 2) {
        const [first, second] = [...touchPointersRef.current.values()];
        pinchRef.current = { distance: Math.hypot(first.x - second.x, first.y - second.y), zoom: cameraRef.current.zoom };
        panRef.current = null;
        liveStrokeRef.current = null;
        eraserRef.current = null;
        drawStrokes();
        return;
      }
      if (tool === "hand") {
        const viewport = viewportRef.current;
        panRef.current = { x: event.clientX, y: event.clientY, cameraX: cameraRef.current.x, cameraY: cameraRef.current.y, scrollLeft: viewport?.scrollLeft ?? 0, scrollTop: viewport?.scrollTop ?? 0 };
        return;
      }
    }
    const shouldPan = tool === "hand";
    if (shouldPan) {
      const viewport = viewportRef.current;
      panRef.current = { x: event.clientX, y: event.clientY, cameraX: cameraRef.current.x, cameraY: cameraRef.current.y, scrollLeft: viewport?.scrollLeft ?? 0, scrollTop: viewport?.scrollTop ?? 0 };
      return;
    }
    if (tool === "text") {
      const point = getCanvasPoint(event);
      setTextDraft({ ...point, value: "" });
      return;
    }
    if (tool === "selection") {
      onSelectElement(null);
      return;
    }
    if (tool === "shape") {
      const point = getCanvasPoint(event);
      onCreateElement({ elementType: "shape", x: point.x, y: point.y, width: isInfinite ? 260 : 0.3, height: shape === "line" ? (isInfinite ? 4 : 0.006) : isInfinite ? 150 : 0.18, rotation: 0, zIndex: nextZIndex(elements), payload: { shape, stroke: color, fill: "transparent", strokeWidth: 3 } }, page.id);
      return;
    }
    if (tool === "eraser") {
      eraserRef.current = { pointerId: event.pointerId, erasedIds: new Set() };
      event.currentTarget.setPointerCapture?.(event.pointerId);
      eraseAt(getCanvasPoint(event));
      return;
    }
    const point = getCanvasPoint(event);
    liveStrokeRef.current = { points: [{ ...point, pressure: event.pressure || 0.5, t: performance.now() }], color, width: tool === "highlighter" ? Math.max(width * 3, 16) : width, opacity: tool === "highlighter" ? 0.32 : 0.95, tool: tool === "highlighter" ? "highlighter" : "pen" };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawStrokes();
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch" && touchPointersRef.current.has(event.pointerId)) {
      touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPointersRef.current.size === 2 && pinchRef.current) {
        const [first, second] = [...touchPointersRef.current.values()];
        const distance = Math.hypot(first.x - second.x, first.y - second.y);
        setViewport({ ...cameraRef.current, zoom: Math.max(0.35, Math.min(4, pinchRef.current.zoom * (distance / Math.max(pinchRef.current.distance, 1)))) });
        return;
      }
    }
    if (panRef.current) {
      if (isInfinite) {
        const next = { x: panRef.current.cameraX - (event.clientX - panRef.current.x) / cameraRef.current.zoom, y: panRef.current.cameraY - (event.clientY - panRef.current.y) / cameraRef.current.zoom, zoom: cameraRef.current.zoom };
        setViewport(next);
      } else if (viewportRef.current) {
        viewportRef.current.scrollLeft = panRef.current.scrollLeft - (event.clientX - panRef.current.x);
        viewportRef.current.scrollTop = panRef.current.scrollTop - (event.clientY - panRef.current.y);
      }
      return;
    }
    if (eraserRef.current?.pointerId === event.pointerId) {
      eraseAt(getCanvasPoint(event));
      return;
    }
    const live = liveStrokeRef.current;
    if (!live) return;
    live.points.push({ ...getCanvasPoint(event), pressure: event.pressure || 0.5, t: performance.now() });
    drawStrokes();
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch" && touchPointersRef.current.has(event.pointerId)) {
      const wasNavigating = Boolean(panRef.current || pinchRef.current);
      touchPointersRef.current.delete(event.pointerId);
      if (touchPointersRef.current.size < 2) pinchRef.current = null;
      if (!touchPointersRef.current.size) {
        panRef.current = null;
        if (wasNavigating) onViewportChange(cameraRef.current);
      }
      if (wasNavigating) return;
    }
    if (panRef.current) {
      panRef.current = null;
      onViewportChange(cameraRef.current);
      return;
    }
    if (eraserRef.current?.pointerId === event.pointerId) {
      eraserRef.current = null;
      event.currentTarget.releasePointerCapture?.(event.pointerId);
      return;
    }
    const live = liveStrokeRef.current;
    if (!live) return;
    liveStrokeRef.current = null;
    onCreateElement({ elementType: live.tool === "highlighter" ? "highlight" : "stroke", x: 0, y: 0, width: null, height: null, rotation: 0, zIndex: 1, payload: live }, page.id);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    drawStrokes();
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    if (!event.deltaY) return;
    if (embedded && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const next = { ...cameraRef.current, zoom: Math.max(0.35, Math.min(4, cameraRef.current.zoom * (event.deltaY > 0 ? 0.9 : 1.1))) };
    setViewport(next, true);
  }

  function adjustZoom(multiplier: number) {
    const next = { ...cameraRef.current, zoom: Math.max(0.35, Math.min(4, cameraRef.current.zoom * multiplier)) };
    setViewport(next, true);
  }

  function centerContent() {
    if (!isInfinite) return;
    const host = hostRef.current;
    const bounds = getContentBounds(elements);
    if (!host || !bounds) {
      setViewport({ x: 0, y: 0, zoom: 1 }, true);
      return;
    }
    const padding = 120;
    const contentWidth = Math.max(bounds.maxX - bounds.minX, 80);
    const contentHeight = Math.max(bounds.maxY - bounds.minY, 80);
    const zoom = Math.max(0.35, Math.min(3.5, Math.min(host.clientWidth / (contentWidth + padding * 2), host.clientHeight / (contentHeight + padding * 2))));
    setViewport({
      x: bounds.minX - (host.clientWidth / zoom - contentWidth) / 2,
      y: bounds.minY - (host.clientHeight / zoom - contentHeight) / 2,
      zoom
    }, true);
  }

  return (
    <div ref={viewportRef} className={embedded ? "relative mx-auto w-full max-w-[980px]" : `relative flex min-h-0 flex-1 items-center justify-center overflow-auto overscroll-contain ${isInfinite ? "bg-slate-200" : "bg-slate-200/90 p-6 md:p-10"}`} onWheel={handleWheel}>
      <div
        ref={hostRef}
        className={`relative shrink-0 overflow-hidden shadow-[0_18px_46px_rgba(15,23,42,0.2)] ring-1 ring-slate-300 ${isInfinite ? "notebook-infinite-surface h-full w-full bg-white" : "w-full max-w-[980px] bg-white"}`}
        style={isInfinite ? { touchAction: "none", backgroundColor: "#fff" } : { touchAction: embedded && tool === "hand" ? "pan-y" : "none", aspectRatio: `${physicalAspect}`, ...pageBackgroundStyle(page.backgroundType), zoom: camera.zoom }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {page.sourceType === "pdf_page" ? <NotebookPdfBackground file={sourceFile?.blob ?? null} pageNumber={page.sourcePdfPage ?? 1} zoom={camera.zoom} /> : null}
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" />
        {elements.filter((element) => element.elementType !== "stroke" && element.elementType !== "highlight").map((element) => (
          <NotebookElementView key={element.id} element={element} file={typeof element.payload.fileId === "string" ? fileById.get(element.payload.fileId) ?? null : null} isInfinite={isInfinite} camera={camera} tool={tool} selected={selectedElementId === element.id} onSelect={() => onSelectElement(element.id)} onUpdate={onUpdateElement} />
        ))}
        {textDraft ? <textarea autoFocus className="absolute z-30 min-h-12 min-w-48 resize rounded border-2 border-primary bg-white/95 p-2 text-base shadow-lg outline-none" style={positionStyle(textDraft, isInfinite, camera, 0.42, null)} value={textDraft.value} onPointerDown={(event) => event.stopPropagation()} onChange={(event) => setTextDraft({ ...textDraft, value: event.target.value })} onBlur={commitText} onKeyDown={(event) => { if (event.key === "Escape") setTextDraft(null); if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) commitText(); }} placeholder="Escreva aqui" /> : null}
      </div>
      {!embedded ? <div className="absolute bottom-4 right-4 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-sm">{isInfinite ? <button type="button" className="toolbar-button size-9" aria-label="Centralizar conteúdo" title="Centralizar conteúdo" onPointerDown={(event) => event.stopPropagation()} onClick={centerContent}><LocateFixed size={16} /></button> : null}<button type="button" className="toolbar-button size-9" aria-label="Diminuir zoom" title="Diminuir zoom" onPointerDown={(event) => event.stopPropagation()} onClick={() => adjustZoom(0.85)}><Minus size={16} /></button><span className="min-w-12 text-center text-xs font-bold text-slate-700">{Math.round(camera.zoom * 100)}%</span><button type="button" className="toolbar-button size-9" aria-label="Aumentar zoom" title="Aumentar zoom" onPointerDown={(event) => event.stopPropagation()} onClick={() => adjustZoom(1.15)}><Plus size={16} /></button></div> : null}
    </div>
  );
}

function NotebookElementView({ element, file, isInfinite, camera, tool, selected, onSelect, onUpdate }: { element: NotebookElement; file: OfflineNotebookFile | null; isInfinite: boolean; camera: { x: number; y: number; zoom: number }; tool: NotebookTool; selected: boolean; onSelect: () => void; onUpdate: (element: NotebookElement) => void }) {
  const drag = useRef<{ x: number; y: number; elementX: number; elementY: number } | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file?.blob) return;
    const url = URL.createObjectURL(file.blob);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const style = positionStyle(element, isInfinite, camera, element.width, element.height, element.rotation);
  const payload = element.payload as Record<string, unknown>;
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (tool !== "selection") return;
    event.stopPropagation();
    onSelect();
    drag.current = { x: event.clientX, y: event.clientY, elementX: element.x, elementY: element.y };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const parent = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!parent) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    const next = isInfinite
      ? { ...element, x: drag.current.elementX + dx / camera.zoom, y: drag.current.elementY + dy / camera.zoom }
      : { ...element, x: Math.max(0, Math.min(1, drag.current.elementX + dx / parent.width)), y: Math.max(0, Math.min(1, drag.current.elementY + dy / parent.height)) };
    onUpdate(next);
  };
  const endDrag = () => { drag.current = null; };
  const isDraggable = tool === "selection";
  return <div className={`absolute z-20 ${selected ? "ring-2 ring-primary ring-offset-2" : ""}`} style={style} onPointerDown={isDraggable ? startDrag : undefined} onPointerMove={isDraggable ? moveDrag : undefined} onPointerUp={isDraggable ? endDrag : undefined} onPointerCancel={isDraggable ? endDrag : undefined}>
    {selected ? <span className="absolute -left-3 -top-3 flex size-6 items-center justify-center rounded-full bg-primary text-white shadow"><Grip size={14} /></span> : null}
    {element.elementType === "text" ? <p className="whitespace-pre-wrap break-words" style={{ color: String(payload.color ?? "#0f172a"), fontSize: Number(payload.fontSize ?? 18), fontWeight: Number(payload.fontWeight ?? 500) }}>{String(payload.text ?? "")}</p> : null}
    {element.elementType === "sticky_note" ? <div className="min-h-28 min-w-40 bg-amber-100 p-4 text-sm text-amber-950 shadow-sm"><StickyNote size={17} className="mb-2" />{String(payload.text ?? "")}</div> : null}
    {element.elementType === "image" ? imageUrl ? <img src={imageUrl} alt={String(payload.alt ?? file?.originalName ?? "Imagem inserida")} className="h-full w-full bg-white object-contain shadow-md" draggable={false} /> : <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-500"><FileText size={24} /></div> : null}
    {element.elementType === "youtube" ? <div className="overflow-hidden rounded-lg border border-border bg-white shadow-sm"><div className="aspect-video bg-slate-900"><iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${String(payload.videoId)}`} title={String(payload.title ?? "Vídeo do YouTube")} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div><div className="flex items-center gap-2 p-2 text-xs font-semibold text-slate-600"><Play size={14} className="text-red-600" />{String(payload.title ?? "Vídeo do YouTube")}</div></div> : null}
    {element.elementType === "shape" ? <ShapePreview payload={payload} /> : null}
    {element.elementType === "pdf_page" ? <div className="flex h-full w-full flex-col items-center justify-center border border-border bg-white p-4 text-center text-slate-600 shadow-sm"><FileText className="text-red-500" size={30} /><span className="mt-2 text-sm font-semibold">{String(payload.name ?? "Página de PDF")}</span></div> : null}
    {element.elementType === "link" ? <a href={String(payload.url ?? "#")} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg bg-primary-50 px-3 py-2 text-sm font-semibold text-primary"><ExternalLink size={16} />{String(payload.label ?? payload.url ?? "Abrir link")}</a> : null}
  </div>;
}

function ShapePreview({ payload }: { payload: Record<string, unknown> }) {
  const shape = String(payload.shape ?? "rectangle");
  const stroke = String(payload.stroke ?? "#4f46e5");
  const fill = String(payload.fill ?? "transparent");
  if (shape === "line") return <div className="h-full w-full border-t-[3px]" style={{ borderColor: stroke }} />;
  if (shape === "triangle") return <svg className="h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Triângulo"><polygon points="50,3 97,97 3,97" fill={fill} stroke={stroke} strokeWidth="3" vectorEffect="non-scaling-stroke" /></svg>;
  return <div className="h-full w-full border-2" style={{ borderColor: stroke, backgroundColor: fill, borderRadius: shape === "circle" ? "999px" : "0.5rem" }} />;
}

function positionStyle(value: { x: number; y: number; width?: number | null; height?: number | null; rotation?: number }, isInfinite: boolean, camera: { x: number; y: number; zoom: number }, width: number | null | undefined, height: number | null | undefined, rotation?: number) {
  if (isInfinite) {
    const point = worldToViewport(value, camera);
    return { left: point.x, top: point.y, width: (width ?? 260) * camera.zoom, height: height ? height * camera.zoom : undefined, transform: `rotate(${rotation ?? 0}deg)`, transformOrigin: "top left" };
  }
  return { left: `${value.x * 100}%`, top: `${value.y * 100}%`, width: width ? `${width * 100}%` : undefined, height: height ? `${height * 100}%` : undefined, transform: `rotate(${rotation ?? 0}deg)`, transformOrigin: "top left" };
}

function nextZIndex(elements: NotebookElement[]) { return elements.reduce((max, element) => Math.max(max, element.zIndex), 0) + 1; }

function findStrokeAt(elements: NotebookElement[], point: { x: number; y: number }, threshold: number, ignoredIds = new Set<string>()) {
  return elements.filter((element) => element.elementType === "stroke" || element.elementType === "highlight").reverse().find((element) => {
    if (ignoredIds.has(element.id)) return false;
    const points = (element.payload as StrokePayload).points ?? [];
    return points.some((candidate) => Math.hypot(candidate.x - point.x, candidate.y - point.y) <= threshold);
  });
}

function getContentBounds(elements: NotebookElement[]) {
  const points: Array<{ x: number; y: number }> = [];

  for (const element of elements) {
    if (element.elementType === "stroke" || element.elementType === "highlight") {
      points.push(...((element.payload as StrokePayload).points ?? []).map(({ x, y }) => ({ x, y })));
      continue;
    }
    const width = element.width ?? 260;
    const height = element.height ?? 160;
    points.push({ x: element.x, y: element.y }, { x: element.x + width, y: element.y + height });
  }

  if (!points.length) return null;
  return points.reduce((bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    minY: Math.min(bounds.minY, point.y),
    maxX: Math.max(bounds.maxX, point.x),
    maxY: Math.max(bounds.maxY, point.y)
  }), { minX: points[0].x, minY: points[0].y, maxX: points[0].x, maxY: points[0].y });
}
