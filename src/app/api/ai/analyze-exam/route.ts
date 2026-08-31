import { NextResponse } from "next/server";
import { createConsensus, type ProviderAnalysis } from "@/services/ai/consensus";
import { getConfiguredAIProviders } from "@/services/ai/types";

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
      questions?: Array<{ number: number; text: string }>;
    };

    if (!body.examText && !body.answerKeyText && !body.questions?.length) {
      return NextResponse.json({ error: "Texto da prova ou gabarito não fornecido." }, { status: 400 });
    }

    const jobs = await Promise.all(providers.map(async ({ name, provider }) => {
      try {
        const metadata = body.examText
          ? await provider.identifyExamMetadata({ text: body.examText, fileName: body.fileName || "prova.pdf" })
          : null;
        const questionCount = metadata?.questionCount || body.questionCount || 50;
        const answerKeyItems = body.answerKeyText
          ? await provider.extractAnswerKey({ text: body.answerKeyText, questionCount })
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
          ? (await Promise.all(chunks.map((questions) => provider.classifyQuestionsBatch({ questions })))).flat()
          : null;
        return { provider: name, metadata, answerKeyItems, questionClassifications, error: null };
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

    return NextResponse.json({
      configured: true,
      metadata: consensus.metadata,
      answerKeyItems: consensus.answerKeyItems,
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
