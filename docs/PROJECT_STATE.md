# ProvaLab — Estado do Projeto

> **Para o Codex**: Leia este arquivo primeiro. Ele resume o estado atual do projeto em 5 minutos.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Framework | Next.js 16 (App Router, `src/app/`) |
| Linguagem | TypeScript (strict) |
| Estilo | Tailwind CSS v4 |
| Renderização de PDF | `pdfjs-dist` (canvas nativo, sem `iframe`) |
| Banco Local | Dexie IndexedDB (offline-first, v3) |
| Banco Remoto | Supabase Postgres com RLS |
| Sincronização | Fila local → Supabase Storage/Postgres |
| IA | Gemini + Grok/xAI opcional, com consenso server-side |
| Testes | Vitest |

---

## Estrutura de Diretórios Relevante

```
src/
├── app/                              # Rotas Next.js App Router
│   ├── api/ai/analyze-exam/          # API Route de consenso Gemini + Grok (server-side)
│   ├── boards/                       # Painel de Bancas
│   ├── error-notebook/               # Caderno de Erros
│   ├── exams/[examId]/
│   │   ├── attempt/[attemptId]/      # Workspace de resolução de prova
│   │   ├── review/                   # Revisão da prova no PDF real
│   │   └── result/                   # Tela de resultado
│   └── exams/new/                    # Importação de nova prova
├── features/
│   ├── boards/                       # BoardsView (painel de bancas)
│   ├── error-notebook/               # ErrorNotebookView (caderno de erros)
│   ├── exams/
│   │   ├── components/NewExamFlow.tsx    # Fluxo de importação em 4 etapas
│   │   └── services/exam-import.ts      # Salva prova no Dexie e agenda sync
│   ├── offline/
│   │   ├── local-db.ts               # Dexie v3 (schema e helpers)
│   │   └── sync-queue.ts             # Fila de sincronização com Supabase
│   ├── pdf/
│   │   ├── components/
│   │   │   ├── PdfAttemptWorkspace.tsx   # Workspace principal de resolução
│   │   │   ├── PdfPageCanvas.tsx         # Canvas com PDF + anotações (CORRIGIDO)
│   │   │   ├── PdfReviewWorkspace.tsx    # Revisão pós-prova no PDF real
│   │   │   └── AnnotationToolbar.tsx     # Barra flutuante de ferramentas
│   │   └── coordinates.test.ts
│   ├── processing/
│   │   ├── pdf-extractor.ts          # Extração de texto do PDF via pdfjs-dist
│   │   ├── exam-detector.ts          # Detecção de banca, cargo, questões, versão
│   │   ├── answer-key-extractor.ts   # Extração estruturada do gabarito em PDF
│   │   └── pipeline.ts               # Orquestra extração + IA + fallback
│   └── scoring/
│       └── scoring.ts                # Motor de correção determinístico (SEM IA)
├── services/
│   └── ai/
│       ├── types.ts                  # Interface AIProvider + registro dos provedores
│       ├── gemini-provider.ts        # Adapter Google Gemini
│       ├── grok-provider.ts          # Adapter Grok/xAI
│       └── consensus.ts              # Regras determinísticas de consenso
└── types/domain.ts                   # Todas as tipagens do domínio
```

---

## Variáveis de Ambiente

### `.env.local` (obrigatório)

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=eyJhbGci...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGci...
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### `.env.local` (opcional, para IA)

```env
# Google Gemini Free Tier
# Obtenha a chave em: https://aistudio.google.com/app/apikey
AI_PROVIDER=gemini
AI_API_KEY=AIzaSy...
AI_MODEL=gemini-2.5-flash

# Grok/xAI (opcional, segunda análise)
XAI_API_KEY=xai-...
XAI_MODEL=grok-4.6
```

> Sem as variáveis de IA, o sistema funciona 100% com o parser local (PDF.js + Regex). As variáveis de IA só acrescentam precisão — não bloqueiam nada.

---

## Banco de Dados

### Migrations aplicadas:

1. `supabase/migrations/20260831000000_initial_schema.sql` — Schema inicial (16 tabelas, RLS completo).
2. `supabase/migrations/20260831000001_error_notebook.sql` — Tabela de caderno de erros.

### Tabelas principais:

| Tabela | Descrição |
|---|---|
| `exams` | Prova importada (título, banca, cargo, etc.) |
| `exam_files` | Blob do PDF da prova e do gabarito no Storage |
| `exam_versions` | Versão/caderno da prova (Tipo A, B, etc.) |
| `answer_keys` | Gabarito vinculado a uma versão |
| `answer_key_items` | Alternativa correta de cada questão |
| `attempts` | Tentativa de resolução de um usuário |
| `answers` | Resposta marcada pelo usuário por questão |
| `annotations` | Strokes vetoriais (anotações no PDF) |
| `results` | Pontuação calculada deterministicamente |
| `error_notebook_items` | Caderno de erros offline com sync |

---

## Regras de Negócio Críticas

1. **O PDF É A PROVA.** O PDF real do usuário é sempre aberto e renderizado. Nunca substituir por HTML.
2. **Correção 100% Determinística.** A IA não calcula notas. O scoring.ts compara `user_answers` vs `answer_key_items` com regras puras.
3. **Offline-First.** Toda escrita vai primeiro para o Dexie local. A sync com Supabase é enfileirada e acontece quando há conexão.
4. **Dispositivo Principal.** Tablet Android 10–12 polegadas (Redmi Pad 2), landscape 16:10. Stylus escreve, dedo rola.
5. **Touch vs Stylus.** `touchAction: "none"` quando qualquer ferramenta de desenho está ativa. `touchAction: "pan-y pinch-zoom"` somente na ferramenta Navegar.

---

## Status de cada Feature

| Feature | Status |
|---|---|
| Workspace de resolução (PDF real) | ✅ Pronta |
| Escrita com toque/dedo e stylus | ✅ Corrigida |
| Identificação automática de PDFs | ✅ Pronta |
| Consenso Gemini + Grok/xAI | ✅ Implementado; Grok aguarda chave xAI |
| Motor de correção determinístico | ✅ Pronto |
| Gabarito extraído automaticamente | ✅ Pronto |
| Revisão no PDF com rabiscos | ✅ Pronta |
| Caderno de Erros | ✅ Pronto |
| Painel de Bancas | ✅ Pronto |
| Dashboard | ✅ Pronto |
| Suporte a A-E / A-D / C/E / V/F | ✅ Tipado |
| Sincronização Offline → Supabase | ✅ Pronta |
| Exportação de PDF anotado | ❌ Pendente |
| Classificação de questões por disciplina via IA | ✅ Implementada no processamento e relatório |
| Gabarito sem spoiler na importação | ✅ Implementado |
| Seletor de formato no fluxo de gabarito | ✅ Implementado |

---

## Tarefas Pendentes Detalhadas

### 1. Exportação de PDF Anotado
Combinar o PDF original com os strokes das anotações usando `pdf-lib`. O usuário poderia baixar seu caderno de prova com os rabiscos incorporados.

Arquivos a criar/modificar:
- `src/features/pdf/services/pdf-export.ts` (novo — usar `pdf-lib`)
- `src/app/exams/[examId]/attempt/[attemptId]/export/route.ts` (nova rota)

### 2. Ativação da segunda IA em produção
O Gemini já pode ser configurado por `AI_PROVIDER=gemini`, `AI_API_KEY` e `AI_MODEL=gemini-2.5-flash`. Para habilitar a segunda análise, defina `XAI_API_KEY` e, opcionalmente, `XAI_MODEL=grok-4.6` na Vercel. A xAI cobra a API por uso ou créditos da conta; sem essa chave, o Gemini e o parser local continuam funcionando.

---

*Documento mantido por: Agente Antigravity — Última atualização: 2026-08-31*
