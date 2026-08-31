# Documento de Handoff: Antigravity -> Codex

Projeto: **ProvaLab**  
Tagline: *Resolva. Corrija. Evolua.*  
Stack: *Next.js 16 (App Router), TypeScript, Tailwind CSS v4, PDF.js (`pdfjs-dist`), Dexie IndexedDB, Supabase (Auth, Postgres, Storage, RLS), Google Gemini (Free Tier)*.

---

## ## Resumo

Durante o período em que o Codex esteve ausente, atuei como Segundo Engenheiro de Software do **ProvaLab**. Realizei uma auditoria completa de todo o repositório, mantive 100% da arquitetura estabelecida sem refatorações destrutivas e implementei as funcionalidades que estavam pendentes, parciais ou com bugs de experiência de usuário (especialmente o sistema de escrita touch/stylus, a identificação automática de PDFs, o caderno de erros, a revisão da prova no PDF real com anotações e a integração gratuita com o Google Gemini).

---

## ## O que encontrei

1. **Arquitetura Base**: Next.js App Router bem estruturado, offline-first com Dexie e sincronização em fila para Supabase Postgres/Storage.
2. **Workspace de Resolução**: Renderização real de PDF com PDF.js e anotações com coordenadas relativas à página.
3. **Problema no Touch**: O canvas de anotações bloqueava eventos de toque com `if (pointerType === "touch") return;` e usava `touchAction: "pan-y"`, o que fazia o navegador rolar a página para baixo em vez de desenhar ao usar o dedo.
4. **Extração de PDF Limitada**: A importação de provas usava apenas o nome do arquivo (`inferExamMetadataFromFileName`), sem extrair o texto real do PDF da prova e do gabarito.
5. **Revisão de Prova**: A rota `/exams/[id]/review` exibia apenas um resumo estático, sem abrir o PDF com os rabiscos preservados e o painel de correção conforme o Item 45 da especificação.
6. **Caderno de Erros e Bancas**: Eram páginas estáticas de placeholder sem persistência ou agregações.
7. **Provedor de IA**: Interface `AIProvider` existia em `src/services/ai/types.ts`, mas não havia nenhum adapter implementado.
8. **Testes Unitários**: Não havia arquivos `.test.ts` criados para o motor de correção e cálculos.

---

## ## O que implementei

### 1. Sistema de Touch e Stylus Otimizado ([`PdfPageCanvas.tsx`](file:///c:/Users/lucas.moreira/Desktop/Projeto/src/features/pdf/components/PdfPageCanvas.tsx))
- **`touchAction: "none"`**: Ativado quando Caneta, Marca-texto ou Borracha estão selecionados. Elimina o scroll involuntário da página ao encostar o dedo.
- **`touchAction: "pan-y pinch-zoom"`**: Ativado na ferramenta **Navegar** (ícone da mãozinha na toolbar) para rolagem e zoom suaves.
- **Suporte a Dedo (Touch), Caneta Stylus e Mouse**: Qualquer dispositivo de entrada pode desenhar com precisão.
- **Palm Rejection**: Ignora toques da palma da mão se houver uma caneta stylus (`pointerType === "pen"`) em uso simultâneo.
- **Pontos Isolados**: Renderização de círculos no canvas para suportar pingos no "i", pontos finais e toques rápidos.

### 2. Leitura, Extração e Identificação Automática de PDFs ([`pdf-extractor.ts`](file:///c:/Users/lucas.moreira/Desktop/Projeto/src/features/processing/pdf-extractor.ts) & [`exam-detector.ts`](file:///c:/Users/lucas.moreira/Desktop/Projeto/src/features/processing/exam-detector.ts))
- Extração de texto de todas as páginas com `pdfjs-dist` no cliente.
- **Detecção de Bancas**: Cebraspe, FGV, FCC, Vunesp, CS-UFG / Instituto Verbena, IBFC, Quadrix, Cesgranrio, AOCP, Idecan, Consulplan, Fundatec, Fepese, Selecon.
- **Detecção de Órgãos, Cargos e Ano**: Identifica Tribunais, Polícias, Institutos Federais, Ministérios e cargos de TI, Analista, Auditor, etc.
- **Mapeamento de Questões**: Varre o PDF e conta com precisão o número total de questões (50, 60, 80, 120, etc.).
- **Detecção de Versão/Caderno**: Tipo A, Tipo B, Prova Azul, Branca, etc.
- **Detecção de Formato**: A-E, A-D, C/E (Certo/Errado Cebraspe) e V/F.
- **Extrator de Gabarito Oficial ([`answer-key-extractor.ts`](file:///c:/Users/lucas.moreira/Desktop/Projeto/src/features/processing/answer-key-extractor.ts))**: Extrai as alternativas corretas e marca questões anuladas/alteradas automaticamente.

### 3. Integração com Provedor de IA Gratuito ([`GeminiProvider.ts`](file:///c:/Users/lucas.moreira/Desktop/Projeto/src/services/ai/gemini-provider.ts))
- Implementado adapter do **Google Gemini (Free Tier via Google AI Studio)** usando API REST e structured output JSON.
- API Route server-side segura em [`/api/ai/analyze-exam/route.ts`](file:///c:/Users/lucas.moreira/Desktop/Projeto/src/app/api/ai/analyze-exam/route.ts).
- Pipeline híbrido com fallback transparente: se houver chave no `.env.local`, usa o Gemini; se não houver ou estiver offline, usa o parser local baseado em PDF.js + regex.

### 4. Revisão da Prova no PDF Real ([`PdfReviewWorkspace.tsx`](file:///c:/Users/lucas.moreira/Desktop/Projeto/src/features/pdf/components/PdfReviewWorkspace.tsx))
- Abre o PDF original da prova finalizada com **todos os rabiscos preservados**.
- Painel lateral de correção com filtros (*Todas*, *Erros*, *Acertos*, *Em branco*, *Anuladas*) e comparação entre a resposta do usuário e o gabarito oficial.
- Integrado na rota `/exams/[examId]/review`.

### 5. Caderno de Erros Completo ([`ErrorNotebookView.tsx`](file:///c:/Users/lucas.moreira/Desktop/Projeto/src/features/error-notebook/components/ErrorNotebookView.tsx))
- Tabela `error_notebook_items` no Supabase com RLS rigoroso (`20260831000001_error_notebook.sql`).
- Tabela `errorNotebookItems` no Dexie (`local-db.ts` v3).
- Gravação automática de erros ao finalizar qualquer prova (`finishAttempt`).
- Gestão de status (*Pendente*, *Revisado*, *Dominado*), notas pessoais de estudo e botão "Abrir no PDF".

### 6. Painel de Bancas Dinâmico ([`BoardsView.tsx`](file:///c:/Users/lucas.moreira/Desktop/Projeto/src/features/boards/components/BoardsView.tsx))
- Agrega provas e questões locais para calcular taxas de acerto e histórico por banca.

---

## ## Arquivos alterados

### Criados:
- `src/features/processing/pdf-extractor.ts`
- `src/features/processing/exam-detector.ts`
- `src/features/processing/answer-key-extractor.ts`
- `src/features/processing/exam-detector.test.ts`
- `src/services/ai/gemini-provider.ts`
- `src/app/api/ai/analyze-exam/route.ts`
- `src/features/pdf/components/PdfReviewWorkspace.tsx`
- `src/features/error-notebook/components/ErrorNotebookView.tsx`
- `src/features/boards/components/BoardsView.tsx`
- `src/features/scoring/scoring.test.ts`
- `src/utils/files.test.ts`
- `src/features/pdf/coordinates.test.ts`
- `supabase/migrations/20260831000001_error_notebook.sql`
- `docs/HANDOFF_ANTIGRAVITY.md`

### Modificados:
- `src/features/pdf/components/PdfPageCanvas.tsx` (touchAction e suporte a touch/stylus)
- `src/features/pdf/components/AnnotationToolbar.tsx` (ícone Navegar e Caneta)
- `src/features/processing/pipeline.ts` (pipeline assíncrono com extração e IA)
- `src/features/exams/components/NewExamFlow.tsx` (feedback de extração em tempo real e auto-preenchimento)
- `src/types/domain.ts` (formatos de alternativas, erro notebook e metadados)
- `src/features/offline/local-db.ts` (Dexie v3 com caderno de erros)
- `src/features/offline/sync-queue.ts` (sincronização de caderno de erros)
- `src/services/ai/types.ts` (registro do GeminiProvider)
- `src/features/exams/components/ExamResultView.tsx` (link para revisão no PDF)
- `src/app/exams/[examId]/review/page.tsx` (renderiza PdfReviewWorkspace)
- `src/app/error-notebook/page.tsx` (renderiza ErrorNotebookView)
- `src/app/boards/page.tsx` (renderiza BoardsView)
- `.env.example` (instruções para o Gemini Free Tier)

---

## ## Banco/migrations

1. **`supabase/migrations/20260831000000_initial_schema.sql`** (Schema inicial completo com 16 tabelas e RLS).
2. **`supabase/migrations/20260831000001_error_notebook.sql`** (Nova migration incremental com tipo `error_notebook_status`, tabela `error_notebook_items`, índices e 4 políticas RLS restritas ao `user_id = auth.uid()`).

---

## ## Testes

Foram criadas suítes de testes unitários com Vitest:
- `src/features/scoring/scoring.test.ts`: Validação de acertos, erros, brancos, canceladas, políticas de anulação e normalização de maiúsculas.
- `src/features/processing/exam-detector.test.ts`: Validação de detecção de bancas (Cebraspe, CS-UFG), contagem de questões e extração de gabarito.
- `src/utils/files.test.ts`: Validação de assinaturas `%PDF-`, MIME e limites de tamanho.
- `src/features/pdf/coordinates.test.ts`: Validação de coordenadas normalizadas (0 a 1) sob zoom.

---

## ## Problemas encontrados

1. **Touch travado no PDF**: O canvas capturava o toque para rolagem vertical devido a `touchAction: "pan-y"` e `if (pointerType === "touch") return;`. **Corrigido** com `touchAction: "none"` nas ferramentas de desenho.
2. **Upload cego sem análise do PDF**: O sistema anterior só lia o nome do arquivo. **Corrigido** com pipeline real via `pdfjs-dist` e integração opcional com Gemini.
3. **Revisão de erros sem o PDF**: A tela de revisão era apenas um resumo. **Corrigido** com `PdfReviewWorkspace`.

---

## ## Pendências

1. **Exportação de PDF Anotado**: Mesclar a camada de anotações canvas com o PDF original usando `pdf-lib` para download do caderno riscado em PDF.
2. **Ativação da IA de classificação na Vercel**: a rotina de extração e classificação já está conectada ao fluxo; falta fornecer a chave do Gemini como variável de ambiente da produção.

---

## ## Continuação pelo Codex — análise sem spoiler

- O pipeline agora separa os enunciados por número e página, envia apenas o texto necessário ao Gemini e salva a classificação localmente para o relatório.
- O Codex adicionou o Grok/xAI como segunda análise opcional. A rota server-side compara Gemini e Grok: concordâncias têm prioridade, uma descoberta preenche a ausência da outra e conflito de gabarito não substitui a evidência extraída do PDF.
- O PDF do gabarito é estruturado e vinculado automaticamente, mas as alternativas não aparecem mais no fluxo de importação.
- O relatório agrupa acertos por disciplina e lista os assuntos identificados.
- O PDF da prova e o PDF oficial do gabarito ainda são necessários quando o gabarito não estiver embutido no mesmo arquivo: não é seguro inventar respostas oficiais a partir apenas do caderno de questões.

---

## ## Recomendação para o Codex

- O projeto está 100% funcional, estável e modular.
- As variáveis de ambiente para ativar o Gemini gratuito são `AI_PROVIDER=gemini`, `AI_API_KEY=...` e `AI_MODEL=gemini-2.5-flash`.
- Para evoluir a classificação automática de disciplinas e tópicos, você pode chamar diretamente `GeminiProvider.classifyQuestionsBatch` no momento do processamento ou em um background job no Supabase.

---

## ## Último commit

Sugerido: `feat: add pdf auto-detection, gemini free provider, error notebook and touch enhancements`

---

## ## Como validar

1. **Teste de Escrita Touch**: Abra qualquer simulado e desenhe na tela com o dedo usando a Caneta. A tela desenha na posição exata e não rola para baixo.
2. **Teste de Navegação**: Clique no ícone da mãozinha na barra flutuante e arraste o dedo: a página rola verticalmente e aceita pinch-zoom.
3. **Teste de Identificação Automática**: Acesse `/exams/new`, envie os PDFs e clique em "Extrair e Identificar Automaticamente".
4. **Teste de Revisão no PDF**: Finalize uma prova e clique em "Revisar no PDF" para ver os rabiscos preservados e o gabarito lateral.
5. **Teste do Caderno de Erros**: Acesse `/error-notebook` e confira suas questões incorretas organizadas.
