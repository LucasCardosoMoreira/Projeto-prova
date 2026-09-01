import type { AnswerKeyItem, ExamMetadataDraft, ProcessingStep, QuestionAnalysis } from "@/types/domain";
import { inferExamMetadataFromFileName } from "@/utils/files";
import { extractPdfText } from "./pdf-extractor";
import { detectExamFromPdf, type DetectionResult } from "./exam-detector";
import { extractAnswerKeyFromPdf, type ExtractedAnswerKey } from "./answer-key-extractor";
import { extractQuestionsFromPdf } from "./question-extractor";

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
  stepLogs: string[];
}

function mergeAiAnswerKeyWithPdfFallback(
  extractedItems: AnswerKeyItem[],
  aiItems: AnswerKeyItem[] | null | undefined
): AnswerKeyItem[] {
  if (!aiItems?.length) return extractedItems;

  const aiByQuestion = new Map(aiItems.map((item) => [item.questionNumber, item]));
  return extractedItems.map((localItem) => {
    const aiItem = aiByQuestion.get(localItem.questionNumber);
    if (!aiItem || aiItem.status === "unknown") return localItem;
    if (localItem.status === "unknown") return { ...localItem, ...aiItem, id: localItem.id, answerKeyId: localItem.answerKeyId };
    if (localItem.status === aiItem.status && localItem.correctAnswer === aiItem.correctAnswer) return localItem;
    return { ...localItem, ...aiItem, id: localItem.id, answerKeyId: localItem.answerKeyId };
  });
}

/**
 * Pipeline completo de processamento real dos PDFs de prova e gabarito.
 * Extrai o texto nativo com PDF.js e identifica metadados, bancas, questões e respostas.
 */
export async function processExamFiles(
  examFile: File,
  answerKeyFile: File,
  onProgress?: (step: ProcessingStep, progress: number, label: string) => void
): Promise<ProcessedExamPipelineResult> {
  const stepLogs: string[] = [];

  // Etapa 1: Leitura textual do PDF da prova e do gabarito
  onProgress?.("extracting_text", 28, "Lendo texto da prova e do gabarito...");
  stepLogs.push("Iniciando extração textual com PDF.js");

  let examDoc;
  let answerKeyDoc;

  try {
    const [eDoc, aDoc] = await Promise.all([
      extractPdfText(examFile),
      extractPdfText(answerKeyFile)
    ]);
    examDoc = eDoc;
    answerKeyDoc = aDoc;
    stepLogs.push(`Texto extraído: ${examDoc.numPages} páginas da prova, ${answerKeyDoc.numPages} do gabarito`);
  } catch (error) {
    stepLogs.push("Aviso: Falha na extração de texto do PDF, usando fallback por nome");
    examDoc = { numPages: 1, fullText: "", pages: [] };
    answerKeyDoc = { numPages: 1, fullText: "", pages: [] };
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

  // Etapa 4: Mapeamento de Questões
  onProgress?.("detecting_questions", 68, `Mapeando questões (${detection.metadata.questionCount} encontradas)...`);
  stepLogs.push(`${detection.metadata.questionCount} questões detectadas no documento`);

  // Etapa 5: Detecção de Versão
  onProgress?.("detecting_version", 80, `Versão identificada: ${detection.metadata.versionName}`);
  stepLogs.push(`Versão do caderno: ${detection.metadata.versionName}`);

  // Etapa 6: Extração e Estruturação do Gabarito Oficial
  onProgress?.("extracting_answer_key", 92, "Estruturando respostas do gabarito oficial...");
  const extractedKey = extractAnswerKeyFromPdf(
    answerKeyDoc,
    detection.metadata.questionCount,
    detection.metadata.versionCode
  );

  const filledCount = extractedKey.items.filter((i) => i.status !== "unknown").length;
  stepLogs.push(`Gabarito: ${filledCount}/${extractedKey.items.length} respostas estruturadas automaticamente`);
  const extractedQuestions = extractQuestionsFromPdf(examDoc, detection.metadata.questionCount);
  stepLogs.push(`${extractedQuestions.length}/${detection.metadata.questionCount} enunciados mapeados para o relatório`);

  const now = new Date().toISOString();
  let questionAnalyses: QuestionAnalysis[] = extractedQuestions.map((question) => ({
    id: crypto.randomUUID(),
    examId: "",
    questionNumber: question.number,
    pageStart: question.pageStart,
    pageEnd: question.pageEnd,
    textContent: question.text,
    discipline: null,
    topic: null,
    subtopic: null,
    classificationConfidence: null,
    classificationSource: "local",
    createdAt: now
  }));

  // Se houver provedores configurados, aplica o consenso sem substituir evidência do PDF.
  try {
    const aiResponse = await fetch("/api/ai/analyze-exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        examText: examDoc.fullText.slice(0, 15000),
        answerKeyText: answerKeyDoc.fullText.slice(0, 60000),
        fileName: examFile.name,
        questionCount: detection.metadata.questionCount,
        boardHint: detection.detectedBoard,
        answerFormat: detection.answerFormat,
        versionHint: detection.detectedVersion,
        positionHint: detection.metadata.positionName,
        questions: extractedQuestions.map((question) => ({ number: question.number, text: question.text }))
      })
    });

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
          metadata: {
            ...detection.metadata,
            ...(aiData.metadata ?? {}),
            questionCount: aiData.metadata?.questionCount || detection.metadata.questionCount
          },
          answerKeyItems: mergeAiAnswerKeyWithPdfFallback(extractedKey.items, aiData.answerKeyItems),
          detection,
          extractedKey,
          questionAnalyses,
          stepLogs
        };
      }
    }
  } catch {
    // Fallback gracioso para a análise local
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
