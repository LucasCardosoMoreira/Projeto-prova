"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { ExternalLink, FileText, Grip, Play, StickyNote } from "lucide-react";
import type { NotebookElement } from "@/types/domain";
import type { OfflineNotebookFile, OfflineNotebookPage } from "@/features/offline/local-db";
import { getNotebookPageAspect, pageBackgroundStyle, viewportToWorld, worldToViewport } from "@/features/notebooks/notebook-utils";
import { NotebookPdfBackground } from "@/features/notebooks/components/NotebookPdfBackground";

export type NotebookTool = "hand" | "pen" | "highlighter" | "eraser" | "selection" | "text" | "shape";

type StrokePayload = { points: Array<{ x: number; y: number; pressure?: number; t: number }>; color: string; width: number; opacity: number; tool: "pen" | "highlighter" };

export function NotebookCanvas({
  page,
  elements,
  files,
  tool,
  color,
  width,
  selectedElementId,
  onCreateElement,
  onUpdateElement,
  onDeleteElement,
  onSelectElement,
  onViewportChange
}: {
  page: OfflineNotebookPage;
  elements: NotebookElement[];
  files: OfflineNotebookFile[];
  tool: NotebookTool;
  color: string;
  width: number;
  selectedElementId: string | null;
  onCreateElement: (input: Omit<NotebookElement, "id" | "createdAt" | "updatedAt" | "deletedAt" | "userId" | "notebookId" | "pageId">) => void;
  onUpdateElement: (element: NotebookElement) => void;
  onDeleteElement: (id: string) => void;
  onSelectElement: (id: string | null) => void;
  onViewportChange: (viewport: { x: number; y: number; zoom: number }) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveStrokeRef = useRef<StrokePayload | null>(null);
  const panRef = useRef<{ x: number; y: number; cameraX: number; cameraY: number } | null>(null);
  const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const [camera, setCamera] = useState({ x: page.viewportX, y: page.viewportY, zoom: page.viewportZoom });
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);
  const isInfinite = page.pageType === "infinite";
  const fileById = useMemo(() => new Map(files.map((file) => [file.id, file])), [files]);
  const physicalAspect = getNotebookPageAspect(page);
  const sourceFile = page.sourceFileId ? fileById.get(page.sourceFileId) ?? null : null;

  useEffect(() => {
    setCamera({ x: page.viewportX, y: page.viewportY, zoom: page.viewportZoom });
  }, [page.id, page.viewportX, page.viewportY, page.viewportZoom]);

  useEffect(() => {
    drawStrokes();
  }, [camera, elements, page.id]);

  function getCanvasPoint(event: PointerEvent<HTMLDivElement>) {
    const rect = hostRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const raw = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    if (isInfinite) return viewportToWorld(raw, camera);
    return { x: Math.max(0, Math.min(1, raw.x / Math.max(rect.width, 1))), y: Math.max(0, Math.min(1, raw.y / Math.max(rect.height, 1))) };
  }

  function drawStrokes() {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !host || !context) return;
    const rect = host.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * ratio));
    canvas.height = Math.max(1, Math.floor(rect.height * ratio));
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);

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
        : { x: point.x * rect.width, y: point.y * rect.height };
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
    onCreateElement({ elementType: "text", x: textDraft.x, y: textDraft.y, width: isInfinite ? 380 : 0.42, height: null, rotation: 0, zIndex: nextZIndex(elements), payload: { text: textDraft.value.trim(), color: "#0f172a", fontSize: isInfinite ? 22 : 18, fontWeight: 500 } });
    setTextDraft(null);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (isInfinite && event.pointerType === "touch") {
      touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPointersRef.current.size === 2) {
        const [first, second] = [...touchPointersRef.current.values()];
        pinchRef.current = { distance: Math.hypot(first.x - second.x, first.y - second.y), zoom: camera.zoom };
        panRef.current = null;
      } else {
        panRef.current = { x: event.clientX, y: event.clientY, cameraX: camera.x, cameraY: camera.y };
      }
      return;
    }
    const shouldPan = tool === "hand" || tool === "selection" || event.pointerType === "touch";
    if (shouldPan) {
      panRef.current = { x: event.clientX, y: event.clientY, cameraX: camera.x, cameraY: camera.y };
      return;
    }
    if (tool === "text") {
      const point = getCanvasPoint(event);
      setTextDraft({ ...point, value: "" });
      return;
    }
    if (tool === "shape") {
      const point = getCanvasPoint(event);
      onCreateElement({ elementType: "shape", x: point.x, y: point.y, width: isInfinite ? 260 : 0.3, height: isInfinite ? 150 : 0.18, rotation: 0, zIndex: nextZIndex(elements), payload: { shape: "rectangle", stroke: color, fill: "transparent", strokeWidth: 3 } });
      return;
    }
    if (tool === "eraser") {
      const point = getCanvasPoint(event);
      const target = findStrokeAt(elements, point, isInfinite ? 44 / camera.zoom : 0.035);
      if (target) onDeleteElement(target.id);
      return;
    }
    const point = getCanvasPoint(event);
    liveStrokeRef.current = { points: [{ ...point, pressure: event.pressure || 0.5, t: performance.now() }], color, width: tool === "highlighter" ? Math.max(width * 3, 16) : width, opacity: tool === "highlighter" ? 0.32 : 0.95, tool: tool === "highlighter" ? "highlighter" : "pen" };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawStrokes();
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (isInfinite && event.pointerType === "touch" && touchPointersRef.current.has(event.pointerId)) {
      touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPointersRef.current.size === 2 && pinchRef.current) {
        const [first, second] = [...touchPointersRef.current.values()];
        const distance = Math.hypot(first.x - second.x, first.y - second.y);
        setCamera((current) => ({ ...current, zoom: Math.max(0.05, Math.min(8, pinchRef.current!.zoom * (distance / Math.max(pinchRef.current!.distance, 1)))) }));
      }
      return;
    }
    if (panRef.current) {
      if (!isInfinite) return;
      const next = { x: panRef.current.cameraX - (event.clientX - panRef.current.x) / camera.zoom, y: panRef.current.cameraY - (event.clientY - panRef.current.y) / camera.zoom, zoom: camera.zoom };
      setCamera(next);
      return;
    }
    const live = liveStrokeRef.current;
    if (!live) return;
    live.points.push({ ...getCanvasPoint(event), pressure: event.pressure || 0.5, t: performance.now() });
    drawStrokes();
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (isInfinite && event.pointerType === "touch") {
      touchPointersRef.current.delete(event.pointerId);
      if (touchPointersRef.current.size < 2) pinchRef.current = null;
      if (!touchPointersRef.current.size) {
        panRef.current = null;
        onViewportChange(camera);
      }
      return;
    }
    if (panRef.current) {
      panRef.current = null;
      onViewportChange(camera);
      return;
    }
    const live = liveStrokeRef.current;
    if (!live) return;
    liveStrokeRef.current = null;
    onCreateElement({ elementType: live.tool === "highlighter" ? "highlight" : "stroke", x: 0, y: 0, width: null, height: null, rotation: 0, zIndex: 1, payload: live });
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    drawStrokes();
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    if (!isInfinite || !event.ctrlKey) return;
    event.preventDefault();
    const next = { ...camera, zoom: Math.max(0.05, Math.min(8, camera.zoom * (event.deltaY > 0 ? 0.9 : 1.1))) };
    setCamera(next);
    onViewportChange(next);
  }

  return (
    <div className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden ${isInfinite ? "bg-slate-200" : "bg-slate-200 p-4 md:p-8"}`} onWheel={handleWheel}>
      <div
        ref={hostRef}
        className={`relative overflow-hidden shadow-[0_14px_42px_rgba(15,23,42,0.18)] ${isInfinite ? "h-full w-full bg-white" : "w-full max-w-[980px]"}`}
        style={isInfinite ? { backgroundColor: page.backgroundType === "dark" ? "#172033" : "#f8fafc", backgroundImage: page.backgroundType === "grid" ? "linear-gradient(#d7dfec 1px,transparent 1px),linear-gradient(90deg,#d7dfec 1px,transparent 1px)" : page.backgroundType === "dotted" ? "radial-gradient(#bac6d8 1px,transparent 1px)" : undefined, backgroundSize: page.backgroundType === "grid" ? `${24 * camera.zoom}px ${24 * camera.zoom}px` : page.backgroundType === "dotted" ? `${18 * camera.zoom}px ${18 * camera.zoom}px` : undefined } : { aspectRatio: `${physicalAspect}`, ...pageBackgroundStyle(page.backgroundType) }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {page.sourceType === "pdf_page" ? <NotebookPdfBackground file={sourceFile?.blob ?? null} pageNumber={page.sourcePdfPage ?? 1} /> : null}
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" />
        {elements.filter((element) => element.elementType !== "stroke" && element.elementType !== "highlight").map((element) => (
          <NotebookElementView key={element.id} element={element} file={typeof element.payload.fileId === "string" ? fileById.get(element.payload.fileId) ?? null : null} isInfinite={isInfinite} camera={camera} selected={selectedElementId === element.id} onSelect={() => onSelectElement(element.id)} onUpdate={onUpdateElement} />
        ))}
        {textDraft ? <textarea autoFocus className="absolute z-30 min-h-12 min-w-48 resize rounded border-2 border-primary bg-white/95 p-2 text-base shadow-lg outline-none" style={positionStyle(textDraft, isInfinite, camera, 0.42, null)} value={textDraft.value} onChange={(event) => setTextDraft({ ...textDraft, value: event.target.value })} onBlur={commitText} onKeyDown={(event) => { if (event.key === "Escape") setTextDraft(null); if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) commitText(); }} placeholder="Escreva aqui" /> : null}
      </div>
      {isInfinite ? <div className="pointer-events-none absolute bottom-4 right-4 rounded-lg bg-white/90 px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm">{Math.round(camera.zoom * 100)}% · arraste para navegar</div> : null}
    </div>
  );
}

function NotebookElementView({ element, file, isInfinite, camera, selected, onSelect, onUpdate }: { element: NotebookElement; file: OfflineNotebookFile | null; isInfinite: boolean; camera: { x: number; y: number; zoom: number }; selected: boolean; onSelect: () => void; onUpdate: (element: NotebookElement) => void }) {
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
  return <div className={`absolute z-20 ${selected ? "ring-2 ring-primary ring-offset-2" : ""}`} style={style} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
    {selected ? <span className="absolute -left-3 -top-3 flex size-6 items-center justify-center rounded-full bg-primary text-white shadow"><Grip size={14} /></span> : null}
    {element.elementType === "text" ? <p className="whitespace-pre-wrap break-words" style={{ color: String(payload.color ?? "#0f172a"), fontSize: Number(payload.fontSize ?? 18), fontWeight: Number(payload.fontWeight ?? 500) }}>{String(payload.text ?? "")}</p> : null}
    {element.elementType === "sticky_note" ? <div className="min-h-28 min-w-40 bg-amber-100 p-4 text-sm text-amber-950 shadow-sm"><StickyNote size={17} className="mb-2" />{String(payload.text ?? "")}</div> : null}
    {element.elementType === "image" ? imageUrl ? <img src={imageUrl} alt={String(payload.alt ?? file?.originalName ?? "Imagem inserida")} className="h-full w-full object-cover shadow-md" draggable={false} /> : <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-500"><FileText size={24} /></div> : null}
    {element.elementType === "youtube" ? <div className="overflow-hidden rounded-lg border border-border bg-white shadow-sm"><div className="aspect-video bg-slate-900"><iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${String(payload.videoId)}`} title={String(payload.title ?? "Vídeo do YouTube")} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div><div className="flex items-center gap-2 p-2 text-xs font-semibold text-slate-600"><Play size={14} className="text-red-600" />{String(payload.title ?? "Vídeo do YouTube")}</div></div> : null}
    {element.elementType === "shape" ? <div className="h-full w-full border-2" style={{ borderColor: String(payload.stroke ?? "#4f46e5"), backgroundColor: String(payload.fill ?? "transparent"), borderRadius: payload.shape === "circle" ? "999px" : "0.5rem" }} /> : null}
    {element.elementType === "pdf_page" ? <div className="flex h-full w-full flex-col items-center justify-center border border-border bg-white p-4 text-center text-slate-600 shadow-sm"><FileText className="text-red-500" size={30} /><span className="mt-2 text-sm font-semibold">{String(payload.name ?? "Página de PDF")}</span></div> : null}
    {element.elementType === "link" ? <a href={String(payload.url ?? "#")} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg bg-primary-50 px-3 py-2 text-sm font-semibold text-primary"><ExternalLink size={16} />{String(payload.label ?? payload.url ?? "Abrir link")}</a> : null}
  </div>;
}

function positionStyle(value: { x: number; y: number; width?: number | null; height?: number | null; rotation?: number }, isInfinite: boolean, camera: { x: number; y: number; zoom: number }, width: number | null | undefined, height: number | null | undefined, rotation?: number) {
  if (isInfinite) {
    const point = worldToViewport(value, camera);
    return { left: point.x, top: point.y, width: (width ?? 260) * camera.zoom, height: height ? height * camera.zoom : undefined, transform: `rotate(${rotation ?? 0}deg)`, transformOrigin: "top left" };
  }
  return { left: `${value.x * 100}%`, top: `${value.y * 100}%`, width: width ? `${width * 100}%` : undefined, height: height ? `${height * 100}%` : undefined, transform: `rotate(${rotation ?? 0}deg)`, transformOrigin: "top left" };
}

function nextZIndex(elements: NotebookElement[]) { return elements.reduce((max, element) => Math.max(max, element.zIndex), 0) + 1; }

function findStrokeAt(elements: NotebookElement[], point: { x: number; y: number }, threshold: number) {
  return elements.filter((element) => element.elementType === "stroke" || element.elementType === "highlight").reverse().find((element) => {
    const points = (element.payload as StrokePayload).points ?? [];
    return points.some((candidate) => Math.hypot(candidate.x - point.x, candidate.y - point.y) <= threshold);
  });
}
