"use client";

import { Flag, PanelRightClose, PanelRightOpen } from "lucide-react";
import { ANSWER_OPTIONS, type AnswerOption } from "@/types/domain";
import { ProgressBar } from "@/components/ui/progress";
import { cn } from "@/utils/cn";

export function AnswerSheetDrawer({
  open,
  questionCount,
  currentQuestion,
  answers,
  flagged,
  onToggle,
  onAnswer,
  onToggleFlag
}: {
  open: boolean;
  questionCount: number;
  currentQuestion: number;
  answers: Map<number, AnswerOption>;
  flagged: Set<number>;
  onToggle: () => void;
  onAnswer: (questionNumber: number, answer: AnswerOption) => void;
  onToggleFlag: (questionNumber: number) => void;
}) {
  const questions = Array.from({ length: questionCount }, (_, index) => index + 1);
  const answered = answers.size;

  if (!open) {
    return (
      <aside className="hidden w-16 shrink-0 border-l border-border bg-white md:flex md:flex-col md:items-center md:py-4">
        <button className="flex size-12 items-center justify-center rounded-full bg-primary-100 text-primary" onClick={onToggle} aria-label="Abrir cartão-resposta" type="button">
          <PanelRightOpen size={22} />
        </button>
        <div className="mt-4 flex flex-col gap-3 overflow-y-auto">
          {questions.slice(0, 12).map((question) => (
            <span
              key={question}
              className={cn(
                "flex size-9 items-center justify-center rounded-full border border-border text-xs font-bold",
                answers.has(question) && "border-success bg-green-50 text-success",
                question === currentQuestion && "border-primary bg-primary text-white"
              )}
            >
              {question}
            </span>
          ))}
        </div>
      </aside>
    );
  }

  return (
    <aside className="fixed inset-x-0 bottom-0 z-30 max-h-[70vh] border-t border-border bg-white shadow-2xl md:static md:h-auto md:max-h-none md:w-[392px] md:shrink-0 md:border-l md:border-t-0 md:shadow-none">
      <header className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <h2 className="text-xl font-bold">Cartão-resposta</h2>
          <p className="mt-1 text-sm text-slate-600">{answered} de {questionCount} respondidas</p>
        </div>
        <button className="flex size-12 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100" onClick={onToggle} aria-label="Fechar cartão-resposta" type="button">
          <PanelRightClose size={22} />
        </button>
      </header>

      <div className="border-b border-border px-5 py-4">
        <ProgressBar value={(answered / Math.max(questionCount, 1)) * 100} />
      </div>

      <div className="max-h-[calc(70vh-136px)] overflow-y-auto px-4 py-4 md:max-h-[calc(100vh-210px)]">
        <div className="space-y-2">
          {questions.map((question) => (
            <div
              key={question}
              className={cn(
                "grid answer-grid min-h-12 items-center gap-2 rounded-lg px-2",
                question === currentQuestion && "bg-orange-50 ring-2 ring-warning/35"
              )}
            >
              <span className={cn("text-center font-bold", question === currentQuestion ? "text-warning" : "text-slate-700")}>{String(question).padStart(2, "0")}</span>
              {ANSWER_OPTIONS.map((option) => (
                <button
                  key={option}
                  className={cn(
                    "size-10 rounded-full border text-sm font-bold transition",
                    answers.get(question) === option
                      ? "border-primary bg-primary text-white shadow-sm"
                      : "border-border-strong bg-white text-slate-700 hover:bg-primary-50"
                  )}
                  type="button"
                  aria-label={`Responder questão ${question} alternativa ${option}`}
                  onClick={() => onAnswer(question, option)}
                >
                  {option}
                </button>
              ))}
              <button
                className={cn("flex size-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100", flagged.has(question) && "text-warning")}
                type="button"
                aria-label={`Marcar questão ${question} para revisão`}
                onClick={() => onToggleFlag(question)}
              >
                <Flag size={18} fill={flagged.has(question) ? "currentColor" : "none"} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
