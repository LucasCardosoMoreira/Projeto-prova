import { NextResponse } from "next/server";
import { getConfiguredAIProvider } from "@/services/ai/types";

export async function POST(request: Request) {
  try {
    const ai = getConfiguredAIProvider();

    if (!ai) {
      return NextResponse.json(
        {
          configured: false,
          error: "Nenhum provedor de IA configurado. Preencha AI_PROVIDER e AI_API_KEY no .env.local."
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

    let metadata = null;
    let answerKeyItems = null;
    let questionClassifications = null;

    if (body.examText) {
      metadata = await ai.identifyExamMetadata({
        text: body.examText,
        fileName: body.fileName || "prova.pdf"
      });
    }

    const count = metadata?.questionCount || body.questionCount || 50;

    if (body.answerKeyText) {
      answerKeyItems = await ai.extractAnswerKey({
        text: body.answerKeyText,
        questionCount: count
      });
    }

    if (body.questions?.length) {
      const chunks = Array.from({ length: Math.ceil(body.questions.length / 30) }, (_, index) =>
        body.questions!.slice(index * 30, index * 30 + 30).map((question) => ({
          number: question.number,
          text: question.text.slice(0, 3000)
        }))
      );
      questionClassifications = (await Promise.all(chunks.map((questions) => ai.classifyQuestionsBatch({ questions })))).flat();
    }

    return NextResponse.json({
      configured: true,
      metadata,
      answerKeyItems,
      questionClassifications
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
