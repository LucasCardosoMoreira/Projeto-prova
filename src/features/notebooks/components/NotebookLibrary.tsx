"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, FileUp, FolderPlus, LoaderCircle, MoreHorizontal, Search, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LibraryLoadingState } from "@/components/ui/library-loading-state";
import { createOfflineNotebook, createOfflineNotebookPage, deleteOfflineNotebook, loadLocalNotebooks, saveOfflineNotebookFile, type OfflineNotebook, updateOfflineNotebook } from "@/features/offline/local-db";
import { synchronizeCloudState } from "@/features/offline/sync-queue";
import { NOTEBOOK_COVER_TEMPLATES, notebookCoverStyle } from "@/features/notebooks/notebook-utils";
import { extractPdfText } from "@/features/processing/pdf-extractor";

const coverColors = ["#4f46e5", "#0f766e", "#2563eb", "#be123c", "#a16207", "#334155"];

export function NotebookLibrary() {
  const [notebooks, setNotebooks] = useState<OfflineNotebook[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "favorites" | "recent">("all");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [coverMode, setCoverMode] = useState<"color" | "template">("color");
  const [coverValue, setCoverValue] = useState(coverColors[0]);
  const [templateValue, setTemplateValue] = useState<(typeof NOTEBOOK_COVER_TEMPLATES)[number]["id"]>(NOTEBOOK_COVER_TEMPLATES[0].id);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number; title: string } | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const refresh = () => loadLocalNotebooks().then(setNotebooks).catch(() => setNotebooks([]));

  useEffect(() => {
    let active = true;
    const syncPromise = synchronizeCloudState().catch(() => undefined);

    async function load() {
      const local = await loadLocalNotebooks().catch(() => [] as OfflineNotebook[]);
      if (!active) return;
      setNotebooks(local);
      if (local.length > 0) setLoading(false);

      await syncPromise;
      const synchronized = await loadLocalNotebooks().catch(() => local);
      if (!active) return;
      setNotebooks(synchronized);
      setLoading(false);
    }

    load().catch(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const visibleNotebooks = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return notebooks.filter((notebook) => {
      if (filter === "favorites" && !notebook.isFavorite) return false;
      if (normalized && ![notebook.title, notebook.description, notebook.category].filter(Boolean).join(" ").toLowerCase().includes(normalized)) return false;
      return true;
    });
  }, [filter, notebooks, query]);

  async function createNotebook() {
    if (!title.trim()) return;
    const notebook = await createOfflineNotebook({ title, description, category, coverType: coverMode, coverValue: coverMode === "template" ? templateValue : coverValue });
    setCreating(false);
    setTitle("");
    setDescription("");
    setCategory("");
    setCoverMode("color");
    setCoverValue(coverColors[0]);
    setTemplateValue(NOTEBOOK_COVER_TEMPLATES[0].id);
    await refresh();
    window.location.assign(`/notebooks/${notebook.id}`);
  }

  async function importPdfAsNotebook(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const title = file.name.replace(/\.pdf$/i, "").trim() || "Caderno em PDF";
    setImportProgress({ current: 0, total: 0, title });
    try {
      const document = await extractPdfText(file, 1);
      const total = Math.max(document.numPages, 1);
      setImportProgress({ current: 0, total, title });

      const notebook = await createOfflineNotebook({ title, description: `PDF importado com ${total} página${total === 1 ? "" : "s"}`, category: "PDF", coverType: "template", coverValue: "study-blue" });
      const storedFile = await saveOfflineNotebookFile({ notebookId: notebook.id, file, fileType: "pdf" });

      for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
        await createOfflineNotebookPage({
          notebookId: notebook.id,
          title: `Página ${pageNumber}`,
          pageType: "pdf",
          width: 210,
          height: 297,
          unit: "mm",
          orientation: "portrait",
          backgroundType: "blank",
          sourceType: "pdf_page",
          sourceFileId: storedFile.id,
          sourcePdfPage: pageNumber
        });
        setImportProgress({ current: pageNumber, total, title });
      }

      await refresh();
      window.location.assign(`/notebooks/${notebook.id}`);
    } catch {
      setImportProgress(null);
      window.alert("Não foi possível transformar este arquivo em caderno. Verifique se o PDF abre normalmente e tente outra vez.");
      await refresh();
    }
  }

  async function toggleFavorite(notebook: OfflineNotebook) {
    await updateOfflineNotebook(notebook.id, { isFavorite: !notebook.isFavorite });
    refresh();
  }

  async function removeNotebook(notebook: OfflineNotebook) {
    if (!window.confirm(`Excluir o caderno "${notebook.title}"?`)) return;
    await deleteOfflineNotebook(notebook.id);
    refresh();
  }

  if (loading) return <LibraryLoadingState label="Carregando seus cadernos..." />;

  return (
    <div className="mx-auto max-w-[1480px] space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary">Seu espaço de estudo</p>
          <h1 className="mt-1 text-4xl font-bold">Meus cadernos</h1>
          <p className="mt-2 text-lg text-slate-600">Organize suas anotações, PDFs e mapas de estudo em um só lugar.</p>
        </div>
        <div className="flex flex-wrap gap-2"><Button variant="secondary" icon={<FileUp size={19} />} onClick={() => pdfInputRef.current?.click()}>Importar PDF</Button><Button icon={<FolderPlus size={19} />} onClick={() => setCreating(true)}>Novo caderno</Button></div>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <label className="relative block w-full md:max-w-md">
          <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={21} />
          <input className="min-h-12 w-full rounded-lg border border-border bg-white pl-12 pr-4 outline-none ring-primary/20 focus:ring-4" placeholder="Pesquisar cadernos..." value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="flex overflow-x-auto rounded-lg border border-border bg-white p-1">
          {(["all", "favorites", "recent"] as const).map((item) => (
            <button key={item} type="button" onClick={() => setFilter(item)} className={`min-h-10 whitespace-nowrap rounded-md px-4 text-sm font-semibold ${filter === item ? "bg-primary text-white" : "text-slate-600 hover:bg-primary-50"}`}>
              {item === "all" ? "Todos" : item === "favorites" ? "Favoritos" : "Recentes"}
            </button>
          ))}
        </div>
      </div>

      {visibleNotebooks.length ? (
        <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {visibleNotebooks.map((notebook) => (
            <Card key={notebook.id} className="group relative overflow-hidden p-0">
              <Link href={`/notebooks/${notebook.id}`} className="block p-5">
                <div className="flex h-36 items-end rounded-lg p-5 text-white shadow-inner" style={notebookCoverStyle(notebook.coverType, notebook.coverValue)}>
                  <BookOpen size={34} />
                  <span className="ml-3 text-xl font-bold">{notebook.title}</span>
                </div>
                <div className="pt-4">
                  <h2 className="truncate text-xl font-bold">{notebook.title}</h2>
                  <p className="mt-1 min-h-5 truncate text-sm text-slate-600">{notebook.description || notebook.category || "Caderno de estudos"}</p>
                  <p className="mt-3 text-sm font-medium text-slate-500">Atualizado {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(notebook.updatedAt))}</p>
                </div>
              </Link>
              <div className="absolute right-3 top-3 flex gap-1">
                <button type="button" className="flex size-10 items-center justify-center rounded-lg bg-surface/90 text-slate-700 shadow-sm" aria-label="Favoritar caderno" onClick={() => toggleFavorite(notebook)}>
                  <Star size={18} fill={notebook.isFavorite ? "currentColor" : "none"} className={notebook.isFavorite ? "text-amber-500" : ""} />
                </button>
                <button type="button" className="flex size-10 items-center justify-center rounded-lg bg-surface/90 text-slate-700 shadow-sm" aria-label="Excluir caderno" onClick={() => removeNotebook(notebook)}>
                  <Trash2 size={18} />
                </button>
              </div>
            </Card>
          ))}
        </section>
      ) : (
        <Card className="p-10 text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-lg bg-primary-50 text-primary"><BookOpen size={30} /></span>
          <h2 className="mt-5 text-2xl font-bold">Seu primeiro caderno começa aqui</h2>
          <p className="mx-auto mt-2 max-w-lg text-slate-600">Crie páginas, faça anotações livres e reúna PDFs da sua preparação.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3"><Button variant="secondary" icon={<FileUp size={19} />} onClick={() => pdfInputRef.current?.click()}>Importar PDF</Button><Button icon={<FolderPlus size={19} />} onClick={() => setCreating(true)}>Criar caderno</Button></div>
        </Card>
      )}

      {creating ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Novo caderno">
          <Card className="w-full max-w-xl p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4"><div><h2 className="text-2xl font-bold">Novo caderno</h2><p className="mt-1 text-slate-600">Escolha uma capa simples e comece a estudar.</p></div><MoreHorizontal className="text-slate-400" /></div>
            <div className="mt-6 space-y-4">
              <label className="block text-sm font-semibold">Nome<input autoFocus className="mt-2 min-h-12 w-full rounded-lg border border-border px-3 outline-none ring-primary/20 focus:ring-4" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Banco de Dados" /></label>
              <label className="block text-sm font-semibold">Descrição opcional<input className="mt-2 min-h-12 w-full rounded-lg border border-border px-3 outline-none ring-primary/20 focus:ring-4" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Aulas, exercícios e revisões" /></label>
              <label className="block text-sm font-semibold">Categoria opcional<input className="mt-2 min-h-12 w-full rounded-lg border border-border px-3 outline-none ring-primary/20 focus:ring-4" value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Concurso, faculdade ou pessoal" /></label>
              <div><p className="text-sm font-semibold">Capa</p><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => setCoverMode("color")} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${coverMode === "color" ? "border-primary bg-primary-50 text-primary" : "border-border text-slate-600"}`}>Cor sólida</button><button type="button" onClick={() => setCoverMode("template")} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${coverMode === "template" ? "border-primary bg-primary-50 text-primary" : "border-border text-slate-600"}`}>Modelo</button></div>{coverMode === "color" ? <div className="mt-3 flex flex-wrap items-center gap-3">{coverColors.map((color) => <button key={color} type="button" onClick={() => setCoverValue(color)} aria-label={`Capa ${color}`} className={`size-10 rounded-full border-4 ${coverValue === color ? "border-slate-950" : "border-white"}`} style={{ backgroundColor: color }} />)}<label className="relative flex size-10 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-slate-400 bg-white text-xs font-bold text-slate-500" title="Escolher outra cor"><span>+</span><input aria-label="Escolher cor da capa" type="color" value={coverValue} onChange={(event) => setCoverValue(event.target.value)} className="absolute inset-0 cursor-pointer opacity-0" /></label></div> : <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{NOTEBOOK_COVER_TEMPLATES.map((template) => <button key={template.id} type="button" onClick={() => setTemplateValue(template.id)} className={`h-20 rounded-lg border-2 p-2 text-left text-xs font-bold text-white ${templateValue === template.id ? "border-slate-950 ring-2 ring-primary/25" : "border-white"}`} style={{ background: template.background }}><span className="rounded bg-black/20 px-1.5 py-1">{template.label}</span></button>)}</div>}</div>
            </div>
            <div className="mt-7 flex justify-end gap-3"><Button variant="secondary" onClick={() => setCreating(false)}>Cancelar</Button><Button disabled={!title.trim()} onClick={createNotebook}>Criar caderno</Button></div>
          </Card>
        </div>
      ) : null}
      <input ref={pdfInputRef} className="hidden" type="file" accept="application/pdf,.pdf" onChange={importPdfAsNotebook} />
      {importProgress ? <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-sm" role="status" aria-live="polite"><Card className="w-full max-w-md p-7 text-center shadow-2xl"><span className="mx-auto flex size-14 items-center justify-center rounded-lg bg-primary-50 text-primary"><LoaderCircle className="animate-spin" size={28} /></span><h2 className="mt-5 text-xl font-bold">Criando caderno em PDF</h2><p className="mt-2 truncate text-sm text-slate-600">{importProgress.title}</p><div className="mt-6 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${importProgress.total ? Math.round((importProgress.current / importProgress.total) * 100) : 8}%` }} /></div><p className="mt-3 text-sm font-semibold text-slate-700">{importProgress.total ? `${importProgress.current} de ${importProgress.total} páginas prontas` : "Lendo o PDF..."}</p></Card></div> : null}
    </div>
  );
}
