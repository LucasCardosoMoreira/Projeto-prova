import type { AnswerKeyItem, ExamMetadataDraft } from "@/types/domain";
import type { AIProvider, QuestionClassification } from "./types";

interface GrokResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string };
}

export class GrokProvider implements AIProvider {
  constructor(
    private readonly apiKey: string,
    private readonly model = "grok-4.6"
  ) {}

  private async callGrok(prompt: string, json = true): Promise<string> {
    const response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          {
            role: "system",
            content: "Você extrai dados de concursos públicos brasileiros com rigor. PDFs podem ter texto sem acentos, caracteres trocados ou tabelas quebradas. Reconstrua palavras apenas quando o contexto for claro e não invente dados ausentes."
          },
          { role: "user", content: prompt }
        ],
        temperature: 0.1,
        max_tokens: 8192,
        ...(json ? { response_format: { type: "json_object" } } : {})
      })
    });

    if (!response.ok) {
      throw new Error(`Grok API error (${response.status}): ${await response.text()}`);
    }

    const data = (await response.json()) as GrokResponse;
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("Grok não retornou nenhum texto de resposta.");
    return content;
  }

  async identifyExamMetadata(input: { text: string; fileName: string }): Promise<ExamMetadataDraft> {
    const raw = await this.callGrok(`Analise o texto de uma prova de concurso e o arquivo "${input.fileName}". Retorne somente este objeto JSON: {"title":string,"organization":string|null,"contestName":string|null,"positionName":string|null,"year":number|null,"boardName":string|null,"questionCount":number,"versionName":string,"versionCode":string,"metadataConfidence":number,"versionConfidence":number,"answerKeyConfidence":number}. Use null quando não houver evidência e confiança entre 0 e 1. O texto pode ter perdido acentos; reconstrua apenas quando houver contexto claro. Texto: ${input.text.slice(0, 15000)}`);
    return JSON.parse(raw) as ExamMetadataDraft;
  }

  async detectExamVersions(input: { text: string }): Promise<Array<{ name: string; code: string; confidence: number }>> {
    const raw = await this.callGrok(`Liste as versões/cadernos/cores de prova no texto. Retorne somente {"items":[{"name":string,"code":string,"confidence":number}]}. Texto: ${input.text.slice(0, 10000)}`);
    return (JSON.parse(raw) as { items?: Array<{ name: string; code: string; confidence: number }> }).items || [];
  }

  async extractAnswerKey(input: { text: string; questionCount: number }): Promise<AnswerKeyItem[]> {
    const raw = await this.callGrok(`Extraia o gabarito oficial das ${input.questionCount} questões. Retorne somente {"items":[{"questionNumber":number,"correctAnswer":"A"|"B"|"C"|"D"|"E"|null,"status":"valid"|"cancelled"|"changed"}]}. O texto pode vir de tabela quebrada, sem acentos ou com caracteres trocados: associe números e alternativas pela ordem visual. Não adivinhe: use null e "cancelled" apenas quando o texto indicar anulação; omita itens sem evidência. Texto: ${input.text.slice(0, 25000)}`);
    const parsed = (JSON.parse(raw) as { items?: Array<{ questionNumber: number; correctAnswer: string | null; status: "valid" | "cancelled" | "changed" }> }).items || [];
    const createdAt = new Date().toISOString();
    return parsed.map((item) => ({
      id: crypto.randomUUID(),
      answerKeyId: "",
      questionNumber: item.questionNumber,
      correctAnswer: item.correctAnswer,
      status: item.status || "valid",
      createdAt
    }));
  }

  async classifyQuestion(input: { text: string }): Promise<{ discipline: string; topic: string | null; subtopic: string | null; confidence: number }> {
    const raw = await this.callGrok(`Classifique a questão por disciplina, assunto e subassunto. Retorne somente {"discipline":string,"topic":string|null,"subtopic":string|null,"confidence":number}. Questão: ${input.text}`);
    return JSON.parse(raw);
  }

  async classifyQuestionsBatch(input: { questions: Array<{ number: number; text: string }> }): Promise<QuestionClassification[]> {
    const raw = await this.callGrok(`Classifique cada questão por disciplina, assunto e subassunto. Retorne somente {"items":[{"questionNumber":number,"discipline":string,"topic":string|null,"subtopic":string|null,"confidence":number}]}. Questões: ${JSON.stringify(input.questions.slice(0, 60))}`);
    return (JSON.parse(raw) as { items?: QuestionClassification[] }).items || [];
  }

  async generateQuestionExplanation(input: { questionText: string; correctAnswer: string; userAnswer: string | null }): Promise<string> {
    return this.callGrok(`Explique a questão de concurso. A resposta oficial é "${input.correctAnswer}"${input.userAnswer ? ` e o aluno marcou "${input.userAnswer}"` : ""}. Questão: ${input.questionText}`, false);
  }
}
