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
    .split("\n")
    .filter((line) => !isPageFurniture(line))
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isPageFurniture(line: string) {
  const normalized = line.trim();
  if (!normalized || normalized.length > 190) return false;
  return (
    /\bp[aá]gina\s+\d+\b/i.test(normalized) ||
    /confidencial\s+at[eé]\s+o\s+momento/i.test(normalized) ||
    /\binstituto\s+aocp\b/i.test(normalized) ||
    /^ufg\/?cs\s+concurso\s+p[uú]blico/i.test(normalized) ||
    /_(?:m[eé]dio|superior)$/i.test(normalized)
  );
}

function stripQuestionHeading(value: string) {
  return value
    .replace(/^\s*[\u25ac\u25a0\u25a1\-\u2013\u2014]*\s*(?:(?:QUEST\S{0,3}|Q\.)\s*)?\d{1,3}\s*(?:[:.\-\u2013]|[\u25ac\u25a0\u25a1]+)?\s*/i, "")
    .trim();
}

function stripTrailingLeak(value: string) {
  return value
    .split(/(?:\n|\s{2,})[\u25ac\u25a0\u25a1\-\u2013\u2014]*\s*(?:QUEST\S{0,3}|Q\.)\s*\d{1,3}\b/i)[0]
    .split(/\bT[ÉE]CNICO\s+JUDICI[ÁA]RIO\s*-\s*[ÁA]REA\b/i)[0]
    .split(/\bTRIBUNAL\s+REGIONAL\s+FEDERAL\b.*?\bINSTITUTO\s+AOCP\b/i)[0]
    .split(/\bRASCUNHO\b/i)[0]
    .split(/\bPROVA\s+DISCURSIVA\b/i)[0]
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
  const cleaned = cleanImportedText(text);
  if (cleaned.length < 80) return true;
  const content = structureQuestionContent(cleaned);
  if (content.statement.length < 20 || content.options.length < 3) return true;
  const labels = collectOptionMarkers(cleaned).map((marker) => marker.label);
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
  if (/\b(estrutura anal[ií]tica do projeto|gr[aá]fico de gantt|caminho cr[ií]tico|gest[aã]o de projetos?)\b/.test(source)) {
    return classification("Gestão de Projetos", "Planejamento de Projetos", "EAP, cronograma e caminho crítico", 0.8);
  }
  if (/\b(scrum|product owner|scrum master|sprint|product backlog)\b/.test(source)) {
    return classification("Gestão de Projetos", "Métodos Ágeis", "Scrum", 0.84);
  }
  if (/\b(matriz swot|pontos? fracos?|pontos? fortes?|oportunidades|amea[cç]as|planejamento estrat[eé]gico)\b/.test(source)) {
    return classification("Administração Geral", "Planejamento Estratégico", "Matriz SWOT", 0.82);
  }
  if (/\b(diagrama de ishikawa|diagrama de pareto|histograma|gest[aã]o da qualidade|controle estat[ií]stico de processo)\b/.test(source)) {
    return classification("Administração Geral", "Gestão da Qualidade", "Ferramentas da Qualidade", 0.82);
  }
  if (/\b(lideran[cç]a transacional|lideran[cç]a transformacional|teoria dos dois fatores|hawthorne|teoria cl[aá]ssica|teorias administrativas)\b/.test(source)) {
    return classification("Administração Geral", /lideran[cç]a/.test(source) ? "Liderança" : "Teorias da Administração", null, 0.8);
  }
  if (/\b(lei or[cç]ament[aá]ria anual|cr[eé]ditos? adicionais?|receitas? correntes?|despesas? de custeio|lei n?[ºo]?\s*4\.320|responsabilidade fiscal|princ[ií]pio or[cç]ament[aá]rio)\b/.test(source)) {
    return classification("Administração Financeira e Orçamentária", "Orçamento Público", null, 0.8);
  }
  if (/\b(c[oó]digo penal|crime|imputabilidade penal|medidas? de seguran[cç]a|peculato|administra[cç][aã]o da justi[cç]a)\b/.test(source)) {
    return classification("Direito Penal", "Parte Geral e Crimes em Espécie", null, 0.76);
  }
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
  if (/\b(meio ambiente|sustentabilidade|ecologicamente equilibrado|ecossistemas?|patrim[oô]nio gen[eé]tico)\b/.test(source)) {
    return classification("Sustentabilidade", "Proteção do Meio Ambiente", null, 0.76);
  }
  if (/\b(pessoa com defici[eê]ncia|acessibilidade|curatela|barreiras? de acessibilidade)\b/.test(source)) {
    return classification("Direitos Humanos e Acessibilidade", "Estatuto da Pessoa com Deficiência", null, 0.78);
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
  if (/\b(porcentagem|probabilidade|equa[cç][aã]o|fun[cç][aã]o|geometria|propor[cç][aã]o|fra[cç][aã]o|m[eé]dia aritm[eé]tica|raz[aã]o entre)\b/.test(source)) {
    return classification("Matemática", "Raciocínio Matemático", null, 0.67);
  }
  if (/\b(apenas uma (?:afirma[cç][aã]o|assertiva).{0,30}verdadeira|proposi[cç][oõ]es? l[oó]gicas?|nega[cç][aã]o l[oó]gica)\b/.test(source)) {
    return classification("Raciocínio Lógico", "Lógica Proposicional", null, 0.7);
  }
  if (/\b(educa[cç][aã]o|aprendizagem|curr[ií]culo|did[aá]tica|pedagog)\b/.test(source)) {
    return classification("Conhecimentos Pedagógicos", "Fundamentos da Educação", null, 0.62);
  }

  return classification("Conhecimentos Gerais", "Conteúdo a confirmar", null, 0.25);
}

function classification(discipline: string, topic: string, subtopic: string | null, confidence: number) {
  return { discipline, topic, subtopic, confidence };
}
