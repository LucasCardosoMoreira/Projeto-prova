# Arquitetura

## Visão Geral

ProvaLab é uma aplicação Next.js com App Router, organizada por domínio em `src/features`. O produto é offline-first no workspace: PDF, respostas, anotações e estado da tentativa são gravados primeiro em IndexedDB e sincronizados em lote com Supabase quando houver sessão e conexão.

## Frontend

- `src/app`: rotas Next.js.
- `src/components`: layout, navegação, marca e componentes básicos.
- `src/features/exams`: importação, biblioteca e resultado.
- `src/features/pdf`: workspace de PDF e renderização com PDF.js.
- `src/features/answer-sheet`: cartão-resposta.
- `src/features/offline`: IndexedDB e fila de sincronização.
- `src/features/scoring`: correção determinística.
- `src/services/ai`: contrato de provedores de IA.

## PDF

O workspace usa `pdfjs-dist` no cliente. O PDF original é aberto como `Blob` salvo em IndexedDB ou como URL futura assinada pelo Supabase Storage. Cada página é renderizada em canvas com `devicePixelRatio` para nitidez.

As páginas são carregadas sob demanda com `IntersectionObserver`, evitando renderizar o documento inteiro de uma vez em resolução máxima.

## Anotações

As anotações ficam em uma camada canvas independente sobre a página renderizada. Cada stroke salva:

- página;
- ferramenta;
- cor;
- espessura;
- opacidade;
- pontos relativos `x` e `y`;
- pressão quando disponível.

Como as coordenadas são relativas à página, os rabiscos permanecem alinhados quando zoom, tamanho da tela ou orientação mudam.

## Touch E Stylus

O desenho usa Pointer Events. Caneta e mouse desenham; toque permanece voltado a rolagem. Isso prioriza o fluxo esperado em tablet: stylus escreve e dedo navega.

## Offline E Autosave

Dexie gerencia o IndexedDB `ProvaLabOffline`. O app armazena localmente:

- provas;
- arquivos PDF;
- tentativas;
- respostas;
- anotações;
- gabaritos;
- resultados;
- fila de sincronização.

Respostas são salvas imediatamente. Anotações são persistidas com debounce por página para evitar uma gravação por ponto. O progresso da tentativa também é salvo em intervalos, ao pausar, ao finalizar e quando a página perde foco.

## Supabase

Supabase cobre:

- Auth: email/senha e magic link.
- PostgreSQL: dados estruturados.
- Storage: PDFs e arquivos gerados em buckets privados.
- RLS: cada usuário acessa apenas seus próprios dados.

A migration inicial cria os buckets privados e policies por pasta do usuário. O path permanente fica no banco; URLs temporárias são geradas pela rota `POST /api/storage/signed-url`.

Quando uma prova é importada antes do login, a fila local guarda prova, arquivos, versão, gabarito, tentativa, respostas, anotações e resultado. Ao reconectar com sessão ativa, os itens são enviados em ordem de dependência.

## Correção

A correção fica isolada em `src/features/scoring/scoring.ts`. Ela compara `user_answers` com `answer_key_items` e gera:

- `correct`;
- `incorrect`;
- `blank`;
- `cancelled`.

IA não decide nota. IA pode auxiliar extração, classificação e explicações futuras, mas o scoring é determinístico.

## Processamento

O pipeline atual define as etapas formais de importação e cria metadados iniciais a partir do nome dos arquivos. A arquitetura prevê extração textual, detecção de questões, versões e gabarito, além de classificação por IA, sem acoplar componentes React a provedores específicos.

## Segurança

- Buckets não são públicos.
- Paths de Storage começam com `user_id`.
- `service_role` não é usado no browser.
- Tabelas pessoais têm RLS.
- Policies de update usam `USING` e `WITH CHECK`.
- Não há views com bypass de RLS.

## Deploy

O projeto está preparado para Vercel com Next.js serverless. Variáveis públicas usam `NEXT_PUBLIC_`; secrets ficam restritos a rotas server-side.
