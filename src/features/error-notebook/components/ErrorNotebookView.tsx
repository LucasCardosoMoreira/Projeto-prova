"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  GraduationCap,
  MessageSquare,
  RotateCcw,
  Search,
  Trash2,
  TriangleAlert,
  XCircle
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import {
  deleteErrorNotebookItem,
  loadErrorNotebookItems,
  updateErrorNotebookItem,
  type OfflineErrorNotebookItem
} from "@/features/offline/local-db";
import type { ErrorNotebookStatus } from "@/types/domain";
import { cn } from "@/utils/cn";

type ItemWithExam = OfflineErrorNotebookItem & {
  examTitle?: string;
  organization?: string | null;
  year?: number | null;
};

export function ErrorNotebookView() {
  const [items, setItems] = useState<ItemWithExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<ErrorNotebookStatus | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [notesText, setNotesText] = useState("");

  useEffect(() => {
    loadItems();
  }, []);

  async function loadItems() {
    try {
      const data = await loadErrorNotebookItems();
      setItems(data);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  async function handleStatusChange(id: string, newStatus: ErrorNotebookStatus) {
    await updateErrorNotebookItem(id, { status: newStatus });
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, status: newStatus } : item))
    );
  }

  async function handleDelete(id: string) {
    await deleteErrorNotebookItem(id);
    setItems((current) => current.filter((item) => item.id !== id));
  }

  async function handleSaveNotes(id: string) {
    await updateErrorNotebookItem(id, { notes: notesText.trim() || null });
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, notes: notesText.trim() || null } : item))
    );
    setEditingNotesId(null);
  }

  function startEditingNotes(item: ItemWithExam) {
    setEditingNotesId(item.id);
    setNotesText(item.notes ?? "");
  }

  const filteredItems = useMemo(() => {
    let result = items;

    if (statusFilter !== "all") {
      result = result.filter((item) => item.status === statusFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (item) =>
          item.examTitle?.toLowerCase().includes(q) ||
          item.organization?.toLowerCase().includes(q) ||
          item.notes?.toLowerCase().includes(q) ||
          `questão ${item.questionNumber}`.includes(q)
      );
    }

    return result;
  }, [items, statusFilter, searchQuery]);

  const pendingCount = useMemo(() => items.filter((i) => i.status === "pending_review").length, [items]);
  const reviewedCount = useMemo(() => items.filter((i) => i.status === "reviewed").length, [items]);
  const masteredCount = useMemo(() => items.filter((i) => i.status === "mastered").length, [items]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1480px] p-8 text-center">
        <div className="mx-auto mb-4 size-10 animate-spin rounded-full border-4 border-primary-100 border-t-primary" />
        <p className="font-semibold text-slate-700">Carregando caderno de erros...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1480px] space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex items-center gap-2 text-warning font-semibold text-sm">
            <TriangleAlert size={18} />
            <span>Revisão Estratégica</span>
          </div>
          <h1 className="mt-2 text-4xl font-bold text-slate-950 md:text-5xl">Caderno de Erros</h1>
          <p className="mt-2 text-lg text-slate-600">
            Aprenda com seus erros. Revise questões incorretas diretamente no caderno de prova original.
          </p>
        </div>

        <div className="flex gap-3">
          <ButtonLink href="/exams" variant="secondary" icon={<BookOpen size={18} />}>
            Minhas provas
          </ButtonLink>
        </div>
      </div>

      {/* Cards de Métricas */}
      <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          icon={<XCircle className="text-danger" size={24} />}
          label="Total de Erros"
          value={String(items.length)}
          description="Acumulado em todas as provas"
        />
        <MetricCard
          icon={<Clock className="text-warning" size={24} />}
          label="Pendentes de Revisão"
          value={String(pendingCount)}
          description="Aguardando estudo ou releitura"
        />
        <MetricCard
          icon={<CheckCircle className="text-info" size={24} />}
          label="Revisados"
          value={String(reviewedCount)}
          description="Já analisados pelo menos uma vez"
        />
        <MetricCard
          icon={<GraduationCap className="text-success" size={24} />}
          label="Dominados"
          value={String(masteredCount)}
          description="Conteúdo fixado com sucesso"
        />
      </section>

      {/* Barra de Filtros e Busca */}
      <Card className="p-4 md:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2">
            <FilterTab
              active={statusFilter === "all"}
              label={`Todos (${items.length})`}
              onClick={() => setStatusFilter("all")}
            />
            <FilterTab
              active={statusFilter === "pending_review"}
              label={`Pendentes (${pendingCount})`}
              onClick={() => setStatusFilter("pending_review")}
              tone="warning"
            />
            <FilterTab
              active={statusFilter === "reviewed"}
              label={`Revisados (${reviewedCount})`}
              onClick={() => setStatusFilter("reviewed")}
              tone="info"
            />
            <FilterTab
              active={statusFilter === "mastered"}
              label={`Dominados (${masteredCount})`}
              onClick={() => setStatusFilter("mastered")}
              tone="success"
            />
          </div>

          <div className="relative min-w-[260px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Buscar por prova ou nota..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 w-full rounded-lg border border-border bg-white pl-9 pr-3 text-sm outline-none ring-primary/20 transition focus:ring-4"
            />
          </div>
        </div>
      </Card>

      {/* Lista de Itens do Caderno de Erros */}
      <section className="space-y-4">
        {filteredItems.map((item) => (
          <Card key={item.id} className="p-5 transition hover:border-slate-300">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded-lg bg-red-100 px-3 py-1 text-sm font-bold text-danger">
                    Questão {String(item.questionNumber).padStart(2, "0")}
                  </span>
                  <StatusSelect
                    value={item.status}
                    onChange={(val) => handleStatusChange(item.id, val)}
                  />
                  <span className="text-sm font-semibold text-slate-500">
                    {item.organization ? `${item.organization} · ` : ""}
                    {item.year ? `${item.year} · ` : ""}
                    {item.examTitle}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-sm pt-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-500">Sua resposta:</span>
                    <span className="font-bold text-danger">{item.userAnswer ?? "Em branco"}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-500">Gabarito correto:</span>
                    <span className="font-bold text-success">{item.correctAnswer ?? "—"}</span>
                  </div>
                </div>

                {/* Bloco de notas do aluno */}
                {editingNotesId === item.id ? (
                  <div className="mt-3 space-y-2">
                    <textarea
                      value={notesText}
                      onChange={(e) => setNotesText(e.target.value)}
                      placeholder="Adicione um lembrete ou explicação de por que errou essa questão..."
                      className="w-full rounded-lg border border-border p-3 text-sm outline-none ring-primary/20 transition focus:ring-4"
                      rows={3}
                    />
                    <div className="flex gap-2">
                      <Button className="min-h-9 px-3 py-1 text-xs" onClick={() => handleSaveNotes(item.id)}>
                        Salvar nota
                      </Button>
                      <Button className="min-h-9 px-3 py-1 text-xs" variant="ghost" onClick={() => setEditingNotesId(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2">
                    {item.notes ? (
                      <div
                        onClick={() => startEditingNotes(item)}
                        className="group flex cursor-pointer items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700 border border-slate-200/60 hover:bg-slate-100 transition"
                      >
                        <MessageSquare size={16} className="mt-0.5 shrink-0 text-slate-400 group-hover:text-primary" />
                        <span className="flex-1">{item.notes}</span>
                        <span className="text-xs font-semibold text-primary opacity-0 group-hover:opacity-100 transition">
                          Editar
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEditingNotes(item)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-primary transition"
                      >
                        <MessageSquare size={14} />
                        <span>Adicionar nota de estudo</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Ações */}
              <div className="flex items-center gap-2 self-end lg:self-center">
                <ButtonLink
                  href={`/exams/${item.examId}/review`}
                  className="min-h-9 px-3 py-1 text-xs"
                  icon={<ExternalLink size={16} />}
                >
                  Abrir no PDF
                </ButtonLink>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  title="Remover do caderno de erros"
                  aria-label="Remover do caderno de erros"
                  className="flex size-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-danger transition"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>
          </Card>
        ))}

        {filteredItems.length === 0 && (
          <Card className="p-12 text-center">
            <CheckCircle2 className="mx-auto text-success" size={48} />
            <h2 className="mt-4 text-2xl font-bold">Nenhum erro encontrado</h2>
            <p className="mt-2 text-slate-600">
              {items.length === 0
                ? "Ao finalizar simulados e provas, suas questões incorretas serão organizadas aqui automaticamente."
                : "Nenhuma questão corresponde ao filtro selecionado."}
            </p>
            <ButtonLink href="/exams/new" className="mt-6">
              Fazer novo simulado
            </ButtonLink>
          </Card>
        )}
      </section>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  description
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  description: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold text-slate-950">{value}</p>
          <p className="mt-1 text-xs text-slate-600">{description}</p>
        </div>
        <span className="flex size-12 items-center justify-center rounded-full bg-slate-100">
          {icon}
        </span>
      </div>
    </Card>
  );
}

function FilterTab({
  active,
  label,
  onClick,
  tone
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  tone?: "warning" | "info" | "success";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-lg px-3.5 py-2 text-sm font-semibold transition",
        active
          ? "bg-primary text-white shadow-sm"
          : "bg-slate-100 text-slate-700 hover:bg-slate-200",
        !active && tone === "warning" && "text-warning",
        !active && tone === "info" && "text-info",
        !active && tone === "success" && "text-success"
      )}
    >
      {label}
    </button>
  );
}

function StatusSelect({
  value,
  onChange
}: {
  value: ErrorNotebookStatus;
  onChange: (value: ErrorNotebookStatus) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as ErrorNotebookStatus)}
      aria-label="Status de revisão"
      className={cn(
        "h-7 rounded-md border px-2 text-xs font-bold transition",
        value === "pending_review" && "border-amber-200 bg-amber-50 text-warning",
        value === "reviewed" && "border-blue-200 bg-blue-50 text-info",
        value === "mastered" && "border-green-200 bg-green-50 text-success"
      )}
    >
      <option value="pending_review">Pendente</option>
      <option value="reviewed">Revisado</option>
      <option value="mastered">Dominado</option>
    </select>
  );
}
