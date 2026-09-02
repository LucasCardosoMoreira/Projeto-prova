import type { CSSProperties } from "react";
import type { NotebookCoverType, NotebookPage, NotebookPageBackground, NotebookPageType } from "@/types/domain";

export const NOTEBOOK_PAGE_PRESETS: Array<{
  id: NotebookPageType;
  label: string;
  width: number | null;
  height: number | null;
  unit: "mm" | "px" | "world";
}> = [
  { id: "a4", label: "A4", width: 210, height: 297, unit: "mm" },
  { id: "a3", label: "A3", width: 297, height: 420, unit: "mm" },
  { id: "a5", label: "A5", width: 148, height: 210, unit: "mm" },
  { id: "letter", label: "Letter", width: 216, height: 279, unit: "mm" },
  { id: "legal", label: "Legal", width: 216, height: 356, unit: "mm" },
  { id: "square", label: "Quadrada", width: 210, height: 210, unit: "mm" },
  { id: "16_9", label: "16:9", width: 1600, height: 900, unit: "px" },
  { id: "4_3", label: "4:3", width: 1200, height: 900, unit: "px" },
  { id: "custom", label: "Personalizada", width: 210, height: 297, unit: "mm" },
  { id: "infinite", label: "Canvas infinito", width: null, height: null, unit: "world" }
];

export const NOTEBOOK_BACKGROUNDS: Array<{ id: NotebookPageBackground; label: string }> = [
  { id: "blank", label: "Sem pauta" },
  { id: "ruled", label: "Pauta" },
  { id: "grid", label: "Grade" },
  { id: "dotted", label: "Pontilhado" },
  { id: "dark", label: "Escuro" }
];

export const NOTEBOOK_COVER_TEMPLATES = [
  { id: "study-blue", label: "Estudo azul", background: "linear-gradient(135deg, #1d4ed8 0 48%, #0f172a 48% 100%)" },
  { id: "mint-note", label: "Nota verde", background: "linear-gradient(135deg, #0f766e 0 50%, #134e4a 50% 100%)" },
  { id: "coral-plan", label: "Plano coral", background: "linear-gradient(135deg, #e11d48 0 48%, #881337 48% 100%)" },
  { id: "gold-focus", label: "Foco dourado", background: "linear-gradient(135deg, #b45309 0 50%, #78350f 50% 100%)" },
  { id: "violet-book", label: "Livro violeta", background: "linear-gradient(135deg, #7c3aed 0 48%, #312e81 48% 100%)" }
] as const;

export function getPagePreset(pageType: NotebookPageType) {
  return NOTEBOOK_PAGE_PRESETS.find((preset) => preset.id === pageType) ?? NOTEBOOK_PAGE_PRESETS[0];
}

export function getNotebookPageAspect(page: Pick<NotebookPage, "pageType" | "width" | "height">) {
  if (page.pageType === "infinite") return 16 / 10;
  return (page.width ?? 210) / Math.max(page.height ?? 297, 1);
}

export function pageBackgroundStyle(background: NotebookPageBackground): CSSProperties {
  if (background === "ruled") {
    return {
      backgroundColor: "#fff",
      backgroundImage: "linear-gradient(to right, transparent 0, transparent 7.5%, #fb7185 7.5%, #fb7185 calc(7.5% + 1px), transparent calc(7.5% + 1px)), repeating-linear-gradient(to bottom, transparent 0, transparent 31px, #a9bfdc 31px, #a9bfdc 33px)",
      backgroundSize: "100% 100%, 100% 33px",
      backgroundPosition: "0 0, 0 28px",
      backgroundRepeat: "no-repeat, repeat"
    };
  }
  if (background === "grid") {
    return { backgroundColor: "#fff", backgroundImage: "linear-gradient(#dbe4f0 1px, transparent 1px), linear-gradient(90deg, #dbe4f0 1px, transparent 1px)", backgroundSize: "26px 26px" };
  }
  if (background === "dotted") {
    return { backgroundColor: "#fff", backgroundImage: "radial-gradient(#bcc7d8 1px, transparent 1px)", backgroundSize: "18px 18px" };
  }
  if (background === "dark") return { backgroundColor: "#172033", color: "#f8fafc" };
  return { backgroundColor: "#fff" };
}

export function notebookCoverStyle(coverType: NotebookCoverType, coverValue: string): CSSProperties {
  if (coverType === "template") {
    const template = NOTEBOOK_COVER_TEMPLATES.find((item) => item.id === coverValue);
    if (template) return { background: template.background };
  }
  return { backgroundColor: coverValue || "#4f46e5" };
}

export function getYouTubeVideoId(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.hostname === "youtu.be") return url.pathname.slice(1) || null;
    if (url.hostname.includes("youtube.com")) return url.searchParams.get("v") || url.pathname.split("/").filter(Boolean).pop() || null;
  } catch {
    return null;
  }
  return null;
}

export function worldToViewport(point: { x: number; y: number }, camera: { x: number; y: number; zoom: number }) {
  return { x: (point.x - camera.x) * camera.zoom, y: (point.y - camera.y) * camera.zoom };
}

export function viewportToWorld(point: { x: number; y: number }, camera: { x: number; y: number; zoom: number }) {
  return { x: point.x / camera.zoom + camera.x, y: point.y / camera.zoom + camera.y };
}
