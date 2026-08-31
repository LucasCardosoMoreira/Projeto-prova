# Roadmap

## MVP

- Autenticação por email/senha e magic link.
- Dashboard inicial.
- Upload do PDF da prova e do gabarito.
- Validação de PDF, tamanho e arquivo vazio.
- Validação de assinatura interna de PDF.
- Registro da prova em IndexedDB e Supabase quando configurado.
- Supabase Storage privado para arquivos.
- Workspace com PDF real via PDF.js.
- Zoom, rolagem contínua e carregamento sob demanda.
- Anotações vetoriais com Pointer Events.
- Persistência local de anotações e respostas.
- Cartão-resposta lateral.
- Marcação de questão para revisão.
- Pausar e retomar tentativa.
- Autosave de progresso ao perder foco.
- Revisão manual de gabarito.
- Correção determinística.
- Resultado persistido.
- Biblioteca de provas.
- PWA e shell offline básico.
- RLS para dados pessoais.

## V1

- Extração textual real do PDF.
- Detecção automática de banca, órgão, cargo, ano e quantidade de questões.
- Detecção de versão/tipo/cor do caderno.
- Extração estruturada do gabarito oficial.
- Revisão por abas para múltiplas versões.
- Sync completo bidirecional com resolução de conflitos.
- Exportação CSV de desempenho.
- Exportação de PDF anotado.
- Analytics por disciplina e assunto com classificação manual.
- Caderno de erros.
- Paginação/cursor para listas grandes.
- Soft delete e rotina de limpeza de Storage.

## V2

- OCR seletivo apenas quando não houver camada textual.
- Classificação automática por IA.
- Explicações de questões por IA.
- Comparação entre bancas.
- Tendência temporal por assunto.
- Pesos por questão e disciplina.
- Penalização por erro.
- Questões C/E e modelos além de A-E.
- Materialized views para analytics de alto volume.
- Realtime para jobs longos e multi-dispositivo.
