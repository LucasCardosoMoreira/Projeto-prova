import type { QuestionClassification } from "@/services/ai/types";

export interface StructuredQuestionOption {
  label: string;
  text: string;
}

export interface StructuredQuestionContent {
  associatedText: string | null;
  statement: string;
  options: StructuredQuestionOption[];
}

type OptionMarker = {
  label: string;
  index: number;
  contentStart: number;
  order: number;
};

const OPTION_LABELS = ["A", "B", "C", "D", "E"];
const STATEMENT_CUE = /\b(?:sobre o texto|com base (?:no|na|nos|nas)|de acordo com|segundo (?:o|a)|assinale|a partir d[oa]|em rela[cç][aã]o|no texto|na can[cç][aã]o|considerando)\b/gi;

function cleanImportedText(value: string) {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .replace(/[\u25a0\u25a1]{2,}/g, " ")
    .replace(/\uFFFD/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripQuestionHeading(value: string) {
  return value
    .replace(/^\s*(?:QUEST\S{0,3}|Q\.)\s*\d{1,3}\s*[:.\-\u2013]?\s*/i, "")
    .trim();
}

function stripTrailingLeak(value: string) {
  return value
    .split(/(?:\n|\s{2,})(?:QUEST\S{0,3}|Q\.)\s*\d{1,3}\b/i)[0]
    .split(/\bRASCUNHO\b/i)[0]
    .trim();
}

function collectOptionMarkers(source: string): OptionMarker[] {
  return Array.from(source.matchAll(/(?:^|\s)\(?([A-E])\)\s+/gi)).map((match, order) => ({
    label: match[1].toUpperCase(),
    index: match.index ?? 0,
    contentStart: (match.index ?? 0) + match[0].length,
    order
  }));
}

function chooseOptionSequence(markers: OptionMarker[]) {
  const candidates = markers.filter((marker) => marker.label === "A").map((start) => {
    const sequence = [start];
    let cursor = start.order;

    for (const expected of OPTION_LABELS.slice(1)) {
      const next = markers.find((marker) => marker.order > cursor && marker.label === expected);
      if (!next) break;
      sequence.push(next);
      cursor = next.order;
    }

    return sequence;
  });

  return candidates
    .filter((sequence) => sequence.length >= 4)
    .sort((a, b) => b.length - a.length || a[0].index - b[0].index)[0] ?? [];
}

function splitAssociatedText(value: string) {
  const cues = Array.from(value.matchAll(STATEMENT_CUE));
  const cue = cues.at(-1);
  const cueIndex = cue?.index ?? -1;

  if (cueIndex < 80) {
    return { associatedText: null, statement: value.trim() };
  }

  return {
    associatedText: value.slice(0, cueIndex).trim() || null,
    statement: value.slice(cueIndex).trim()
  };
}

export function structureQuestionContent(text: string): StructuredQuestionContent {
  const source = cleanImportedText(text);
  const markers = collectOptionMarkers(source);
  const sequence = chooseOptionSequence(markers);

  if (!sequence.length) {
    const statement = stripQuestionHeading(stripTrailingLeak(source));
    return { associatedText: null, statement, options: [] };
  }

  const body = stripQuestionHeading(source.slice(0, sequence[0].index));
  const splitBody = splitAssociatedText(body);
  const options = sequence.flatMap((marker) => {
    const nextMarker = markers[marker.order + 1];
    const end = nextMarker?.index ?? source.length;
    const optionText = stripTrailingLeak(source.slice(marker.contentStart, end));
    return optionText ? [{ label: marker.label, text: optionText }] : [];
  });

  return {
    associatedText: splitBody.associatedText,
    statement: splitBody.statement,
    options
  };
}

export function buildQuestionAnalysisText(text: string) {
  const content = structureQuestionContent(text);
  return [
    content.associatedText ? `Texto associado: ${content.associatedText}` : null,
    `Enunciado: ${content.statement}`,
    ...content.options.map((option) => `${option.label}) ${option.text}`)
  ].filter(Boolean).join("\n");
}

export function needsQuestionContentRepair(text: string) {
  const labels = collectOptionMarkers(cleanImportedText(text)).map((marker) => marker.label);
  return OPTION_LABELS.some((label) => labels.filter((item) => item === label).length > 1);
}

export function inferQuestionClassification(questionNumber: number, text: string): QuestionClassification {
  const source = cleanImportedText(text).toLocaleLowerCase("pt-BR");
  const result = classifyByRules(source);

  return {
    questionNumber,
    discipline: result.discipline,
    topic: result.topic,
    subtopic: result.subtopic,
    confidence: result.confidence
  };
}

function classifyByRules(source: string): Omit<QuestionClassification, "questionNumber"> {
  if (/\b(sql|banco de dados|sgbd|consulta|tabela|chave prim[aá]ria|normaliza[cç][aã]o)\b/.test(source)) {
    return classification("Banco de Dados", /\bsql\b/.test(source) ? "SQL" : "Modelagem de Dados", null, 0.72);
  }
  if (/\b(rede de computadores|tcp\/ip|endere[cç]o ip|roteador|protocolo|firewall)\b/.test(source)) {
    return classification("Redes de Computadores", "Protocolos e Arquitetura de Redes", null, 0.7);
  }
  if (/\b(algoritmo|programa[cç][aã]o|javascript|python|java|estrutura de dados)\b/.test(source)) {
    return classification("Tecnologia da Informação", "Programação", null, 0.68);
  }
  if (/\b(constitui[cç][aã]o|direitos fundamentais|controle de constitucionalidade|poder constituinte)\b/.test(source)) {
    return classification("Direito Constitucional", "Direito Constitucional", null, 0.7);
  }
  if (/\b(ato administrativo|licita[cç][aã]o|administra[cç][aã]o p[uú]blica|servidor p[uú]blico|lei 8\.112)\b/.test(source)) {
    return classification("Direito Administrativo", "Administração Pública", null, 0.7);
  }
  if (/\b(estatuto da crian[cç]a|eca|adolescente|lei 8\.069)\b/.test(source)) {
    return classification("Legislação", "Estatuto da Criança e do Adolescente", null, 0.72);
  }
  if (/\b(porcentagem|probabilidade|equa[cç][aã]o|fun[cç][aã]o|geometria|raz[aã]o|propor[cç][aã]o)\b/.test(source)) {
    return classification("Matemática", "Raciocínio Matemático", null, 0.67);
  }
  if (/\b(ortografi|acentua[cç][aã]o|grafia|acordo ortogr[aá]fico)\b/.test(source)) {
    return classification("Língua Portuguesa", "Ortografia e Acentuação", null, 0.76);
  }
  if (/\b(sintaxe|ora[cç][aã]o|concord[aâ]ncia|reg[eê]ncia|crase|pronome|verbo|sujeito|predicado)\b/.test(source)) {
    return classification("Língua Portuguesa", "Sintaxe", null, 0.71);
  }
  if (/\b(texto|autor|sentido|interpreta[cç][aã]o|inferir|ideia principal|charge|tirinha)\b/.test(source)) {
    return classification("Língua Portuguesa", "Interpretação de Texto", null, 0.65);
  }
  if (/\b(educa[cç][aã]o|aprendizagem|curr[ií]culo|did[aá]tica|pedagog)\b/.test(source)) {
    return classification("Conhecimentos Pedagógicos", "Fundamentos da Educação", null, 0.62);
  }

  return classification("Conhecimentos Gerais", "Conteúdo a confirmar", null, 0.25);
}

function classification(discipline: string, topic: string, subtopic: string | null, confidence: number) {
  return { discipline, topic, subtopic, confidence };
}
