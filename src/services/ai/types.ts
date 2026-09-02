import type { AnswerKeyItem, ExamMetadataDraft } from "@/types/domain";

export type AIProviderName = "gemini" | "grok";

export interface QuestionClassification {
  questionNumber: number;
  discipline: string;
  topic: string | null;
  subtopic: string | null;
  confidence: number;
}

export interface AiPageImage {
  pageNumber: number;
  data: string;
  mimeType: "image/jpeg";
}

export interface ConfiguredAIProvider {
  name: AIProviderName;
  provider: AIProvider;
}

export interface AIProvider {
  identifyExamMetadata(input: { text: string; fileName: string; corpusContext?: string; pageImages?: AiPageImage[] }): Promise<ExamMetadataDraft>;
  detectExamVersions(input: { text: string }): Promise<Array<{ name: string; code: string; confidence: number }>>;
  extractAnswerKey(input: { text: string; questionCount: number; corpusContext?: string }): Promise<AnswerKeyItem[]>;
  classifyQuestion(input: { text: string }): Promise<{
    discipline: string;
    topic: string | null;
    subtopic: string | null;
    confidence: number;
  }>;
  classifyQuestionsBatch(input: { questions: Array<{ number: number; text: string }>; curriculumContext?: string }): Promise<QuestionClassification[]>;
  generateQuestionExplanation(input: {
    questionText: string;
    correctAnswer: string;
    userAnswer: string | null;
  }): Promise<string>;
}

export function getConfiguredAIProvider(): AIProvider | null {
  return getConfiguredAIProviders()[0]?.provider ?? null;
}

export function getConfiguredAIProviders(): ConfiguredAIProvider[] {
  const configured: ConfiguredAIProvider[] = [];
  const legacyProvider = process.env.AI_PROVIDER?.toLowerCase();
  const geminiKey = process.env.GEMINI_API_KEY ||
    (legacyProvider === "gemini" || legacyProvider === "google" ? process.env.AI_API_KEY : undefined);

  if (geminiKey) {
    const { GeminiProvider } = require("./gemini-provider");
    const configuredGeminiModel = process.env.GEMINI_MODEL || process.env.AI_MODEL;
    const geminiModel = !configuredGeminiModel || configuredGeminiModel === "gemini-2.5-flash"
      ? "gemini-3.6-flash"
      : configuredGeminiModel;
    configured.push({
      name: "gemini",
      provider: new GeminiProvider(geminiKey, geminiModel)
    });
  }

  if (process.env.XAI_API_KEY) {
    const { GrokProvider } = require("./grok-provider");
    configured.push({
      name: "grok",
      provider: new GrokProvider(process.env.XAI_API_KEY, process.env.XAI_MODEL || "grok-4.6")
    });
  }

  return configured;
}
