import type { AnswerKeyItem, ExamMetadataDraft } from "@/types/domain";

export interface AIProvider {
  identifyExamMetadata(input: { text: string; fileName: string }): Promise<ExamMetadataDraft>;
  detectExamVersions(input: { text: string }): Promise<Array<{ name: string; code: string; confidence: number }>>;
  extractAnswerKey(input: { text: string; questionCount: number }): Promise<AnswerKeyItem[]>;
  classifyQuestion(input: { text: string }): Promise<{
    discipline: string;
    topic: string | null;
    subtopic: string | null;
    confidence: number;
  }>;
  classifyQuestionsBatch(input: { questions: Array<{ number: number; text: string }> }): Promise<
    Array<{
      questionNumber: number;
      discipline: string;
      topic: string | null;
      subtopic: string | null;
      confidence: number;
    }>
  >;
  generateQuestionExplanation(input: {
    questionText: string;
    correctAnswer: string;
    userAnswer: string | null;
  }): Promise<string>;
}

export function getConfiguredAIProvider(): AIProvider | null {
  const provider = process.env.AI_PROVIDER?.toLowerCase();
  const key = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL || "gemini-2.5-flash";

  if (!provider || !key) return null;

  if (provider === "gemini" || provider === "google") {
    // Import dinâmico ou classe direta
    const { GeminiProvider } = require("./gemini-provider");
    return new GeminiProvider(key, model);
  }

  throw new Error(`Provedor de IA "${provider}" não é suportado no momento. Use "gemini".`);
}
