# CHANGELOG — ProvaLab

Registro cronológico de todas as implementações e correções realizadas pelo **Agente Antigravity** durante a sessão de desenvolvimento paralelo.

---

## [Antigravity] — 2026-08-31 — Segunda Sessão de Desenvolvimento

## [Codex] — 2026-08-31 — análise automática sem spoiler

- Criado `src/features/processing/question-extractor.ts` para separar questões por número e página a partir do texto nativo do PDF.
- O pipeline passa a classificar conteúdos via Gemini, persistir os enunciados mapeados e disponibilizar as disciplinas e assuntos no relatório final.
- A etapa de importação do gabarito passou a ser protegida: confirma o vínculo sem mostrar alternativas ou pedir revisão manual.
- O armazenamento offline foi atualizado para a versão 4, incluindo análises de questões; a importação também envia o texto mapeado para `exam_questions` no Supabase.

## [Codex] — 2026-08-31 — consenso Gemini + Grok

- Criado `src/services/ai/grok-provider.ts`, adapter server-side para a API xAI compatível com OpenAI.
- A rota de análise agora executa Gemini e Grok de forma independente quando ambos estão configurados e retorna um único consenso.
- Respostas coincidentes entre provedores são aproveitadas; uma resposta encontrada apenas por um provedor preenche a lacuna; divergências ficam como `unknown` e o pipeline preserva a extração direta do PDF.
- `XAI_API_KEY` e `XAI_MODEL` foram documentadas como variáveis exclusivamente server-side. A API xAI é opcional e depende dos créditos/acesso da conta; Gemini continua sendo a opção gratuita quando disponível.

### 🆕 Criados

#### `src/features/processing/pdf-extractor.ts`
- Extrai o texto nativo de todas as páginas de um arquivo PDF no navegador usando `pdfjs-dist`.
- Função: `extractPdfText(file: File, maxPages?: number): Promise<ExtractedPdfDocument>`.
- Retorna `numPages`, `fullText` e `pages[]` com o texto de cada página.

#### `src/features/processing/exam-detector.ts`
- Analisa o texto extraído do PDF da prova para identificar automaticamente os metadados do concurso.
- Detecta: **Banca** (Cebraspe, FGV, FCC, Vunesp, CS-UFG/Instituto Verbena, IBFC, Quadrix, Cesgranrio, AOCP, Idecan, Consulplan, Fundatec, Fepese, Selecon), **Órgão/Concurso** (Tribunais, Polícias, INSS, TCU, etc.), **Cargo**, **Ano**, **Total de Questões**, **Versão/Caderno** e **Formato de Alternativas** (A-E, A-D, C/E, V/F).
- Função principal: `detectExamFromPdf(doc, fileName, answerKeyFileName): DetectionResult`.

#### `src/features/processing/answer-key-extractor.ts`
- Extrai e estrutura as alternativas corretas do PDF do gabarito oficial.
- Suporta padrões textuais: `01 - A`, `01. C`, `QUESTÃO 1: B`, `01 - ANULADA`, colunas compactas `1 A 2 B 3 C...`.
- Função: `extractAnswerKeyFromPdf(doc, expectedCount, versionCode?): ExtractedAnswerKey`.

#### `src/features/processing/exam-detector.test.ts`
- Testes unitários com Vitest:
  - Identifica CS-UFG/Instituto Verbena por texto da prova.
  - Identifica Cebraspe e formato C/E.
  - Extrai 60 questões mapeando marcadores "QUESTÃO XX".
  - Extrai gabarito com questões anuladas.

#### `src/services/ai/gemini-provider.ts`
- Adapter completo do **Google Gemini Free Tier** para a interface `AIProvider`.
- Usa API REST `generativelanguage.googleapis.com/v1beta` com `responseMimeType: "application/json"` para structured output.
- Modelo padrão: `gemini-2.5-flash` (gratuito no Google AI Studio).
- Métodos implementados:
  - `identifyExamMetadata(text, fileName)` — metadados do concurso.
  - `detectExamVersions(text)` — versões/cadernos.
  - `extractAnswerKey(text, questionCount)` — gabarito oficial.
  - `classifyQuestion(text)` — disciplina/tópico de uma questão.
  - `classifyQuestionsBatch(questions[])` — batch de disciplinas.
  - `generateQuestionExplanation(questionText, correctAnswer, userAnswer)` — comentário pedagógico.

#### `src/app/api/ai/analyze-exam/route.ts`
- API Route Next.js segura (server-side) que centraliza as chamadas ao Gemini.
- Não expõe `AI_API_KEY` para o navegador.
- Retorna `{ configured, metadata, answerKeyItems }`.
- Se `AI_PROVIDER` e `AI_API_KEY` não estiverem no `.env.local`, retorna `{ configured: false }` e o pipeline usa o parser local.

#### `src/features/pdf/components/PdfReviewWorkspace.tsx`
- Workspace completo de revisão da prova finalizada.
- Abre o PDF real com todas as anotações e rabiscos do aluno preservados.
- Painel lateral com filtros (*Todas*, *Erros*, *Acertos*, *Em branco*, *Anuladas*).
- Comparação lado a lado da resposta do usuário vs. gabarito oficial.

#### `src/features/error-notebook/components/ErrorNotebookView.tsx`
- Interface interativa do Caderno de Erros.
- Filtros de status: *Pendente*, *Revisado*, *Dominado*.
- Campo de notas pessoais de estudo por questão.
- Botão "Abrir no PDF" — navega para `/exams/[examId]/review`.
- Exclusão individual e contadores em tempo real.

#### `src/features/boards/components/BoardsView.tsx`
- Painel dinâmico de bancas examinadoras.
- Agrega provas, questões, taxa de acerto e histórico por banca usando dados do IndexedDB local.

#### `supabase/migrations/20260831000001_error_notebook.sql`
- Migration incremental (não interfere no schema inicial).
- Cria: ENUM `error_notebook_status` (`pending_review`, `reviewed`, `mastered`).
- Cria: Tabela `error_notebook_items` com RLS (4 políticas, acesso apenas por `user_id = auth.uid()`).
- Índices em `user_id`, `exam_id`, `status`, `sync_status`.

#### `src/features/scoring/scoring.test.ts`
- 6 casos de teste para o motor de correção determinístico.
- Valida: acertos, erros, brancos, anuladas, políticas `exclude_from_denominator` e `count_as_correct`, múltiplas alternativas aceitas e normalização de strings.

#### `src/utils/files.test.ts`
- Testes para validação de assinatura `%PDF-`, MIME, arquivos vazios e limites de bytes.

#### `src/features/pdf/coordinates.test.ts`
- Testes de invariância das coordenadas normalizadas (0 a 1) sob diferentes níveis de zoom.
- Inclui teste de pontos isolados.

---

### ✏️ Modificados

#### `src/features/pdf/components/PdfPageCanvas.tsx`
**Bug corrigido: escrita touch rolava a página para baixo em vez de desenhar.**

Antes:
```typescript
if (event.pointerType === "touch") return; // bloqueava TOQUE por completo
// ...
touchAction: tool === "selection" ? "pan-y pinch-zoom" : "pan-y" // pan-y capturava toque p/ scroll
```

Depois:
```typescript
// Toque PERMITIDO para desenhar.
// Palm rejection: ignora toque se uma stylus estiver ativa.
if (event.pointerType === "touch" && activePenPointerIdRef.current !== null) return;
// ...
touchAction: tool === "selection" ? "pan-y pinch-zoom" : "none" // "none" entrega o toque ao canvas
```

Outras melhorias:
- Suporte a ponto isolado (stroke com 1 ponto) renderizado como círculo.
- `releasePointerCapture` no `pointerUp` para limpeza do evento.
- Palm Rejection via `activePenPointerIdRef`.

#### `src/features/pdf/components/AnnotationToolbar.tsx`
- Ícone `MousePointer2` substituído por `Hand` para deixar claro que é "Navegar/Rolar".
- Ordenação dos botões: Caneta, Marca-texto, Borracha, Navegar.
- Descrições de acessibilidade atualizadas.

#### `src/features/processing/pipeline.ts`
- Função `processExamFiles` agora executa a pipeline completa de análise de PDF:
  1. Extrai texto de todos os PDFs com `extractPdfText`.
  2. Detecta metadados com `detectExamFromPdf`.
  3. Extrai gabarito com `extractAnswerKeyFromPdf`.
  4. Tenta enriquecer com Gemini via `/api/ai/analyze-exam` (fallback gracioso se offline).
- Manteve compatibilidade total com `extractMetadataDraft` e `createManualAnswerKeyDraft`.

#### `src/features/exams/components/NewExamFlow.tsx`
- `handleAnalyze` agora chama `processExamFiles` e exibe feedback em tempo real da análise.
- Card de processamento mostra barra de progresso com logs das etapas.
- Etapa 2 agora exibe metadados pré-preenchidos com seletor de Formato (A-E / A-D / C/E / V/F) e seletor de Versão/Caderno.
- Etapa 3 mostra o gabarito pré-preenchido com respostas extraídas do PDF, pronto para revisão rápida.
- Importado `FORMAT_OPTIONS` em vez da lista fixa de alternativas A-E.

#### `src/types/domain.ts`
- Adicionado: `type AnswerFormat = "A-E" | "A-D" | "C/E" | "V/F"`.
- Adicionado: `const FORMAT_OPTIONS: Record<AnswerFormat, AnswerOption[]>`.
- Adicionado: `answerFormat?: AnswerFormat` em `ExamMetadataDraft`.
- Adicionado: interfaces `ErrorNotebookItem` e `ErrorNotebookStatus`.

#### `src/features/offline/local-db.ts`
- Dexie atualizado para **versão 3** com migration incremental (sem apagar dados das v1/v2).
- Nova store: `errorNotebookItems: "id,userId,examId,attemptId,questionNumber,status,createdAt,syncStatus"`.
- `finishAttempt` grava automaticamente questões `incorrect` no caderno de erros offline.
- Novos helpers: `loadErrorNotebookItems`, `updateErrorNotebookItem`, `deleteErrorNotebookItem`.

#### `src/features/offline/sync-queue.ts`
- `error_notebook_item` adicionado na posição **9** do `ENTITY_SYNC_ORDER` (garante que FK `attempt_id` já exista).
- `pushItem` implementa `upsert`/`delete` para `error_notebook_item` no Supabase.

#### `src/services/ai/types.ts`
- `getConfiguredAIProvider()` agora instancia `GeminiProvider` quando `AI_PROVIDER=gemini`.

#### `src/features/exams/components/ExamResultView.tsx`
- Botão "Revisar no PDF" aponta para `/exams/[examId]/review`.

#### `src/app/exams/[examId]/review/page.tsx`
- Renderiza `PdfReviewWorkspace` em tela cheia.

#### `src/app/error-notebook/page.tsx`
- Renderiza `ErrorNotebookView` no `AppShell`.

#### `src/app/boards/page.tsx`
- Renderiza `BoardsView` no `AppShell`.

#### `.env.example`
- Adicionado bloco comentado com instruções do Gemini Free Tier:
  ```
  AI_PROVIDER=gemini
  AI_API_KEY=      # Obtenha em: https://aistudio.google.com/app/apikey
  AI_MODEL=gemini-2.5-flash
  ```

---

## ## O que o Codex deve fazer a seguir

### 1. (Alta Prioridade) Exportação de PDF Anotado
- Combinar a camada de strokes vetoriais com o PDF original usando `pdf-lib`.
- Permitir download do caderno com os rabiscos incorporados como layer vetorial no PDF.
- Arquivos envolvidos: `PdfAttemptWorkspace.tsx`, `PdfPageCanvas.tsx`, nova rota `/exams/[id]/export`.

### 2. (Alta Prioridade) Classificação Automática de Questões por Disciplina
- Extrair o texto de cada questão do PDF após o upload.
- Chamar `GeminiProvider.classifyQuestionsBatch` no `processExamFiles`.
- Salvar a classificação em uma nova coluna `discipline` / `topic` na tabela `answer_key_items`.
- Usar para filtros na tela de Resultados e no Caderno de Erros.

### 3. (Média Prioridade) Seletor Visual de Formato no Gabarito
- No `NewExamFlow`, etapa 3, renderizar as alternativas dinamicamente com base no `answerFormat` detectado.
- Exemplo: se C/E, mostrar apenas `C` e `E`. Se A-D, mostrar apenas A, B, C, D.

---

*Atualizado em: 2026-08-31 — Agente: Antigravity*
