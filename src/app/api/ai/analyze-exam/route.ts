import { NextResponse } from "next/server";
import { buildBoardRecognitionContext } from "@/features/processing/board-profiles";
import type { AnswerFormat, AnswerKeyItem } from "@/types/domain";
import { createConsensus, type ProviderAnalysis } from "@/services/ai/consensus";
import { getConfiguredAIProviders, type AiPageImage } from "@/services/ai/types";

const PROVIDER_ANALYSIS_TIMEOUT_MS = 28_000;

function withTimeout<T>(operation: Promise<T>, providerName: string, timeoutMs = PROVIDER_ANALYSIS_TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`${providerName} não respondeu dentro do prazo de análise.`));
    }, timeoutMs);

    operation.then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        clearTimeout(timeout);
        reject(error);
      }
    );
  });
}

export async function POST(request: Request) {
  try {
    const providers = getConfiguredAIProviders();

    if (!providers.length) {
      return NextResponse.json(
        {
          configured: false,
          error: "Nenhum provedor de IA configurado. Configure Gemini e/ou XAI no ambiente do servidor."
        },
        { status: 200 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      examText?: string;
      answerKeyText?: string;
      fileName?: string;
      questionCount?: number;
      boardHint?: string | null;
      answerFormat?: AnswerFormat;
      versionHint?: string | null;
      positionHint?: string | null;
      classificationContext?: string;
      questions?: Array<{ number: number; text: string }>;
      pageImages?: AiPageImage[];
    };

    if (!body.examText && !body.answerKeyText && !body.questions?.length) {
      return NextResponse.json({ error: "Texto da prova ou gabarito não fornecido." }, { status: 400 });
    }

    const corpusContext = buildBoardRecognitionContext({
      boardHint: body.boardHint,
      text: `${body.examText ?? ""}\n${body.answerKeyText ?? ""}`,
      fileName: body.fileName,
      answerFormat: body.answerFormat,
      versionHint: body.versionHint,
      positionHint: body.positionHint
    });

    const jobs = await Promise.all(providers.map(async ({ name, provider }) => {
      try {
        return await withTimeout((async () => {
          const metadata = body.examText
            ? await provider.identifyExamMetadata({
                text: body.examText,
                fileName: body.fileName || "prova.pdf",
                corpusContext,
                pageImages: body.pageImages?.filter((image) => image.mimeType === "image/jpeg" && image.data.length <= 1_500_000).slice(0, 2)
              })
            : null;
          const questionCount = body.questionCount || metadata?.questionCount || 50;
          const answerKeyItems = body.answerKeyText
            ? await provider.extractAnswerKey({ text: body.answerKeyText, questionCount, corpusContext })
            : null;
          const chunks = body.questions?.length
            ? Array.from({ length: Math.ceil(body.questions.length / 30) }, (_, index) =>
                body.questions!.slice(index * 30, index * 30 + 30).map((question) => ({
                  number: question.number,
                  text: question.text.slice(0, 3000)
                }))
              )
            : [];
          const questionClassifications = chunks.length
            ? (await Promise.all(chunks.map((questions) => provider.classifyQuestionsBatch({
                questions,
                curriculumContext: body.classificationContext?.slice(0, 2200)
              })))).flat()
            : null;
          return { provider: name, metadata, answerKeyItems, questionClassifications, error: null };
        })(), name);
      } catch (error) {
        return {
          provider: name,
          metadata: null,
          answerKeyItems: null,
          questionClassifications: null,
          error: error instanceof Error ? error.message : "Falha desconhecida no provedor."
        };
      }
    }));

    const completed = jobs.filter((job): job is ProviderAnalysis & { error: null } => !job.error);
    const consensus = createConsensus(completed, body.questionCount || 50);
    const answerKeyItems = validateAnswerKeyItems(consensus.answerKeyItems, body.questionCount || 50, body.answerFormat);

    return NextResponse.json({
      configured: true,
      metadata: consensus.metadata,
      answerKeyItems,
      questionClassifications: consensus.questionClassifications,
      providers: jobs.map((job) => ({
        name: job.provider,
        status: job.error ? "failed" : "completed",
        error: job.error
      }))
    });
  } catch (error) {
    return NextResponse.json(
      {
        configured: true,
        error: error instanceof Error ? error.message : "Erro desconhecido ao processar com IA."
      },
      { status: 500 }
    );
  }
}

function validateAnswerKeyItems(items: AnswerKeyItem[] | null, questionCount: number, answerFormat?: AnswerFormat) {
  if (!items?.length || !answerFormat) return items;

  const allowedAnswers: Record<AnswerFormat, readonly string[]> = {
    "A-E": ["A", "B", "C", "D", "E"],
    "A-D": ["A", "B", "C", "D"],
    "C/E": ["C", "E"],
    "V/F": ["V", "F"]
  };
  const allowed = allowedAnswers[answerFormat];

  return items
    .filter((item) => item.questionNumber >= 1 && item.questionNumber <= questionCount)
    .map((item) => {
      if (item.status === "cancelled" || item.correctAnswer === null) return { ...item, correctAnswer: null };
      const answer = item.correctAnswer.toUpperCase();
      return allowed.includes(answer) ? { ...item, correctAnswer: answer } : { ...item, correctAnswer: null, status: "unknown" as const };
    });
}
