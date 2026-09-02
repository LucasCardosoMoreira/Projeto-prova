import type { AnswerKeyItem, ExamMetadataDraft } from "@/types/domain";
import type { AIProvider, AiPageImage } from "./types";

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number;
  };
}

export class GeminiProvider implements AIProvider {
  private apiKey: string;
  private model: string;
  private baseUrl: string;

  constructor(apiKey: string, model = "gemini-3.6-flash") {
    this.apiKey = apiKey;
    this.model = model || "gemini-3.6-flash";
    this.baseUrl = "https://generativelanguage.googleapis.com/v1beta/models";
  }

  private async callGemini(prompt: string, jsonSchema?: boolean, pageImages: AiPageImage[] = []): Promise<string> {
    const url = `${this.baseUrl}/${this.model}:generateContent?key=${this.apiKey}`;

    const body: Record<string, unknown> = {
      contents: [
        {
          parts: [
            { text: prompt },
            ...pageImages.slice(0, 2).map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.data } }))
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 8192
      }
    };

    if (jsonSchema) {
      (body.generationConfig as Record<string, unknown>).responseMimeType = "application/json";
    }

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${errText}`);
    }

    const data: GeminiResponse = await response.json();
    const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!candidateText) {
      throw new Error("Gemini não retornou nenhum texto de resposta.");
    }

    return candidateText;
  }

  async identifyExamMetadata(input: { text: string; fileName: string; corpusContext?: string; pageImages?: AiPageImage[] }): Promise<ExamMetadataDraft> {
    const prompt = `Você é um assistente especialista em concursos públicos brasileiros.
Analise o texto extraído da prova de concurso público e o nome do arquivo "${input.fileName}".
O PDF pode conter o caractere "�" no lugar de letras acentuadas. Trate-o como acento ilegível quando a palavra e o contexto forem evidentes, por exemplo "MUNIC�PIO" = "MUNICÍPIO" e "QUEST�O" = "QUESTÃO". Não descarte um cabeçalho por esse motivo.

Prioridade de evidência: imagem da capa/cabeçalho anexada > texto destacado em caixa alta > nome do arquivo > referências bibliográficas e datas de acesso. O campo year é o ano da edição do concurso no cabeçalho, não data de prova, publicação, assinatura ou acesso. O cargo pode aparecer isolado em caixa alta no fim da capa. A banca pode aparecer como sigla, por exemplo "IV/UFG". Nunca retorne fragmentos como "S DO QUADRO" ou palavras soltas: quando o nome completo não estiver legível, use null.
${input.corpusContext ? `\n${input.corpusContext}\n` : ""}
Identifique e retorne estritamente um JSON com a seguinte estrutura:

{
  "title": "Título legível da prova (Ex: IFG - 2024 - Técnico de TI)",
  "organization": "Nome do órgão (Ex: IFG, Polícia Federal, TJ-SP, INSS) ou null",
  "contestName": "Nome do concurso ou null",
  "positionName": "Nome do cargo/função (Ex: Técnico de Tecnologia da Informação) ou null",
  "year": 2024, // número com 4 dígitos ou null
  "boardName": "Nome da banca examinadora (Ex: Cebraspe, FGV, FCC, Vunesp, CS-UFG / Instituto Verbena, IBFC, Quadrix, Cesgranrio) ou null",
  "questionCount": 60, // somente o total de questões objetivas
  "discursiveQuestionCount": 0, // total de questões discursivas/redações, separado das objetivas
  "versionName": "Tipo A", // Ex: Tipo A, Tipo B, Prova Azul, Tipo 1
  "versionCode": "A", // Código simplificado da versão (A, B, C, D, etc.)
  "metadataConfidence": 0.95, // número entre 0 e 1
  "versionConfidence": 0.90, // número entre 0 e 1
  "answerKeyConfidence": 0.85
}

Texto da prova (primeiras páginas e trechos):
${input.text.slice(0, 15000)}`;

    const rawJson = await this.callGemini(prompt, true, input.pageImages);
    return JSON.parse(rawJson) as ExamMetadataDraft;
  }

  async detectExamVersions(input: { text: string }): Promise<Array<{ name: string; code: string; confidence: number }>> {
    const prompt = `Analise o texto e liste todas as versões/cadernos/cores de prova mencionadas.
Retorne um array JSON:
[
  { "name": "Tipo A", "code": "A", "confidence": 0.95 }
]

Texto:
${input.text.slice(0, 10000)}`;

    const rawJson = await this.callGemini(prompt, true);
    return JSON.parse(rawJson);
  }

  async extractAnswerKey(input: { text: string; questionCount: number; corpusContext?: string }): Promise<AnswerKeyItem[]> {
    const prompt = `Você é um extrator de gabaritos oficiais de concursos públicos.
Analise o texto do gabarito oficial e extraia as respostas para as ${input.questionCount} questões.
O PDF pode ter texto sem acentos, caracteres trocados ou tabelas quebradas em linhas. Leia a sequência visual de números e alternativas e não adivinhe uma resposta sem evidência.

Regra obrigatória para tabelas: quando houver uma linha de números seguida por uma linha de respostas, alinhe cada posição pelo índice, inclusive símbolos. "01 02 03 04 05" seguido de "X C D C A" significa: 1 anulada, 2=C, 3=D, 4=C, 5=A. "D*", "B*" ou "*B" mantém a letra como resposta e recebe status "changed". "X" e asterisco isolado significam status "cancelled" e correctAnswer null. Nunca pule X ou * nem desloque a coluna seguinte.

Quando o PDF reunir vários cargos, turnos ou versões, isole primeiro o bloco correspondente à versão indicada no contexto. Não use o primeiro bloco apenas porque aparece antes no arquivo. Alguns documentos extraem cada par como uma linha com o número e a linha seguinte com a letra; trate isso como uma resposta válida.

Para cada questão, identifique:
- questionNumber (número inteiro, 1 a ${input.questionCount})
- correctAnswer ("A", "B", "C", "D", "E" ou "C", "E" para Cebraspe; se anulada, use null)
- status ("valid", "cancelled", "changed", "unknown")
${input.corpusContext ? `\n${input.corpusContext}\n` : ""}

Retorne estritamente um array JSON com todos os itens de 1 a ${input.questionCount}:
[
  {
    "questionNumber": 1,
    "correctAnswer": "C",
    "status": "valid"
  },
  {
    "questionNumber": 2,
    "correctAnswer": null,
    "status": "cancelled"
  }
]

Texto do gabarito:
${input.text.slice(0, 60000)}`;

    const rawJson = await this.callGemini(prompt, true);
    const parsed = JSON.parse(rawJson) as Array<{
      questionNumber: number;
      correctAnswer: string | null;
      status: "valid" | "cancelled" | "changed" | "unknown";
    }>;

    const now = new Date().toISOString();
    return parsed.map((item) => ({
      id: crypto.randomUUID(),
      answerKeyId: "",
      questionNumber: item.questionNumber,
      correctAnswer: item.correctAnswer,
      status: item.status || "valid",
      createdAt: now
    }));
  }

  async classifyQuestion(input: { text: string }): Promise<{
    discipline: string;
    topic: string | null;
    subtopic: string | null;
    confidence: number;
  }> {
    const prompt = `Classifique a questão de concurso público por disciplina, assunto e subassunto.
Retorne estritamente um JSON:
{
  "discipline": "Nome da disciplina (Ex: Língua Portuguesa, Direito Constitucional, Banco de Dados, Redes de Computadores)",
  "topic": "Assunto principal (Ex: SQL, Sintaxe, Direitos Fundamentais)",
  "subtopic": "Subassunto detalhado ou null",
  "confidence": 0.95
}

Enunciado da questão:
${input.text}`;

    const rawJson = await this.callGemini(prompt, true);
    return JSON.parse(rawJson);
  }

  async classifyQuestionsBatch(input: { questions: Array<{ number: number; text: string }>; curriculumContext?: string }): Promise<
    Array<{
      questionNumber: number;
      discipline: string;
      topic: string | null;
      subtopic: string | null;
      confidence: number;
    }>
  > {
    const prompt = `Atue como especialista na taxonomia de conteúdos de concursos públicos brasileiros. Classifique cada questão pela MATÉRIA efetivamente cobrada, pelo ASSUNTO central necessário para resolvê-la e por um SUBASSUNTO objetivo quando houver.
Cada item já foi isolado e contém, quando disponíveis, as seções "Texto associado", "Enunciado" e alternativas A-E. Analise enunciado e alternativas em conjunto. Ignore cabeçalhos, nome do órgão, banca, número da página, rodapés e referências editoriais. Nunca transfira texto, matéria ou assunto de uma questão para outra.
Devolva exatamente um resultado para cada questionNumber recebido, mantendo os mesmos números e sem duplicatas. Use uma taxonomia curricular específica e consistente. Exemplos: "Língua Portuguesa" / "Interpretação de Texto"; "Administração Geral" / "Planejamento Estratégico" / "Matriz SWOT"; "Administração Financeira e Orçamentária" / "Créditos Adicionais"; "Direito Penal" / "Crimes contra a Administração Pública"; "Gestão de Projetos" / "Scrum"; "Banco de Dados" / "SQL". Não use "Outros", "Conhecimentos Gerais", "Conteúdo a confirmar" ou "Em classificação" quando o tema puder ser reconhecido.
O caractere "�" pode substituir um acento; use o contexto para reconhecer o texto, sem inventar conteúdo ausente. O contexto curricular do edital serve somente para desambiguar a taxonomia; nunca atribua um assunto que não esteja sustentado pelo enunciado.
Contexto curricular do edital: ${input.curriculumContext || "não informado"}
Retorne estritamente um array JSON:
[
  {
    "questionNumber": 1,
    "discipline": "Língua Portuguesa",
    "topic": "Interpretação de Texto",
    "subtopic": null,
    "confidence": 0.95
  }
]

Confidence deve estar entre 0 e 1. Se o assunto não estiver claro, reduza confidence em vez de inventar.

Questões:
${JSON.stringify(input.questions.slice(0, 60))}`;

    const rawJson = await this.callGemini(prompt, true);
    return JSON.parse(rawJson);
  }

  async generateQuestionExplanation(input: {
    questionText: string;
    correctAnswer: string;
    userAnswer: string | null;
  }): Promise<string> {
    const prompt = `Você é um professor experiente de concursos públicos.
Comente a seguinte questão explicando detalhadamente:
1. Por que a alternativa "${input.correctAnswer}" é a correta.
2. Por que as demais alternativas estão incorretas.${
      input.userAnswer ? `\n(O aluno marcou a alternativa "${input.userAnswer}").` : ""
    }

Questão:
${input.questionText}`;

    return this.callGemini(prompt, false);
  }
}
