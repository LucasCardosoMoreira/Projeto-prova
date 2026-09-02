import type { AnswerKeyItem, ExamMetadataDraft, NoticeContext, ProcessingStep, QuestionAnalysis } from "@/types/domain";
import { inferExamMetadataFromFileName } from "@/utils/files";
import { extractPdfText, renderPdfPageImages, type ExtractedPdfDocument } from "./pdf-extractor";
import { detectExamFromPdf, type DetectionResult } from "./exam-detector";
import { extractAnswerKeyFromPdf, type ExtractedAnswerKey } from "./answer-key-extractor";
import { extractQuestionsFromPdf } from "./question-extractor";
import { buildQuestionAnalysisText, inferQuestionClassification } from "./question-content";
import { extractNoticeContext } from "./notice-extractor";
import {
  reconcileObjectiveQuestionCount,
  validateDeterministicImport,
  type DeterministicImportValidation
} from "./deterministic-import";

export interface ProcessingProgress {
  step: ProcessingStep;
  progress: number;
  label: string;
}

export const PROCESSING_PIPELINE: ProcessingProgress[] = [
  { step: "upload", progress: 12, label: "Upload dos arquivos" },
  { step: "extracting_text", progress: 28, label: "Leitura textual do PDF" },
  { step: "detecting_metadata", progress: 48, label: "Identificação da banca, órgão e cargo" },
  { step: "detecting_questions", progress: 68, label: "Mapeamento das questões no documento" },
  { step: "detecting_version", progress: 80, label: "Identificação da versão/caderno" },
  { step: "extracting_answer_key", progress: 92, label: "Estruturação do gabarito oficial" },
  { step: "classifying_questions", progress: 96, label: "Classificação dos conteúdos das questões" },
  { step: "completed", progress: 100, label: "Pronto para revisar" }
];

export interface ProcessedExamPipelineResult {
  metadata: ExamMetadataDraft;
  answerKeyItems: AnswerKeyItem[];
  detection: DetectionResult;
  extractedKey: ExtractedAnswerKey;
  questionAnalyses: QuestionAnalysis[];
  noticeContext: NoticeContext;
  validation: DeterministicImportValidation;
  stepLogs: string[];
}

const AI_ANALYSIS_TIMEOUT_MS = 35_000;

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("A classificação por IA demorou mais que o esperado. A prova foi estruturada com os dados confirmados no PDF.");
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

function isCompleteMetadataValue(value: unknown) {
  if (typeof value !== "string") return false;
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length < 3 || /^.{1}\s+do\b/i.test(normalized) || /\bdo quadro\b/i.test(normalized)) return false;
  return (normalized.match(/[A-Za-z\u00c0-\u024f]{2,}/g) ?? []).length > 0;
}

function mergeMetadataSafely(
  local: ExamMetadataDraft,
  aiMetadata: Partial<ExamMetadataDraft> | null | undefined,
  isNativeTextReliable: boolean
): ExamMetadataDraft {
  if (!aiMetadata) return local;
  const questionCount = local.questionCount;
  const discursiveQuestionCount = local.discursiveQuestionCount ?? 0;
  if (isNativeTextReliable) {
    return {
      ...local,
      ...aiMetadata,
      questionCount,
      discursiveQuestionCount,
      answerFormat: local.answerFormat,
      versionName: local.versionName,
      versionCode: local.versionCode,
      versionConfidence: local.versionConfidence,
      answerKeyConfidence: local.answerKeyConfidence
    };
  }

  return {
    ...local,
    title: isCompleteMetadataValue(aiMetadata.title) ? aiMetadata.title as string : local.title,
    organization: local.organization ?? (isCompleteMetadataValue(aiMetadata.organization) ? aiMetadata.organization as string : null),
    contestName: local.contestName ?? (isCompleteMetadataValue(aiMetadata.contestName) ? aiMetadata.contestName as string : null),
    positionName: local.positionName ?? (isCompleteMetadataValue(aiMetadata.positionName) ? aiMetadata.positionName as string : null),
    year: local.year ?? aiMetadata.year ?? null,
    boardName: local.boardName ?? (isCompleteMetadataValue(aiMetadata.boardName) ? aiMetadata.boardName as string : null),
    questionCount,
    discursiveQuestionCount,
    versionName: local.versionName || aiMetadata.versionName || "Tipo A",
    versionCode: local.versionCode || aiMetadata.versionCode || "A",
    metadataConfidence: Math.min(local.metadataConfidence, 0.7),
    versionConfidence: local.versionConfidence,
    answerKeyConfidence: local.answerKeyConfidence
  };
}

/**
 * Pipeline completo de processamento real dos PDFs de prova e gabarito.
 * Extrai o texto nativo com PDF.js e identifica metadados, bancas, questões e respostas.
 */
export async function processExamFiles(
  examFile: File,
  answerKeyFile: File,
  noticeFile: File,
  onProgress?: (step: ProcessingStep, progress: number, label: string) => void
): Promise<ProcessedExamPipelineResult> {
  const stepLogs: string[] = [];

  // Etapa 1: Leitura textual do PDF da prova e do gabarito
  onProgress?.("extracting_text", 28, "Lendo texto da prova e do gabarito...");
  stepLogs.push("Iniciando extração textual com PDF.js");

  let examDoc: ExtractedPdfDocument;
  let answerKeyDoc: ExtractedPdfDocument;
  let noticeDoc: ExtractedPdfDocument;

  try {
    const [eDoc, aDoc, nDoc] = await Promise.all([
      extractPdfText(examFile),
      extractPdfText(answerKeyFile),
      extractPdfText(noticeFile)
    ]);
    examDoc = eDoc;
    answerKeyDoc = aDoc;
    noticeDoc = nDoc;
    stepLogs.push(`Texto extraído: ${examDoc.numPages} páginas da prova, ${answerKeyDoc.numPages} do gabarito e ${noticeDoc.numPages} do edital`);
  } catch (error) {
    stepLogs.push("Aviso: Falha na extração de texto do PDF, usando fallback por nome");
    examDoc = { numPages: 1, fullText: "", textQuality: { score: 0, reliable: false }, pages: [] };
    answerKeyDoc = { numPages: 1, fullText: "", textQuality: { score: 0, reliable: false }, pages: [] };
    noticeDoc = { numPages: 1, fullText: "", textQuality: { score: 0, reliable: false }, pages: [] };
  }

  const noticeContext = extractNoticeContext(noticeDoc.fullText);
  stepLogs.push(noticeContext.summary);
  if (noticeContext.classificationHints.length) {
    stepLogs.push(`Edital: conteúdos usados como contexto de classificação (${noticeContext.classificationHints.join(", ")})`);
  }

  const nativeTextReliable = examDoc.textQuality?.reliable ?? true;
  if (!nativeTextReliable) {
    stepLogs.push("Aviso: a fonte do PDF não possui texto confiável; a importação exigirá OCR antes de prosseguir");
  }

  // Etapa 2 & 3: Detecção de Metadados (Banca, Órgão, Cargo, Ano, Questões)
  onProgress?.("detecting_metadata", 48, "Identificando banca, órgão e cargo...");
  const detection = detectExamFromPdf(examDoc, examFile.name, answerKeyFile.name);

  if (detection.detectedBoard) {
    stepLogs.push(`Banca identificada: ${detection.detectedBoard}`);
  }
  if (detection.detectedOrganization) {
    stepLogs.push(`Órgão identificado: ${detection.detectedOrganization}`);
  }
  if (detection.detectedPosition) {
    stepLogs.push(`Cargo identificado: ${detection.detectedPosition}`);
  }

  // Etapa 4: reconciliação determinística entre prova e gabarito.
  // A IA não participa da contagem nem pode alterar respostas oficiais.
  onProgress?.("detecting_questions", 68, "Conferindo numeração da prova e do gabarito...");
  const preliminaryKey = extractAnswerKeyFromPdf(
    answerKeyDoc,
    detection.metadata.questionCount,
    detection.metadata.versionCode
  );
  const preliminaryQuestionLimit = Math.max(
    detection.metadata.questionCount,
    preliminaryKey.highestQuestionNumber,
    preliminaryKey.detectedTotal,
    1
  );
  const preliminaryQuestions = extractQuestionsFromPdf(examDoc, preliminaryQuestionLimit);
  const reconciled = reconcileObjectiveQuestionCount({
    detection,
    extractedKey: preliminaryKey,
    extractedQuestions: preliminaryQuestions
  });
  detection.metadata = {
    ...detection.metadata,
    questionCount: reconciled.questionCount
  };
  detection.detectedQuestionsCount = reconciled.questionCount;
  detection.confidence.questions = reconciled.confidence;

  const extractedKey = extractAnswerKeyFromPdf(
    answerKeyDoc,
    reconciled.questionCount,
    detection.metadata.versionCode,
    reconciled.questionCount
  );
  const extractedQuestions = extractQuestionsFromPdf(examDoc, reconciled.questionCount);
  const validation = validateDeterministicImport({
    questionCount: reconciled.questionCount,
    countSource: reconciled.countSource,
    extractedKey,
    extractedQuestions,
    nativeTextReliable
  });
  detection.metadata.answerKeyConfidence = validation.answerKeyCoverage;

  stepLogs.push(`${reconciled.questionCount} questões objetivas confirmadas por evidências do PDF`);
  stepLogs.push(`${validation.mappedQuestionCount}/${reconciled.questionCount} enunciados separados`);
  stepLogs.push(`${validation.resolvedAnswerCount}/${reconciled.questionCount} respostas oficiais vinculadas`);
  validation.warnings.forEach((warning) => stepLogs.push(`Atenção: ${warning}`));
  if (detection.detectedDiscursiveCount > 0) {
    stepLogs.push(`${detection.detectedDiscursiveCount} questão discursiva detectada separadamente`);
  }

  // Etapa 5: Detecção de Versão
  onProgress?.("detecting_version", 80, `Versão identificada: ${detection.metadata.versionName}`);
  stepLogs.push(`Versão do caderno: ${detection.metadata.versionName}`);

  // Etapa 6: Extração e Estruturação do Gabarito Oficial
  onProgress?.("extracting_answer_key", 92, "Estruturando respostas do gabarito oficial...");
  const filledCount = extractedKey.items.filter((i) => i.status !== "unknown").length;
  stepLogs.push(`Gabarito: ${filledCount}/${extractedKey.items.length} respostas estruturadas automaticamente`);

  const now = new Date().toISOString();
  let questionAnalyses: QuestionAnalysis[] = extractedQuestions.map((question) => {
    const localClassification = inferQuestionClassification(
      question.number,
      buildQuestionAnalysisText(question.text)
    );

    return {
      id: crypto.randomUUID(),
      examId: "",
      questionNumber: question.number,
      pageStart: question.pageStart,
      pageEnd: question.pageEnd,
      textContent: question.text,
      discipline: localClassification.discipline,
      topic: localClassification.topic,
      subtopic: localClassification.subtopic,
      classificationConfidence: localClassification.confidence,
      classificationSource: "local",
      createdAt: now
    };
  });

  // A IA apenas enriquece metadados e conteúdos. A importação não pode depender dela,
  // pois o gabarito e a estrutura já foram confirmados de forma determinística acima.
  try {
    onProgress?.("classifying_questions", 94, "Conferindo conteúdos com IA (isso não bloqueia a importação)...");
    const pageImages = !nativeTextReliable
      ? await renderPdfPageImages(examFile).catch(() => [])
      : [];
    const aiResponse = await fetchWithTimeout("/api/ai/analyze-exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        examText: examDoc.fullText.slice(0, 15000),
        fileName: examFile.name,
        questionCount: detection.metadata.questionCount,
        boardHint: detection.detectedBoard,
        answerFormat: detection.answerFormat,
        versionHint: detection.detectedVersion,
        positionHint: detection.metadata.positionName,
        classificationContext: [noticeContext.summary, ...noticeContext.classificationHints].join(" | "),
        pageImages,
        questions: extractedQuestions.map((question) => ({
          number: question.number,
          text: buildQuestionAnalysisText(question.text)
        }))
      })
    }, AI_ANALYSIS_TIMEOUT_MS);

    if (aiResponse.ok) {
      const aiData = await aiResponse.json();
      if (aiData.configured) {
        const classifications = new Map<number, {
          discipline: string;
          topic: string | null;
          subtopic: string | null;
          confidence: number;
        }>(
          (aiData.questionClassifications ?? []).map((item: {
            questionNumber: number;
            discipline: string;
            topic: string | null;
            subtopic: string | null;
            confidence: number;
          }) => [item.questionNumber, item] as [number, {
            discipline: string;
            topic: string | null;
            subtopic: string | null;
            confidence: number;
          }])
        );
        questionAnalyses = questionAnalyses.map((question) => {
          const classification = classifications.get(question.questionNumber);
          return classification
            ? {
                ...question,
                discipline: classification.discipline,
                topic: classification.topic,
                subtopic: classification.subtopic,
                classificationConfidence: classification.confidence,
                classificationSource: "ai"
              }
            : question;
        });
        if (classifications.size > 0) {
          onProgress?.("classifying_questions", 96, "IA classificou os conteúdos das questões");
          const completedProviders = (aiData.providers ?? []).filter((provider: { status: string }) => provider.status === "completed");
          const providerNames = completedProviders.map((provider: { name: string }) => provider.name === "grok" ? "Grok" : "Gemini").join(" e ");
          stepLogs.push(`IA (${providerNames || "consenso"}): ${classifications.size} questões classificadas por disciplina e assunto`);
        }
        onProgress?.("completed", 100, "Processamento com IA concluído!");

        return {
          metadata: mergeMetadataSafely(
            detection.metadata,
            aiData.metadata,
            nativeTextReliable
          ),
          answerKeyItems: extractedKey.items,
          detection,
          extractedKey,
          questionAnalyses,
          noticeContext,
          validation,
          stepLogs
        };
      }
    }
  } catch (error) {
    const fallbackMessage = error instanceof Error
      ? error.message
      : "A classificação por IA não ficou disponível nesta importação.";
    stepLogs.push(`IA: ${fallbackMessage} A classificação local foi preservada.`);
  }

  onProgress?.("completed", 100, "Processamento concluído com sucesso!");

  return {
    metadata: {
      ...detection.metadata,
      answerKeyConfidence: extractedKey.confidence
    },
    answerKeyItems: extractedKey.items,
    detection,
    extractedKey,
    questionAnalyses,
    noticeContext,
    validation,
    stepLogs
  };
}

export function extractMetadataDraft(examFile: File, answerKeyFile?: File): ExamMetadataDraft {
  return inferExamMetadataFromFileName(examFile.name, answerKeyFile?.name);
}

export function createManualAnswerKeyDraft(questionCount: number): AnswerKeyItem[] {
  return Array.from({ length: questionCount }, (_, index) => {
    const questionNumber = index + 1;

    return {
      id: crypto.randomUUID(),
      answerKeyId: "",
      questionNumber,
      correctAnswer: null,
      status: "unknown",
      createdAt: new Date().toISOString()
    };
  });
}
