import type { AnswerKeyItem, ExamMetadataDraft } from "@/types/domain";
import type { AIProvider, AiPageImage, QuestionClassification } from "./types";

interface GrokResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string };
}

export class GrokProvider implements AIProvider {
  constructor(
    private readonly apiKey: string,
    private readonly model = "grok-4.6"
  ) {}

  private async callGrok(prompt: string, json = true, pageImages: AiPageImage[] = []): Promise<string> {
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
            content: "Você extrai dados de concursos públicos brasileiros com rigor. PDFs podem conter o caractere � no lugar de acentos e tabelas quebradas. Trate � como acento ilegível quando o contexto for claro. Para gabaritos tabulares, preserve rigorosamente a posição de cada célula, incluindo X e asteriscos. Não invente dados ausentes."
          },
          {
            role: "user",
            content: pageImages.length
              ? [
                  { type: "text", text: prompt },
                  ...pageImages.slice(0, 2).map((image) => ({ type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.data}` } }))
                ]
              : prompt
          }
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

  async identifyExamMetadata(input: { text: string; fileName: string; corpusContext?: string; pageImages?: AiPageImage[] }): Promise<ExamMetadataDraft> {
    const raw = await this.callGrok(`Analise o texto, as imagens da capa/cabecalho quando anexadas e o arquivo "${input.fileName}". Retorne somente este objeto JSON: {"title":string,"organization":string|null,"contestName":string|null,"positionName":string|null,"year":number|null,"boardName":string|null,"questionCount":number,"discursiveQuestionCount":number,"versionName":string,"versionCode":string,"metadataConfidence":number,"versionConfidence":number,"answerKeyConfidence":number}. questionCount deve conter somente as questões objetivas; redações e provas discursivas entram separadamente em discursiveQuestionCount. Use 0 quando não houver discursiva. Use null quando não houver evidência nos demais campos e confiança entre 0 e 1. Priorize a imagem da capa/cabecalho, depois texto destacado e nome do arquivo. Aceite � como acento ilegível somente quando a palavra completa for evidente. Nunca devolva fragmentos como "S DO QUADRO" ou palavras soltas como cargo. year deve ser o ano da edição do concurso no cabeçalho, não data de prova/publicação/acesso. ${input.corpusContext ?? ""} Texto: ${input.text.slice(0, 15000)}`, true, input.pageImages);
    return JSON.parse(raw) as ExamMetadataDraft;
  }

  async detectExamVersions(input: { text: string }): Promise<Array<{ name: string; code: string; confidence: number }>> {
    const raw = await this.callGrok(`Liste as versões/cadernos/cores de prova no texto. Retorne somente {"items":[{"name":string,"code":string,"confidence":number}]}. Texto: ${input.text.slice(0, 10000)}`);
    return (JSON.parse(raw) as { items?: Array<{ name: string; code: string; confidence: number }> }).items || [];
  }

  async extractAnswerKey(input: { text: string; questionCount: number; corpusContext?: string }): Promise<AnswerKeyItem[]> {
    const raw = await this.callGrok(`Extraia o gabarito oficial das ${input.questionCount} questões. Retorne somente {"items":[{"questionNumber":number,"correctAnswer":"A"|"B"|"C"|"D"|"E"|null,"status":"valid"|"cancelled"|"changed"|"unknown"}]}. O texto pode vir de tabela quebrada, sem acentos ou com caracteres trocados. Se houver vários cargos, turnos ou versões, isole primeiro o bloco da versão e do cargo indicados no contexto. Quando uma linha de números for seguida por respostas, associe por posição sem remover símbolos: "01 02 03 04 05" + "X C D C A" significa 1 cancelada, 2=C, 3=D, 4=C, 5=A. X e * isolado são cancelled/null; *B ou B* são changed mantendo B. Alguns PDFs listam o número em uma linha e a resposta na seguinte; isso também forma um par. Não adivinhe; use unknown/null para item sem evidência. ${input.corpusContext ?? ""} Texto: ${input.text.slice(0, 60000)}`);
    const parsed = (JSON.parse(raw) as { items?: Array<{ questionNumber: number; correctAnswer: string | null; status: "valid" | "cancelled" | "changed" | "unknown" }> }).items || [];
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

  async classifyQuestionsBatch(input: { questions: Array<{ number: number; text: string }>; curriculumContext?: string }): Promise<QuestionClassification[]> {
    const raw = await this.callGrok(`Atue como especialista na taxonomia de concursos públicos brasileiros. Para cada item, identifique a matéria efetivamente cobrada, o assunto central necessário para resolver e um subassunto objetivo quando houver. Analise enunciado e alternativas em conjunto. Ignore cabeçalhos, órgão, banca, páginas, rodapés e referências editoriais; use somente o próprio item e nunca misture questões. Retorne exatamente um resultado para cada número recebido, sem omissões ou duplicatas, no formato {"items":[{"questionNumber":number,"discipline":string,"topic":string|null,"subtopic":string|null,"confidence":number}]}. Use nomes curriculares específicos e consistentes, por exemplo: Língua Portuguesa/Interpretação de Texto; Administração Geral/Planejamento Estratégico/Matriz SWOT; Administração Financeira e Orçamentária/Créditos Adicionais; Direito Penal/Crimes contra a Administração Pública; Gestão de Projetos/Scrum; Banco de Dados/SQL. Não use Outros, Conhecimentos Gerais, Conteúdo a confirmar ou Em classificação quando o tema puder ser reconhecido. Se houver dúvida, reduza confidence em vez de inventar. O caractere � pode substituir acentos. O contexto curricular do edital serve apenas para desambiguar a taxonomia e não substitui o enunciado. Contexto curricular: ${input.curriculumContext || "não informado"}. Questões: ${JSON.stringify(input.questions.slice(0, 60))}`);
    return (JSON.parse(raw) as { items?: QuestionClassification[] }).items || [];
  }

  async generateQuestionExplanation(input: { questionText: string; correctAnswer: string; userAnswer: string | null }): Promise<string> {
    return this.callGrok(`Explique a questão de concurso. A resposta oficial é "${input.correctAnswer}"${input.userAnswer ? ` e o aluno marcou "${input.userAnswer}"` : ""}. Questão: ${input.questionText}`, false);
  }
}
