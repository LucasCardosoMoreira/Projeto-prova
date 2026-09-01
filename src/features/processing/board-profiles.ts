import type { AnswerFormat } from "@/types/domain";

export interface BoardProfile {
  name: string;
  aliases: RegExp;
  answerFormat: AnswerFormat;
  recognitionNotes: string[];
}

const BOARD_PROFILES: BoardProfile[] = [
  {
    name: "Cebraspe",
    aliases: /\b(cebraspe|cespe|centro brasileiro de pesquisa em avalia)\b/i,
    answerFormat: "C/E",
    recognitionNotes: [
      "Os itens são julgados em CERTO (C) ou ERRADO (E), não em alternativas A-E.",
      "A numeração pode aparecer isolada no início do enunciado, sem a palavra QUESTÃO.",
      "Não inferir penalidade ou regra de pontuação a partir do formato do cartão-resposta."
    ]
  },
  {
    name: "FGV",
    aliases: /\b(fgv|fundacao getulio vargas)\b/i,
    answerFormat: "A-E",
    recognitionNotes: [
      "A capa registra TIPO 1, TIPO 2, TIPO 3 ou TIPO 4; a versão deve ser preservada antes de associar o gabarito.",
      "Cada questão objetiva tem cinco alternativas, A até E.",
      "A quantidade de questões pode estar declarada na seção SUA PROVA da capa."
    ]
  },
  {
    name: "Instituto Verbena / UFG",
    aliases: /\b(instituto verbena|iv\s*\/\s*ufg)\b/i,
    answerFormat: "A-D",
    recognitionNotes: [
      "O cabeçalho pode usar apenas a sigla IV/UFG.",
      "O caderno pode combinar questões objetivas A-D e prova discursiva; somente as objetivas entram no gabarito.",
      "A tabela de disciplinas na capa é evidência forte para a quantidade de questões objetivas."
    ]
  },
  {
    name: "Centro de Seleção UFG",
    aliases: /\b(centro de selecao.*ufg|cs\s*-\s*ufg|ufg\s*-\s*tae)\b/i,
    answerFormat: "A-D",
    recognitionNotes: [
      "Questões objetivas usam quatro alternativas, A até D.",
      "Gabaritos finais podem usar X para questão anulada e asterisco para resposta alterada.",
      "Ao ler tabelas, X ocupa uma célula: nunca deslocar as respostas seguintes."
    ]
  },
  {
    name: "IBFC",
    aliases: /\b(ibfc|instituto brasileiro de formacao e capacitacao)\b/i,
    answerFormat: "A-E",
    recognitionNotes: [
      "A versão pode aparecer no cabeçalho como VERSÃO A, B, C ou D.",
      "O mesmo caderno pode conter parte discursiva e blocos alternativos de língua estrangeira.",
      "Não somar um bloco de idioma alternativo como questões adicionais do mesmo candidato."
    ]
  },
  {
    name: "Vunesp",
    aliases: /\b(vunesp|fundacao para o vestibular da unesp)\b/i,
    answerFormat: "A-E",
    recognitionNotes: [
      "A capa pode indicar PROVA OBJETIVA e registrar a quantidade de questões nas instruções.",
      "Cada questão objetiva usa alternativas A até E.",
      "Caracteres de marcação da capa podem vir corrompidos; priorize texto legível e numeração."
    ]
  },
  {
    name: "AOCP",
    aliases: /\b(aocp|instituto aocp|assessoria em organizacao de concursos)\b/i,
    answerFormat: "A-E",
    recognitionNotes: [
      "O número da prova pode aparecer como PROVA 01 e não deve ser confundido com uma questão.",
      "O caderno pode conter redação após as questões objetivas; mantenha os blocos separados.",
      "Questões objetivas usam alternativas A até E."
    ]
  }
];

export function findBoardProfile(boardHint: string | null | undefined, text = "", fileName = "") {
  const source = `${boardHint ?? ""}\n${fileName}\n${text.slice(0, 12000)}`;
  return BOARD_PROFILES.find((profile) => profile.aliases.test(source)) ?? null;
}

export function getExpectedAnswerFormat(boardHint: string | null | undefined, text = "", fileName = "") {
  return findBoardProfile(boardHint, text, fileName)?.answerFormat ?? null;
}

export function buildBoardRecognitionContext(input: {
  boardHint?: string | null;
  text?: string;
  fileName?: string;
  answerFormat?: AnswerFormat | null;
  versionHint?: string | null;
}) {
  const profile = findBoardProfile(input.boardHint, input.text, input.fileName);
  const answerFormat = input.answerFormat ?? profile?.answerFormat;

  if (!profile && !answerFormat && !input.versionHint) return "";

  return [
    "Contexto de reconhecimento obtido de cadernos reais do ProvaLab.",
    profile ? `Banca provável: ${profile.name}.` : null,
    answerFormat ? `Formato esperado: ${answerFormat}.` : null,
    input.versionHint ? `Versão detectada localmente: ${input.versionHint}.` : null,
    ...(profile?.recognitionNotes ?? []),
    "Use este contexto somente para validar evidências do PDF. Nunca invente resposta, versão, órgão ou questão ausente."
  ].filter(Boolean).join("\n");
}
