# ProvaLab

Resolva. Corrija. Evolua.

ProvaLab é uma PWA tablet-first para resolução de provas de concursos públicos em PDF. O fluxo central preserva o PDF original, adiciona uma camada vetorial de anotações por cima do documento, mantém respostas e rabiscos em IndexedDB e prepara sincronização com Supabase.

## Stack

- Next.js App Router
- TypeScript
- React
- Tailwind CSS
- PDF.js (`pdfjs-dist`)
- Dexie / IndexedDB
- Supabase Auth, PostgreSQL e Storage
- PWA com service worker próprio
- Vercel-ready

## Setup

1. Instale as dependências:

```bash
npm install
```

2. Copie as variáveis de ambiente:

```bash
cp .env.example .env.local
```

3. Preencha:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
NEXT_PUBLIC_APP_URL=
AI_PROVIDER=
AI_API_KEY=
AI_MODEL=
XAI_API_KEY=
XAI_MODEL=
```

`SUPABASE_SERVICE_ROLE_KEY` existe apenas para rotinas server-side futuras. Nunca exponha essa chave no cliente.

4. Aplique as migrations do Supabase:

```bash
supabase migration up
```

5. Rode a aplicação:

```bash
npm run dev
```

## Scripts

- `npm run dev`: desenvolvimento
- `npm run build`: build de produção
- `npm run start`: servidor de produção
- `npm run lint`: lint
- `npm run typecheck`: checagem TypeScript
- `npm run test`: testes unitários
- `npm run test:e2e`: testes ponta a ponta

## Fluxo MVP

1. Usuário envia o PDF da prova e o PDF oficial do gabarito.
2. O app valida extensão, MIME, tamanho, arquivo vazio e assinatura interna de PDF.
3. O sistema confirma metadados e vincula o gabarito automaticamente, sem mostrar as respostas antes da finalização.
4. Prova é salva offline no dispositivo e, quando configurado, sincronizada com Supabase.
5. Workspace abre o PDF real com PDF.js.
6. Anotações são desenhadas em camada vetorial com coordenadas relativas à página.
7. Cartão-resposta salva respostas, marcações e progresso de tentativa.
8. Correção compara respostas do usuário com gabarito estruturado, sem decisão por IA; a IA apenas identifica disciplina e assunto de cada questão para o relatório.

## Rotas

- `/dashboard`: início.
- `/exams`: biblioteca de provas.
- `/exams/new`: importação de prova e gabarito.
- `/exams/[examId]`: detalhe da prova.
- `/exams/[examId]/attempt/[attemptId]`: workspace de resolução.
- `/exams/[examId]/review`: revisão da prova.
- `/exams/[examId]/result`: relatório de resultado.
- `/performance`: desempenho.
- `/performance/disciplines/[id]`: detalhe de disciplina.
- `/notebooks`: biblioteca de cadernos digitais.
- `/notebooks/[notebookId]`: editor offline-first com páginas, canvas infinito e anotações.
- `/boards`, `/questions`, `/error-notebook`, `/settings`: áreas preparadas para evolução.
- `/login`, `/register`, `/reset-password`: autenticação.

## Supabase

A migration inicial em `supabase/migrations/20260831000000_initial_schema.sql` cria:

- tabelas de usuário, provas, arquivos, versões, gabaritos, questões, tentativas, respostas, anotações, resultados e jobs;
- enums compartilhados para status;
- constraints e índices;
- RLS em todas as tabelas expostas;
- buckets privados `exam-files`, `generated-files` e `avatars`;
- policies de Storage por pasta de usuário.

## Documentação

- `docs/STITCH_AUDIT.md`: leitura das referências visuais.
- `docs/ARCHITECTURE.md`: arquitetura do produto.
- `docs/ROADMAP.md`: fases MVP, V1 e V2.
- `docs/NOTEBOOKS.md`: arquitetura do módulo de Cadernos, páginas, canvas, PDF e sincronização.

---

## ⚡ Handoff — Leitura Obrigatória para o Codex

Antes de continuar o desenvolvimento, leia os três documentos abaixo **nesta ordem**:

| Documento | Propósito |
|---|---|
| [`docs/PROJECT_STATE.md`](./docs/PROJECT_STATE.md) | Estado atual de cada feature (✅ Pronta / ❌ Pendente) + stack e variáveis de ambiente |
| [`docs/HANDOFF_ANTIGRAVITY.md`](./docs/HANDOFF_ANTIGRAVITY.md) | O que foi encontrado, o que foi implementado, bugs corrigidos, migrations e pendências |
| [`docs/CHANGELOG_ANTIGRAVITY.md`](./docs/CHANGELOG_ANTIGRAVITY.md) | Diff técnico completo: cada arquivo criado/modificado e o que mudou nele |

---

## 🤖 Análise por IA

O projeto usa o **Gemini** para análise automática de PDFs e pode consultar o **Grok (xAI)** como uma segunda fonte. As duas análises são comparadas no servidor: dados coincidentes recebem maior confiança, dados encontrados por apenas uma IA preenchem lacunas e divergências de gabarito ficam protegidas pelo extrator do PDF.

Ative o Gemini adicionando ao `.env.local`:

```env
AI_PROVIDER=gemini
AI_API_KEY=sua_chave_aqui  # Obtenha grátis em: https://aistudio.google.com/app/apikey
AI_MODEL=gemini-2.5-flash
```

Para acrescentar o Grok, mantenha a chave apenas no ambiente do servidor:

```env
XAI_API_KEY=sua_chave_xai
XAI_MODEL=grok-4.6
```

O Gemini pode ter acesso gratuito pelo Google AI Studio. A API xAI é cobrada por uso conforme a conta e os créditos disponíveis; o Grok é opcional e o sistema continua com Gemini e o parser local quando ele não estiver configurado. Sem IA configurada, o parser local (PDF.js + Regex) assume automaticamente.
