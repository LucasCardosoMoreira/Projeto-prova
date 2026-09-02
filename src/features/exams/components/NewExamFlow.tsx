"use client";

import { ChangeEvent, DragEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  TriangleAlert,
  UploadCloud,
  X
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import type { AnswerFormat, AnswerKeyItem, ExamMetadataDraft } from "@/types/domain";
import { importExam } from "@/features/exams/services/exam-import";
import { processExamFiles, type ProcessedExamPipelineResult } from "@/features/processing/pipeline";
import { ANSWER_KEY_PDF_MAX_BYTES, EXAM_PDF_MAX_BYTES, NOTICE_PDF_MAX_BYTES, formatBytes, validatePdfFileDeep } from "@/utils/files";
import { cn } from "@/utils/cn";

type Step = 1 | 2 | 3 | 4;
type FileSlot = "exam" | "answerKey" | "notice";

export function NewExamFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [examFile, setExamFile] = useState<File | null>(null);
  const [answerKeyFile, setAnswerKeyFile] = useState<File | null>(null);
  const [noticeFile, setNoticeFile] = useState<File | null>(null);
  const [metadata, setMetadata] = useState<ExamMetadataDraft | null>(null);
  const [answerKeyItems, setAnswerKeyItems] = useState<AnswerKeyItem[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisLabel, setAnalysisLabel] = useState("");
  const [analysisLogs, setAnalysisLogs] = useState<string[]>([]);
  const [answerFormat, setAnswerFormat] = useState<AnswerFormat>("A-E");
  const [pipelineResult, setPipelineResult] = useState<ProcessedExamPipelineResult | null>(null);

  const canAnalyze = Boolean(examFile && answerKeyFile && noticeFile);
  const progress = step === 1 ? 15 : step === 2 ? 48 : step === 3 ? 78 : 100;

  const answerKeyReady = useMemo(() => {
    return answerKeyItems.length > 0 && answerKeyItems.every(
      (item) => item.status !== "unknown" && (item.status === "cancelled" || Boolean(item.correctAnswer))
    );
  }, [answerKeyItems]);
  const hasAnswerKeyItems = answerKeyItems.length > 0;
  const structuralValidation = pipelineResult?.validation ?? null;

  function selectFile(slot: FileSlot, file: File | null) {
    setMessage(null);
    if (slot === "exam") setExamFile(file);
    else if (slot === "answerKey") setAnswerKeyFile(file);
    else setNoticeFile(file);
  }

  async function handleAnalyze() {
    if (!examFile || !answerKeyFile || !noticeFile) return;

    const examErrors = await validatePdfFileDeep(examFile, EXAM_PDF_MAX_BYTES);
    const answerErrors = await validatePdfFileDeep(answerKeyFile, ANSWER_KEY_PDF_MAX_BYTES);
    const noticeErrors = await validatePdfFileDeep(noticeFile, NOTICE_PDF_MAX_BYTES);

    if (examErrors.length || answerErrors.length || noticeErrors.length) {
      setMessage([...examErrors, ...answerErrors, ...noticeErrors].join(" "));
      return;
    }

    setAnalyzing(true);
    setAnalysisLogs([]);
    setMessage(null);

    try {
      const result: ProcessedExamPipelineResult = await processExamFiles(
        examFile,
        answerKeyFile,
        noticeFile,
        (_pStep, pct, label) => {
          setAnalysisProgress(pct);
          setAnalysisLabel(label);
        }
      );

      setMetadata(result.metadata);
      setAnswerKeyItems(result.answerKeyItems);
      setAnswerFormat(result.detection.answerFormat);
      setPipelineResult(result);
      setAnalysisLogs(result.stepLogs);

      // Pequena pausa para o usuário ver o feedback concluído
      window.setTimeout(() => {
        setAnalyzing(false);
        setStep(2);
      }, 600);
    } catch (error) {
      setAnalyzing(false);
      setMessage(error instanceof Error ? error.message : "Erro ao processar PDFs.");
    }
  }

  function updateMetadata(field: keyof ExamMetadataDraft, value: string | number | null) {
    setMetadata((current) => {
      if (!current) return current;

      if (field === "questionCount") {
        const count = Math.max(1, Math.min(240, Number(value) || 1));
        // Ajusta tamanho da lista de gabarito preservando as já preenchidas
        setAnswerKeyItems((existing) => {
          if (existing.length === count) return existing;
          if (existing.length > count) return existing.slice(0, count);
          const additional = Array.from({ length: count - existing.length }, (_, i) => ({
            id: crypto.randomUUID(),
            answerKeyId: "",
            questionNumber: existing.length + i + 1,
            correctAnswer: null,
            status: "unknown" as const,
            createdAt: new Date().toISOString()
          }));
          return [...existing, ...additional];
        });
        return { ...current, questionCount: count };
      }

      if (field === "discursiveQuestionCount") {
        const count = Math.max(0, Math.min(20, Number(value) || 0));
        return { ...current, discursiveQuestionCount: count };
      }

      return { ...current, [field]: value };
    });
  }

  function selectVersion(code: string) {
    setMetadata((current) =>
      current
        ? {
            ...current,
            versionName: `Tipo ${code}`,
            versionCode: code,
            versionConfidence: 1
          }
        : current
      );
  }

  function selectAnswerFormat(format: AnswerFormat) {
    setAnswerFormat(format);
    setMetadata((current) => current ? { ...current, answerFormat: format } : current);
  }

  async function finishImport() {
    if (!examFile || !answerKeyFile || !noticeFile || !metadata || !pipelineResult) return;

    if (structuralValidation && !structuralValidation.canProceed) {
      setMessage("A estrutura da prova ainda não atingiu segurança suficiente para iniciar. Reenvie os PDFs em versão pesquisável.");
      return;
    }

    if (!hasAnswerKeyItems) {
      setMessage("Não foi possível estruturar o gabarito deste PDF.");
      return;
    }

    setPending(true);
    setMessage(null);

    try {
      const result = await importExam({
        examFile,
        answerKeyFile,
        noticeFile,
        answerKeyItems,
        questionCount: metadata.questionCount,
        metadata,
        noticeContext: pipelineResult.noticeContext,
        questionAnalyses: pipelineResult.questionAnalyses
      });

      if (result.warning) setMessage(result.warning);
      setStep(4);
      window.setTimeout(() => {
        router.push(`/exams/${result.examId}/attempt/${result.attemptId}`);
      }, 700);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível importar a prova.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1320px] space-y-8">
      {/* Topo */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-4xl font-bold">Nova prova</h1>
          <p className="mt-2 text-lg text-slate-600">
            Envie a prova, o gabarito oficial e o edital. O edital orienta a leitura dos conteúdos e o cálculo da nota.
          </p>
        </div>
        <span className="inline-flex min-h-12 items-center gap-2 rounded-full bg-green-50 px-5 text-sm font-semibold text-success">
          <CheckCircle2 size={18} /> Validação Estrutural de PDF Ativa
        </span>
      </div>

      {/* Barra de Progresso das Etapas */}
      <div>
        <ProgressBar value={progress} />
        <div className="mt-4 grid grid-cols-4 gap-1 text-center text-xs font-semibold text-slate-600 sm:gap-3 sm:text-sm">
          {["1. Arquivos", "2. Identificação", "3. Proteção", "4. Conclusão"].map((label, index) => (
            <span key={label} className={index + 1 === step ? "text-primary font-bold" : ""}>
              {label}
            </span>
          ))}
        </div>
      </div>

      {message && (
        <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-900">
          {message}
        </div>
      )}

      {/* ETAPA 1: Upload dos PDFs */}
      {step === 1 && !analyzing && (
        <>
          <section className="grid gap-6 lg:grid-cols-3">
            <UploadSlot
              title="PDF da prova"
              description="Caderno original de questões da banca"
              limit={EXAM_PDF_MAX_BYTES}
              file={examFile}
              onFile={(file) => selectFile("exam", file)}
            />
            <UploadSlot
              title="PDF do gabarito oficial"
              description="Gabarito preliminar ou definitivo da banca"
              limit={ANSWER_KEY_PDF_MAX_BYTES}
              file={answerKeyFile}
              onFile={(file) => selectFile("answerKey", file)}
            />
            <UploadSlot
              title="PDF do edital"
              description="Edital do cargo e suas regras de pontuação"
              limit={NOTICE_PDF_MAX_BYTES}
              file={noticeFile}
              onFile={(file) => selectFile("notice", file)}
            />
          </section>
          <div className="flex justify-end border-t border-border pt-6">
            <Button
              onClick={handleAnalyze}
              disabled={!canAnalyze}
              icon={<CheckCircle2 size={19} />}
            >
              Extrair e validar documentos
            </Button>
          </div>
        </>
      )}

      {/* Modal / Card de Processamento em Tempo Real */}
      {step === 1 && analyzing && (
        <Card className="p-10 text-center space-y-6 max-w-2xl mx-auto">
          <div className="flex size-16 mx-auto items-center justify-center rounded-2xl bg-primary-100 text-primary">
            <Loader2 className="animate-spin" size={32} />
          </div>

          <div>
            <h2 className="text-2xl font-bold text-slate-900">Processando e Lendo PDFs...</h2>
            <p className="mt-2 text-slate-600 font-medium">{analysisLabel}</p>
          </div>

          <div className="space-y-2 text-left bg-slate-50 rounded-xl p-5 border border-border">
            <div className="flex justify-between text-xs font-bold text-slate-600 mb-2">
              <span>PROGRESSO DA ANÁLISE</span>
              <span>{analysisProgress}%</span>
            </div>
            <ProgressBar value={analysisProgress} />

            <div className="mt-4 space-y-1.5 pt-2 max-h-36 overflow-y-auto text-xs text-slate-700">
              {analysisLogs.map((log, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-success shrink-0" />
                  <span>{log}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* ETAPA 2: Metadados Identificados */}
      {step === 2 && metadata && (
        <section className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <Card className="p-6">
            <div className="flex items-center justify-between border-b border-border pb-4 mb-6">
              <div>
                <h2 className="text-2xl font-bold">Metadados Identificados no PDF</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Confira as informações extraídas da prova antes de prosseguir.
                </p>
              </div>
              <span className="rounded-full bg-primary-50 px-3.5 py-1 text-xs font-bold text-primary">
                Confiança {Math.round(metadata.metadataConfidence * 100)}%
              </span>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <Field
                label="Título da Prova"
                value={metadata.title}
                onChange={(value) => updateMetadata("title", value)}
              />
              <Field
                label="Banca Examinadora"
                value={metadata.boardName ?? ""}
                onChange={(value) => updateMetadata("boardName", value || null)}
                placeholder="Ex: Cebraspe, FGV, FCC, Vunesp, CS-UFG"
              />
              <Field
                label="Órgão / Concurso"
                value={metadata.organization ?? ""}
                onChange={(value) => updateMetadata("organization", value || null)}
                placeholder="Ex: IFG, Tribunal de Justiça, Polícia Federal"
              />
              <Field
                label="Cargo / Função"
                value={metadata.positionName ?? ""}
                onChange={(value) => updateMetadata("positionName", value || null)}
                placeholder="Ex: Técnico de TI, Analista, Auditor"
              />
              <Field
                label="Ano"
                type="number"
                value={metadata.year?.toString() ?? ""}
                onChange={(value) => updateMetadata("year", value ? Number(value) : null)}
                placeholder="Ex: 2024"
              />
              <Field
                label="Questões objetivas"
                type="number"
                value={String(metadata.questionCount)}
                onChange={(value) => updateMetadata("questionCount", Number(value))}
                readOnly={Boolean(structuralValidation)}
              />
              <Field
                label="Questões discursivas / Redações"
                type="number"
                value={String(metadata.discursiveQuestionCount ?? 0)}
                onChange={(value) => updateMetadata("discursiveQuestionCount", Number(value))}
              />

              <div className="md:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Formato das Questões</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(["A-E", "A-D", "C/E", "V/F"] as AnswerFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => selectAnswerFormat(fmt)}
                      className={cn(
                        "h-11 rounded-lg border text-sm font-bold transition",
                        answerFormat === fmt
                          ? "border-primary bg-primary text-white"
                          : "border-border bg-white text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      {fmt === "C/E" ? "C/E (Cebraspe)" : fmt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-2">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Versão / Caderno de Prova</span>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {["A", "B", "C", "D"].map((code) => {
                    const selected =
                      metadata.versionCode === code ||
                      metadata.versionName.toUpperCase().includes(`TIPO ${code}`) ||
                      metadata.versionName.toUpperCase().includes(code);

                    return (
                      <button
                        className={cn(
                          "min-h-12 rounded-lg border px-4 text-sm font-bold transition",
                          selected
                            ? "border-primary bg-primary text-white"
                            : "border-border bg-white text-slate-700 hover:bg-primary-50"
                        )}
                        key={code}
                        type="button"
                        onClick={() => selectVersion(code)}
                      >
                        Tipo {code}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-lg border border-primary/20 bg-primary-50 p-4">
              <p className="font-bold text-slate-900">Leitura do edital</p>
              <p className="mt-1 text-sm leading-6 text-slate-700">{pipelineResult?.noticeContext.summary}</p>
              {pipelineResult?.noticeContext.evidence.length ? (
                <p className="mt-3 text-xs font-medium text-slate-600">Trecho localizado: {pipelineResult.noticeContext.evidence[0]}</p>
              ) : (
                <p className="mt-3 text-xs font-medium text-orange-800">Nenhuma regra de pontuação inequívoca foi localizada; a prova usará o padrão de 1 ponto por acerto.</p>
              )}
            </div>
          </Card>

          {/* Resumo lateral */}
          <Card className="p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl font-bold">Validação estrutural</h2>
              {structuralValidation ? (
                <span className={cn(
                  "rounded-full px-3 py-1 text-xs font-bold",
                  structuralValidation.status === "verified"
                    ? "bg-green-50 text-success"
                    : structuralValidation.status === "warning"
                      ? "bg-orange-50 text-orange-700"
                      : "bg-red-50 text-red-700"
                )}>
                  {structuralValidation.status === "verified" ? "Verificada" : structuralValidation.status === "warning" ? "Parcial" : "Bloqueada"}
                </span>
              ) : null}
            </div>
            <div className="mt-6 space-y-4 text-sm text-slate-700">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="text-success shrink-0 mt-0.5" size={18} />
                <div>
                  <p className="font-semibold text-slate-900">Banca Detectada</p>
                  <p className="text-slate-600">{metadata.boardName || "Não identificada com precisão"}</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <CheckCircle2 className="text-success shrink-0 mt-0.5" size={18} />
                <div>
                  <p className="font-semibold text-slate-900">Mapeamento de Questões</p>
                  <p className="text-slate-600">
                    {structuralValidation?.mappedQuestionCount ?? pipelineResult?.questionAnalyses.length ?? 0} de {metadata.questionCount} objetivas
                    {(metadata.discursiveQuestionCount ?? 0) > 0 ? ` + ${metadata.discursiveQuestionCount} discursiva` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <CheckCircle2 className="text-success shrink-0 mt-0.5" size={18} />
                <div>
                  <p className="font-semibold text-slate-900">Versão / Caderno</p>
                  <p className="text-slate-600">{metadata.versionName}</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <CheckCircle2 className="text-success shrink-0 mt-0.5" size={18} />
                <div>
                  <p className="font-semibold text-slate-900">Gabarito Oficial</p>
                  <p className="text-slate-600">
                    {answerKeyItems.filter((i) => i.status !== "unknown").length} de {metadata.questionCount} respostas extraídas do PDF
                  </p>
                </div>
              </div>

              {structuralValidation ? (
                <div className="border-t border-border pt-4">
                  <p className="font-semibold text-slate-900">Contagem confirmada por</p>
                  <p className="mt-1 text-slate-600">{countSourceLabel(structuralValidation.countSource)}</p>
                </div>
              ) : null}

              {structuralValidation?.warnings.map((warning) => (
                <div className="flex items-start gap-3 text-orange-800" key={warning}>
                  <TriangleAlert className="mt-0.5 shrink-0" size={17} />
                  <p>{warning}</p>
                </div>
              ))}
            </div>
          </Card>

          <div className="flex justify-between xl:col-span-2 pt-2">
            <Button variant="ghost" onClick={() => setStep(1)} icon={<ArrowLeft size={18} />}>
              Voltar
            </Button>
            <Button
              onClick={() => setStep(3)}
              disabled={structuralValidation?.status === "blocked"}
              icon={<ArrowRight size={19} />}
            >
              Preparar prova sem spoiler
            </Button>
          </div>
        </section>
      )}

      {/* ETAPA 3: Confirmação sem revelar respostas */}
      {step === 3 && metadata && (
        <section className="grid gap-6 xl:grid-cols-[1fr_360px]">
          <Card className="p-6">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-border pb-4 mb-4">
              <div>
                <h2 className="text-2xl font-bold">Gabarito protegido</h2>
                <p className="mt-1 text-slate-600 text-sm">
                  As respostas foram vinculadas automaticamente e ficam ocultas até a finalização da prova.
                </p>
              </div>
              <span className="rounded-full bg-primary-50 px-4 py-1.5 text-sm font-semibold text-primary">
                {metadata.versionName} ({metadata.questionCount} objetivas)
              </span>
            </div>

            {(metadata.discursiveQuestionCount ?? 0) > 0 ? (
              <div className="mb-5 flex items-start gap-3 border-l-4 border-orange-400 bg-orange-50 px-4 py-4 text-orange-950">
                <TriangleAlert className="mt-0.5 shrink-0 text-orange-600" size={21} />
                <div>
                  <p className="font-bold">Esta prova também possui parte discursiva</p>
                  <p className="mt-1 text-sm leading-6">
                    Foi identificada {metadata.discursiveQuestionCount} questão discursiva ou redação. Ela não aparece no cartão-resposta e deve ser respondida no próprio PDF.
                  </p>
                </div>
              </div>
            ) : null}

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <Summary
                label="Questões mapeadas"
                value={`${structuralValidation?.mappedQuestionCount ?? pipelineResult?.questionAnalyses.length ?? 0}/${metadata.questionCount}`}
              />
              <Summary label="Gabarito vinculado" value={answerKeyReady ? "Completo" : "Parcial"} />
              <Summary
                label="Conteúdos classificados"
                value={String(pipelineResult?.questionAnalyses.filter((item) => item.discipline).length ?? 0)}
              />
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-xl font-bold">Pronto para resolver</h2>
            <dl className="mt-6 space-y-4">
              <Summary label="Total de Questões" value={String(answerKeyItems.length)} />
              <Summary
                label="Respostas vinculadas"
                value={String(answerKeyItems.filter((item) => item.status !== "unknown").length)}
              />
              <Summary
                label="Anuladas"
                value={String(answerKeyItems.filter((item) => item.status === "cancelled").length)}
              />
              <Summary
                label="Pendências de leitura"
                value={String(answerKeyItems.filter((item) => item.status === "unknown").length)}
              />
              <Summary
                label="Regra de nota"
                value={pipelineResult?.noticeContext.status === "confirmed" ? "Confirmada" : pipelineResult?.noticeContext.status === "partial" ? "Parcial" : "Padrão"}
              />
            </dl>
          </Card>

          <div className="flex justify-between xl:col-span-2 pt-2">
            <Button variant="ghost" onClick={() => setStep(2)} icon={<ArrowLeft size={18} />}>
              Voltar
            </Button>
            <Button
              onClick={finishImport}
              disabled={pending || !hasAnswerKeyItems || structuralValidation?.status === "blocked"}
              icon={pending ? <Loader2 className="animate-spin" size={19} /> : <ArrowRight size={19} />}
            >
              {pending ? "Protegendo gabarito..." : "Iniciar Resolução"}
            </Button>
          </div>
        </section>
      )}

      {/* ETAPA 4: Conclusão */}
      {step === 4 && (
        <Card className="p-10 text-center">
          <CheckCircle2 className="mx-auto text-success" size={56} />
          <h2 className="mt-5 text-3xl font-bold">Prova Pronta</h2>
          <p className="mt-2 text-slate-600">Abrindo o caderno de prova original com suporte a stylus...</p>
        </Card>
      )}
    </div>
  );
}

function countSourceLabel(source: NonNullable<ProcessedExamPipelineResult["validation"]>["countSource"]) {
  if (source === "exam_and_answer_key") return "prova e gabarito em concordância";
  if (source === "answer_key") return "sequência do gabarito oficial";
  if (source === "exam_questions") return "numeração dos enunciados";
  return "declaração encontrada no caderno";
}

function UploadSlot({
  title,
  description,
  limit,
  file,
  onFile
}: {
  title: string;
  description: string;
  limit: number;
  file: File | null;
  onFile: (file: File | null) => void;
}) {
  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    onFile(event.dataTransfer.files.item(0));
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onFile(event.target.files?.item(0) ?? null);
    event.currentTarget.value = "";
  }

  return (
    <Card className="p-6 text-center">
      <h2 className="text-xl font-bold uppercase">{title}</h2>
      <p className="mt-1 text-slate-600">{description}</p>
      <label
        className="mt-6 flex min-h-60 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-border-strong bg-primary-50 px-6 transition hover:bg-primary-100"
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
      >
        <UploadCloud className="text-primary" size={42} />
        <span className="mt-4 text-lg font-semibold">Arraste e solte o arquivo aqui</span>
        <span className="mt-1 text-slate-600">ou toque para selecionar</span>
        <span className="mt-5 text-sm font-semibold text-slate-500">
          Formato aceito: .pdf até {formatBytes(limit)}
        </span>
        <input className="sr-only" type="file" accept="application/pdf,.pdf" onChange={handleChange} />
      </label>

      {file && (
        <div className="mt-4 flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 p-4 text-left">
          <span className="flex size-12 items-center justify-center rounded-lg bg-white text-danger">
            <FileText size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{file.name}</p>
            <p className="text-sm text-slate-600">{formatBytes(file.size)}</p>
          </div>
          <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-success">
            Carregado
          </span>
          <button
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-slate-600 transition hover:bg-red-50 hover:text-danger"
            type="button"
            onClick={() => onFile(null)}
            aria-label={`Remover ${title}`}
            title="Remover arquivo"
          >
            <X size={20} />
          </button>
        </div>
      )}
    </Card>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  readOnly = false
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "number";
  readOnly?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-slate-700">{label}</span>
      <input
        className={cn(
          "min-h-12 w-full rounded-lg border border-border px-4 text-sm outline-none ring-primary/20 transition focus:ring-4",
          readOnly ? "bg-slate-50 text-slate-700" : "bg-white"
        )}
        value={value}
        type={type}
        placeholder={placeholder}
        readOnly={readOnly}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border pb-3 last:border-b-0">
      <dt className="text-slate-600 text-sm">{label}</dt>
      <dd className="text-2xl font-bold">{value}</dd>
    </div>
  );
}
