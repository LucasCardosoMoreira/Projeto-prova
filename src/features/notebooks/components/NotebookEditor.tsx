"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ChevronDown, ChevronUp, Copy, Eraser, Expand, FilePlus2, FileText, FolderPlus, Hand, Highlighter, ImagePlus, LibraryBig, Maximize2, Minimize2, MoreHorizontal, MousePointer2, PenLine, Plus, Redo2, RotateCcw, Search, Shapes, Shrink, TextCursorInput, Trash2, Undo2, Video
} from "lucide-react";
import type { NotebookElement, NotebookPageBackground, NotebookPageType } from "@/types/domain";
import {
  createOfflineNotebookPage,
  deleteOfflineNotebookElement,
  deleteOfflineNotebookPage,
  duplicateOfflineNotebookPage,
  loadNotebookBundle,
  reorderOfflineNotebookPages,
  saveOfflineNotebookElement,
  saveOfflineNotebookFile,
  type NotebookBundle,
  type OfflineNotebookElement,
  type OfflineNotebookPage,
  updateOfflineNotebookPage
} from "@/features/offline/local-db";
import { synchronizeCloudState } from "@/features/offline/sync-queue";
import { extractPdfText } from "@/features/processing/pdf-extractor";
import { NOTEBOOK_BACKGROUNDS, NOTEBOOK_PAGE_PRESETS, getPagePreset, getYouTubeVideoId } from "@/features/notebooks/notebook-utils";
import { NotebookCanvas, type NotebookShape, type NotebookTool } from "@/features/notebooks/components/NotebookCanvas";
import { NotebookPdfBackground } from "@/features/notebooks/components/NotebookPdfBackground";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

type HistoryItem = { kind: "create" | "delete"; element: OfflineNotebookElement };

const tools: Array<{ id: NotebookTool; label: string; icon: typeof PenLine }> = [
  { id: "hand", label: "Mover", icon: Hand },
  { id: "pen", label: "Caneta", icon: PenLine },
  { id: "highlighter", label: "Marca-texto", icon: Highlighter },
  { id: "eraser", label: "Borracha", icon: Eraser },
  { id: "selection", label: "Selecionar", icon: MousePointer2 },
  { id: "text", label: "Texto", icon: TextCursorInput },
  { id: "shape", label: "Forma", icon: Shapes }
];

export function NotebookEditor({ notebookId }: { notebookId: string }) {
  const [bundle, setBundle] = useState<NotebookBundle | null>(null);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [tool, setTool] = useState<NotebookTool>("hand");
  const [shape, setShape] = useState<NotebookShape>("rectangle");
  const [color, setColor] = useState("#4f46e5");
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [controlSize, setControlSize] = useState<"compact" | "default" | "large">("default");
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [newPageOpen, setNewPageOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [redo, setRedo] = useState<HistoryItem[]>([]);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const pageSurfaceRefs = useRef(new Map<string, HTMLDivElement>());

  const refresh = useCallback(async () => {
    const next = await loadNotebookBundle(notebookId);
    setBundle(next);
    setActivePageId((current) => current && next?.pages.some((page) => page.id === current) ? current : next?.pages[0]?.id ?? null);
  }, [notebookId]);

  useEffect(() => {
    synchronizeCloudState().catch(() => undefined).finally(() => refresh().catch(() => setBundle(null)));
  }, [refresh]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea")) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) handleRedo(); else handleUndo();
        return;
      }
      if (event.key === "Delete" && selectedElementId) {
        event.preventDefault();
        removeElement(selectedElementId);
        return;
      }
      const shortcut: Record<string, NotebookTool> = { p: "pen", h: "highlighter", e: "eraser", v: "hand", t: "text" };
      if (shortcut[event.key.toLowerCase()]) setTool(shortcut[event.key.toLowerCase()]);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const activePage = bundle?.pages.find((page) => page.id === activePageId) ?? null;
  const pageElements = useMemo(() => bundle?.elements.filter((element) => element.pageId === activePageId) ?? [], [activePageId, bundle?.elements]);
  const pageElementsByPageId = useMemo(() => {
    const groups = new Map<string, NotebookElement[]>();
    (bundle?.elements ?? []).forEach((element) => groups.set(element.pageId, [...(groups.get(element.pageId) ?? []), element]));
    return groups;
  }, [bundle?.elements]);
  const filesById = useMemo(() => new Map((bundle?.files ?? []).map((file) => [file.id, file])), [bundle?.files]);
  const continuousMode = Boolean(bundle && bundle.pages.length > 1 && bundle.pages.every((page) => page.pageType !== "infinite"));
  const selectedElement = useMemo(() => pageElements.find((element) => element.id === selectedElementId) ?? null, [pageElements, selectedElementId]);
  const controlButtonClass = controlSize === "compact" ? "size-9" : controlSize === "large" ? "size-12" : "size-11";
  const controlIconSize = controlSize === "compact" ? 17 : controlSize === "large" ? 23 : 20;

  async function createPage(input: { pageType: NotebookPageType; orientation: "portrait" | "landscape" | null; backgroundType: NotebookPageBackground; width?: number; height?: number; unit?: "mm" | "px" | "world"; title?: string }) {
    const preset = getPagePreset(input.pageType);
    const useLandscape = input.orientation === "landscape" && preset.width && preset.height;
    const page = await createOfflineNotebookPage({
      notebookId,
      title: input.title,
      pageType: input.pageType,
      width: input.width ?? (useLandscape ? preset.height : preset.width),
      height: input.height ?? (useLandscape ? preset.width : preset.height),
      unit: input.unit ?? preset.unit,
      orientation: input.orientation,
      backgroundType: input.backgroundType
    });
    await refresh();
    setActivePageId(page.id);
    setNewPageOpen(false);
  }

  async function createElement(input: Omit<NotebookElement, "id" | "createdAt" | "updatedAt" | "deletedAt" | "userId" | "notebookId" | "pageId">, pageId = activePage?.id) {
    const targetPage = bundle?.pages.find((page) => page.id === pageId) ?? null;
    if (!targetPage || !bundle) return;
    const element = await saveOfflineNotebookElement({
      id: crypto.randomUUID(), pageId: targetPage.id, notebookId, userId: bundle.notebook.userId,
      ...input, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), deletedAt: null
    });
    setHistory((current) => [...current.slice(-80), { kind: "create", element }]);
    setRedo([]);
    await refresh();
  }

  async function updateElement(element: NotebookElement) {
    await saveOfflineNotebookElement({ ...element, deletedAt: null });
    await refresh();
  }

  async function resizeSelectedElement(multiplier: number) {
    if (!selectedElement || !activePage) return;
    const minDimension = activePage.pageType === "infinite" ? 28 : 0.05;
    const fontSize = Number(selectedElement.payload.fontSize ?? 18);
    await updateElement({
      ...selectedElement,
      width: selectedElement.width === null ? null : Math.max(minDimension, selectedElement.width * multiplier),
      height: selectedElement.height === null ? null : Math.max(minDimension, selectedElement.height * multiplier),
      payload: selectedElement.elementType === "text" ? { ...selectedElement.payload, fontSize: Math.max(10, Math.round(fontSize * multiplier)) } : selectedElement.payload
    });
  }

  async function changePageBackground(backgroundType: NotebookPageBackground) {
    if (!activePage || activePage.pageType === "infinite") return;
    await updateOfflineNotebookPage(activePage.id, { backgroundType });
    await refresh();
  }

  async function removeElement(id: string) {
    const element = bundle?.elements.find((item) => item.id === id);
    if (!element) return;
    await deleteOfflineNotebookElement(id);
    setHistory((current) => [...current.slice(-80), { kind: "delete", element }]);
    setRedo([]);
    setSelectedElementId(null);
    await refresh();
  }

  async function handleUndo() {
    const command = history.at(-1);
    if (!command) return;
    setHistory((current) => current.slice(0, -1));
    setRedo((current) => [...current, command]);
    if (command.kind === "create") await deleteOfflineNotebookElement(command.element.id);
    else await saveOfflineNotebookElement({ ...command.element, deletedAt: null });
    await refresh();
  }

  async function handleRedo() {
    const command = redo.at(-1);
    if (!command) return;
    setRedo((current) => current.slice(0, -1));
    setHistory((current) => [...current, command]);
    if (command.kind === "create") await saveOfflineNotebookElement({ ...command.element, deletedAt: null });
    else await deleteOfflineNotebookElement(command.element.id);
    await refresh();
  }

  async function handleImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !activePage) return;
    const stored = await saveOfflineNotebookFile({ notebookId, file, fileType: "image" });
    await createElement({ elementType: "image", x: activePage.pageType === "infinite" ? 80 : 0.18, y: activePage.pageType === "infinite" ? 80 : 0.18, width: activePage.pageType === "infinite" ? 320 : 0.46, height: activePage.pageType === "infinite" ? 220 : 0.29, rotation: 0, zIndex: nextZIndex(bundle?.elements ?? []), payload: { fileId: stored.id, alt: file.name } });
  }

  async function handlePdf(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const stored = await saveOfflineNotebookFile({ notebookId, file, fileType: "pdf" });
    const extracted = await extractPdfText(file, 2);
    const importAsPages = window.confirm(`O PDF possui ${extracted.numPages} páginas. Escolha OK para criar uma página editável por página; Cancelar insere apenas a primeira página no caderno atual.`);
    if (importAsPages) {
      for (let number = 1; number <= extracted.numPages; number += 1) {
        const page = await createOfflineNotebookPage({ notebookId, title: `${file.name.replace(/\.pdf$/i, "")} · ${number}`, pageType: "pdf", width: 210, height: 297, unit: "mm", orientation: "portrait", backgroundType: "blank", sourceType: "pdf_page", sourceFileId: stored.id, sourcePdfPage: number });
        if (number === 1) setActivePageId(page.id);
      }
    } else if (activePage) {
      await createElement({ elementType: "pdf_page", x: activePage.pageType === "infinite" ? 120 : 0.16, y: activePage.pageType === "infinite" ? 120 : 0.16, width: activePage.pageType === "infinite" ? 360 : 0.56, height: activePage.pageType === "infinite" ? 500 : 0.6, rotation: 0, zIndex: nextZIndex(bundle?.elements ?? []), payload: { fileId: stored.id, name: file.name, pageNumber: 1 } });
    }
    await refresh();
  }

  async function addYouTube() {
    if (!activePage) return;
    const url = window.prompt("Cole o link do YouTube");
    if (!url) return;
    const videoId = getYouTubeVideoId(url);
    if (!videoId) { window.alert("Esse link do YouTube não é válido."); return; }
    await createElement({ elementType: "youtube", x: activePage.pageType === "infinite" ? 100 : 0.18, y: activePage.pageType === "infinite" ? 100 : 0.18, width: activePage.pageType === "infinite" ? 480 : 0.56, height: activePage.pageType === "infinite" ? 270 : 0.315, rotation: 0, zIndex: nextZIndex(bundle?.elements ?? []), payload: { videoId, title: "Vídeo do YouTube" } });
  }

  async function movePage(page: OfflineNotebookPage, direction: -1 | 1) {
    const pages = bundle?.pages ?? [];
    const index = pages.findIndex((item) => item.id === page.id);
    const destination = index + direction;
    if (destination < 0 || destination >= pages.length) return;
    const ordered = [...pages];
    [ordered[index], ordered[destination]] = [ordered[destination], ordered[index]];
    await reorderOfflineNotebookPages(notebookId, ordered.map((item) => item.id));
    await refresh();
  }

  function selectPage(pageId: string) {
    setActivePageId(pageId);
    setSelectedElementId(null);
    if (continuousMode) pageSurfaceRefs.current.get(pageId)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  if (!bundle) return <div className="grid min-h-[60vh] place-items-center"><p className="text-slate-600">Carregando caderno...</p></div>;

  return (
    <div className={focusMode ? "fixed inset-0 z-50 bg-slate-100" : "min-h-[calc(100dvh-4rem)]"}>
      <div className="flex h-[calc(100dvh-4rem)] min-h-[620px] flex-col bg-slate-100 md:h-[100dvh]">
        <header className="flex min-h-16 items-center gap-3 border-b border-border bg-white px-3 md:min-h-20 md:px-6">
          <Link href="/notebooks" className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-700 hover:bg-primary-50" aria-label="Voltar aos cadernos"><ArrowLeft size={22} /></Link>
          <div className="min-w-0 flex-1"><p className="truncate text-base font-bold md:text-lg">{bundle.notebook.title}</p><p className="text-xs text-slate-500">{activePage ? activePage.title : "Nenhuma página"}</p></div>
          <div className="hidden items-center gap-1 sm:flex"><ThemeToggle /><button className="toolbar-button" title="Desfazer" onClick={handleUndo} disabled={!history.length}><Undo2 size={19} /></button><button className="toolbar-button" title="Refazer" onClick={handleRedo} disabled={!redo.length}><Redo2 size={19} /></button><button className="toolbar-button" title={focusMode ? "Sair do foco" : "Modo foco"} onClick={() => setFocusMode((value) => !value)}>{focusMode ? <Minimize2 size={19} /> : <Maximize2 size={19} />}</button></div>
          <button className="toolbar-button" title="Mais ações"><MoreHorizontal size={20} /></button>
        </header>

        <div className="flex min-h-0 flex-1">
          {!focusMode ? <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-white md:flex"><div className="flex items-center justify-between border-b border-border p-3"><span className="text-sm font-bold">{continuousMode ? "Documento" : "Páginas"}</span><button className="toolbar-button" title="Nova página" onClick={() => setNewPageOpen(true)}><Plus size={19} /></button></div><div className="min-h-0 flex-1 overflow-y-auto p-3">{bundle.pages.map((page, index) => { const sourceFile = page.sourceFileId ? filesById.get(page.sourceFileId) : null; return <button key={page.id} type="button" onClick={() => selectPage(page.id)} className={`mb-3 w-full rounded-lg border p-2 text-left transition ${page.id === activePageId ? "border-primary bg-primary-50" : "border-border hover:bg-slate-50"}`}><div className={`relative mb-2 aspect-[3/4] w-full overflow-hidden rounded border ${page.pageType === "infinite" ? "notebook-infinite-surface bg-white" : page.backgroundType === "dark" ? "bg-slate-800" : "bg-white"}`} style={page.backgroundType === "grid" ? { backgroundImage: "linear-gradient(#dbe4f0 1px,transparent 1px),linear-gradient(90deg,#dbe4f0 1px,transparent 1px)", backgroundSize: "12px 12px" } : undefined}>{page.sourceType === "pdf_page" && sourceFile?.blob ? <NotebookPdfBackground file={sourceFile.blob} pageNumber={page.sourcePdfPage ?? 1} zoom={1} /> : page.pageType === "pdf" ? <FileText className="m-3 text-red-500" size={20} /> : null}</div><span className="block truncate text-xs font-semibold">{index + 1}. {page.title}</span></button>; })}</div></aside> : null}

          <section className="relative flex min-w-0 flex-1 flex-col">
            <div className="flex min-h-14 items-center gap-1 overflow-x-auto border-b border-border bg-white px-2 py-1.5 md:justify-center">
              {tools.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" onClick={() => setTool(item.id)} title={item.label} aria-label={item.label} className={`flex ${controlButtonClass} shrink-0 items-center justify-center rounded-lg transition ${tool === item.id ? "bg-primary text-white" : "text-slate-700 hover:bg-primary-50"}`}><Icon size={controlIconSize} /></button>; })}
              {tool === "shape" ? <select aria-label="Tipo de forma" className="h-10 shrink-0 rounded-lg border border-border bg-white px-2 text-xs font-bold text-slate-700" value={shape} onChange={(event) => setShape(event.target.value as NotebookShape)}><option value="rectangle">Retângulo</option><option value="circle">Círculo</option><option value="triangle">Triângulo</option><option value="line">Linha</option></select> : null}
              <span className="mx-1 h-7 w-px shrink-0 bg-border" />
              <input type="color" value={color} onChange={(event) => setColor(event.target.value)} aria-label="Cor da anotação" className="size-10 shrink-0 cursor-pointer rounded-lg border border-border p-1" />
              <label className="hidden shrink-0 items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 sm:flex"><span>{strokeWidth}px</span><input className="w-16 accent-primary" type="range" min={2} max={18} value={strokeWidth} onChange={(event) => setStrokeWidth(Number(event.target.value))} /></label>
              {activePage?.pageType !== "infinite" ? <select aria-label="Fundo da página" title="Fundo da página" value={activePage?.backgroundType ?? "blank"} onChange={(event) => changePageBackground(event.target.value as NotebookPageBackground)} className="h-10 shrink-0 rounded-lg border border-border bg-white px-2 text-xs font-bold text-slate-700"><option value="blank">Sem pauta</option><option value="ruled">Pauta</option><option value="grid">Grade</option><option value="dotted">Pontos</option><option value="dark">Escuro</option></select> : null}
              <select aria-label="Tamanho dos ícones" title="Tamanho dos ícones" value={controlSize} onChange={(event) => setControlSize(event.target.value as "compact" | "default" | "large")} className="h-10 shrink-0 rounded-lg border border-border bg-white px-2 text-xs font-bold text-slate-700"><option value="compact">Ícones P</option><option value="default">Ícones M</option><option value="large">Ícones G</option></select>
              {selectedElement ? <><button className="toolbar-button shrink-0" title="Diminuir item selecionado" aria-label="Diminuir item selecionado" onClick={() => resizeSelectedElement(0.85)}><Shrink size={18} /></button><button className="toolbar-button shrink-0" title="Aumentar item selecionado" aria-label="Aumentar item selecionado" onClick={() => resizeSelectedElement(1.18)}><Expand size={18} /></button></> : null}
              <button className="toolbar-button shrink-0" title="Adicionar imagem" onClick={() => imageInputRef.current?.click()}><ImagePlus size={19} /></button>
              <button className="toolbar-button shrink-0" title="Importar PDF" onClick={() => pdfInputRef.current?.click()}><FileText size={19} /></button>
              <button className="toolbar-button shrink-0" title="Adicionar vídeo do YouTube" onClick={addYouTube}><Video size={19} /></button>
              <input ref={imageInputRef} className="hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImage} />
              <input ref={pdfInputRef} className="hidden" type="file" accept="application/pdf" onChange={handlePdf} />
            </div>
            {continuousMode ? <div className="notebook-workspace min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 md:p-10"><div className="mx-auto flex max-w-[1080px] flex-col gap-8 pb-12">{bundle.pages.map((page) => <div key={page.id} ref={(node) => { if (node) pageSurfaceRefs.current.set(page.id, node); else pageSurfaceRefs.current.delete(page.id); }} className="scroll-mt-6"><NotebookCanvas page={page} elements={pageElementsByPageId.get(page.id) ?? []} files={bundle.files} tool={tool} shape={shape} color={color} width={strokeWidth} selectedElementId={selectedElementId} onCreateElement={createElement} onUpdateElement={updateElement} onDeleteElement={removeElement} onSelectElement={setSelectedElementId} onViewportChange={(viewport) => updateOfflineNotebookPage(page.id, { viewportX: viewport.x, viewportY: viewport.y, viewportZoom: viewport.zoom }).then(refresh)} embedded onActivate={() => setActivePageId(page.id)} /></div>)}</div></div> : activePage ? <NotebookCanvas page={activePage} elements={pageElements} files={bundle.files} tool={tool} shape={shape} color={color} width={strokeWidth} selectedElementId={selectedElementId} onCreateElement={createElement} onUpdateElement={updateElement} onDeleteElement={removeElement} onSelectElement={setSelectedElementId} onViewportChange={(viewport) => updateOfflineNotebookPage(activePage.id, { viewportX: viewport.x, viewportY: viewport.y, viewportZoom: viewport.zoom }).then(refresh)} /> : <div className="grid flex-1 place-items-center"><div className="text-center"><LibraryBig className="mx-auto text-primary" size={36} /><h2 className="mt-3 text-xl font-bold">Crie a primeira página</h2><button className="mt-4 rounded-lg bg-primary px-4 py-3 font-semibold text-white" onClick={() => setNewPageOpen(true)}>Nova página</button></div></div>}
          </section>

          {!focusMode ? <aside className="hidden w-60 shrink-0 border-l border-border bg-white xl:block"><div className="border-b border-border p-4"><p className="text-sm font-bold">Página atual</p><p className="mt-1 text-xs text-slate-500">{activePage ? `${activePage.pageType === "infinite" ? "Canvas infinito" : activePage.pageType.toUpperCase()} · ${activePage.backgroundType}` : ""}</p></div><div className="space-y-3 p-4"><button className="w-full rounded-lg border border-border px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setNewPageOpen(true)}><Plus className="mr-2 inline" size={16} />Nova página</button>{activePage ? <><button className="w-full rounded-lg border border-border px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={async () => { const copy = await duplicateOfflineNotebookPage(activePage.id); await refresh(); if (copy) setActivePageId(copy.id); }}><Copy className="mr-2 inline" size={16} />Duplicar</button><div className="grid grid-cols-2 gap-2"><button className="rounded-lg border border-border py-2 text-slate-700 hover:bg-slate-50" onClick={() => movePage(activePage, -1)} title="Mover página para cima"><ChevronUp className="mx-auto" size={18} /></button><button className="rounded-lg border border-border py-2 text-slate-700 hover:bg-slate-50" onClick={() => movePage(activePage, 1)} title="Mover página para baixo"><ChevronDown className="mx-auto" size={18} /></button></div><button className="w-full rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-danger hover:bg-red-50" onClick={async () => { if (window.confirm("Excluir esta página?")) { await deleteOfflineNotebookPage(activePage.id); await refresh(); } }}><Trash2 className="mr-2 inline" size={16} />Excluir página</button></> : null}</div></aside> : null}
        </div>
        {!focusMode ? <div className="flex min-h-14 items-center gap-2 border-t border-border bg-white px-3 md:hidden"><select aria-label="Página atual" className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-white px-2 text-sm font-semibold" value={activePageId ?? ""} onChange={(event) => selectPage(event.target.value)}>{bundle.pages.map((page, index) => <option key={page.id} value={page.id}>{index + 1}. {page.title}</option>)}</select><button className="toolbar-button" title="Nova página" onClick={() => setNewPageOpen(true)}><Plus size={18} /></button><button className="toolbar-button" title="Modo foco" onClick={() => setFocusMode(true)}><Maximize2 size={18} /></button></div> : null}
      </div>
      {newPageOpen ? <NewNotebookPageDialog onClose={() => setNewPageOpen(false)} onCreate={createPage} /> : null}
    </div>
  );
}

function NewNotebookPageDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (input: { pageType: NotebookPageType; orientation: "portrait" | "landscape" | null; backgroundType: NotebookPageBackground; width?: number; height?: number; unit?: "mm" | "px" | "world"; title?: string }) => void }) {
  const [pageType, setPageType] = useState<NotebookPageType>("a4");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [backgroundType, setBackgroundType] = useState<NotebookPageBackground>("ruled");
  const [width, setWidth] = useState(210);
  const [height, setHeight] = useState(297);
  const preset = getPagePreset(pageType);
  const infinite = pageType === "infinite";
  return <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Nova página"><div className="grid max-h-[90dvh] w-full max-w-4xl overflow-auto rounded-lg bg-white shadow-2xl md:grid-cols-[1.25fr_.75fr]"><div className="p-6"><div className="flex items-start justify-between"><div><h2 className="text-2xl font-bold">Nova página</h2><p className="mt-1 text-slate-600">Escolha o formato que melhor serve ao estudo.</p></div><button className="toolbar-button" onClick={onClose} aria-label="Fechar"><Trash2 size={18} /></button></div><div className="mt-6"><p className="text-sm font-bold">Tipo</p><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{NOTEBOOK_PAGE_PRESETS.map((item) => <button key={item.id} type="button" onClick={() => { setPageType(item.id); if (item.width) setWidth(item.width); if (item.height) setHeight(item.height); }} className={`flex min-h-14 items-center rounded-lg border px-3 text-left text-sm font-semibold leading-none whitespace-nowrap ${pageType === item.id ? "border-primary bg-primary-50 text-primary" : "border-border hover:bg-slate-50"}`}>{item.label}</button>)}</div></div>{!infinite ? <><div className="mt-6"><p className="text-sm font-bold">Orientação</p><div className="mt-3 flex gap-2"><button className={`min-h-11 rounded-lg border px-4 text-sm font-semibold leading-none whitespace-nowrap ${orientation === "portrait" ? "border-primary bg-primary-50 text-primary" : "border-border"}`} onClick={() => setOrientation("portrait")}>Retrato</button><button className={`min-h-11 rounded-lg border px-4 text-sm font-semibold leading-none whitespace-nowrap ${orientation === "landscape" ? "border-primary bg-primary-50 text-primary" : "border-border"}`} onClick={() => setOrientation("landscape")}>Paisagem</button></div></div><div className="mt-6"><p className="text-sm font-bold">Fundo</p><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">{NOTEBOOK_BACKGROUNDS.map((item) => <button key={item.id} type="button" onClick={() => setBackgroundType(item.id)} className={`flex min-h-12 items-center justify-center rounded-lg border px-2 text-center text-xs font-semibold leading-none whitespace-nowrap ${backgroundType === item.id ? "border-primary bg-primary-50 text-primary" : "border-border"}`}>{item.label}</button>)}</div></div>{pageType === "custom" ? <div className="mt-6 grid grid-cols-2 gap-3"><label className="text-sm font-semibold">Largura<input type="number" value={width} onChange={(event) => setWidth(Number(event.target.value))} className="mt-2 min-h-11 w-full rounded-lg border border-border px-3" /></label><label className="text-sm font-semibold">Altura<input type="number" value={height} onChange={(event) => setHeight(Number(event.target.value))} className="mt-2 min-h-11 w-full rounded-lg border border-border px-3" /></label></div> : null}</> : <p className="mt-6 rounded-lg bg-primary-50 p-4 text-sm text-primary">O canvas infinito é sempre branco e livre.</p>}</div><div className="flex flex-col justify-between border-t border-border bg-slate-50 p-6 md:border-l md:border-t-0"><div><p className="text-xs font-bold uppercase text-slate-500">Prévia</p><div className={`mx-auto mt-8 flex w-48 items-center justify-center rounded border border-border bg-white text-center text-sm font-semibold text-slate-500 shadow-sm ${infinite ? "notebook-infinite-surface aspect-video" : ""}`} style={infinite ? undefined : { aspectRatio: `${(orientation === "landscape" ? preset.height : preset.width) ?? width}/${(orientation === "landscape" ? preset.width : preset.height) ?? height}` }}>{infinite ? "Canvas infinito" : `${preset.label} · ${backgroundType}`}</div></div><div className="mt-8 flex justify-end gap-3"><button className="min-h-12 rounded-lg px-4 font-semibold text-slate-700 hover:bg-white" onClick={onClose}>Cancelar</button><button className="min-h-12 rounded-lg bg-primary px-5 font-semibold text-white" onClick={() => onCreate({ pageType, orientation: infinite ? null : orientation, backgroundType: infinite ? "blank" : backgroundType, width: pageType === "custom" ? width : undefined, height: pageType === "custom" ? height : undefined, unit: pageType === "custom" ? "mm" : undefined })}>Criar página</button></div></div></div></div>;
}

function nextZIndex(elements: NotebookElement[]) { return elements.reduce((max, element) => Math.max(max, element.zIndex), 0) + 1; }
