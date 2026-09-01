"use client";

import { Eraser, Hand, Highlighter, Palette, PenLine, RotateCcw } from "lucide-react";
import { useState } from "react";
import type { AnnotationTool } from "@/types/domain";
import { cn } from "@/utils/cn";

const tools: Array<{ id: AnnotationTool; label: string; description: string; icon: typeof PenLine }> = [
  { id: "pen", label: "Caneta", description: "Escrever no PDF (toque ou caneta)", icon: PenLine },
  { id: "highlighter", label: "Marca-texto", description: "Destacar trechos", icon: Highlighter },
  { id: "eraser", label: "Borracha", description: "Apagar anotações", icon: Eraser },
  { id: "selection", label: "Navegar", description: "Rolar a página livremente", icon: Hand }
];

const colors = ["#dc2626", "#2563eb", "#16a34a", "#d97706", "#4f46e5"];

export function AnnotationToolbar({
  tool,
  color,
  width,
  onToolChange,
  onColorChange,
  onWidthChange,
  onUndo
}: {
  tool: AnnotationTool;
  color: string;
  width: number;
  onToolChange: (tool: AnnotationTool) => void;
  onColorChange: (color: string) => void;
  onWidthChange: (width: number) => void;
  onUndo: () => void;
}) {
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <div className="fixed bottom-2 left-1/2 z-40 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-1 rounded-lg border border-border bg-white/95 p-1.5 shadow-xl backdrop-blur sm:bottom-6 sm:gap-1.5 sm:rounded-full sm:p-2 sm:shadow-2xl">
      {tools.map((item) => {
        const Icon = item.icon;
        const active = tool === item.id;

        return (
          <button
            key={item.id}
            className={cn(
              "relative flex size-10 items-center justify-center rounded-lg text-slate-700 transition hover:bg-slate-100 sm:size-11 sm:rounded-full",
              active && "bg-primary text-white hover:bg-primary shadow-sm"
            )}
            type="button"
            title={`${item.label} - ${item.description}`}
            aria-label={`${item.label} - ${item.description}`}
            onClick={() => onToolChange(item.id)}
          >
            <Icon size={20} />
          </button>
        );
      })}

      <span className="mx-1 hidden h-7 w-px bg-border sm:block" />

      <div className="hidden items-center gap-1.5 sm:flex">
        {colors.map((item) => (
        <button
          key={item}
          className={cn(
            "size-7 rounded-full border-2 border-white ring-2 transition",
            item === color ? "ring-primary scale-110" : "ring-transparent hover:scale-105"
          )}
          style={{ backgroundColor: item }}
          title={`Cor ${item}`}
          aria-label={`Selecionar cor ${item}`}
          type="button"
          onClick={() => onColorChange(item)}
        />
        ))}
      </div>

      <div className="relative sm:hidden">
        <button
          className="flex size-10 items-center justify-center rounded-lg text-slate-700 transition hover:bg-slate-100"
          type="button"
          title="Escolher cor"
          aria-label="Escolher cor"
          onClick={() => setPaletteOpen((value) => !value)}
        >
          <Palette size={20} style={{ color }} />
        </button>
        {paletteOpen && (
          <div className="absolute bottom-full right-0 mb-2 flex gap-2 rounded-lg border border-border bg-white p-2 shadow-lg">
            {colors.map((item) => (
              <button
                key={item}
                className={cn("size-8 rounded-full border-2 border-white ring-2", item === color ? "ring-primary" : "ring-transparent")}
                style={{ backgroundColor: item }}
                aria-label={`Selecionar cor ${item}`}
                type="button"
                onClick={() => {
                  onColorChange(item);
                  setPaletteOpen(false);
                }}
              />
            ))}
          </div>
        )}
      </div>

      <label className="ml-1.5 hidden sm:flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
        <span>{width}px</span>
        <input
          className="w-16 accent-primary"
          aria-label="Espessura do traço"
          type="range"
          min={2}
          max={14}
          value={width}
          onChange={(event) => onWidthChange(Number(event.target.value))}
        />
      </label>

      <button
        className="flex size-10 items-center justify-center rounded-lg text-slate-700 transition hover:bg-slate-100 sm:size-11 sm:rounded-full"
        type="button"
        title="Desfazer último traço"
        aria-label="Desfazer"
        onClick={onUndo}
      >
        <RotateCcw size={20} />
      </button>
    </div>
  );
}
