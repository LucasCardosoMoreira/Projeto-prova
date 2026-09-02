# Cadernos

O módulo de Cadernos amplia o ProvaLab sem alterar o fluxo de provas. Ele é offline-first: cada alteração é gravada primeiro no IndexedDB e depois entra na fila de sincronização do Supabase quando há conta e conexão disponíveis.

## Estrutura

```
Notebook
  ├─ Sections (opcional)
  ├─ Pages
  │   └─ Page elements
  └─ Files
```

`notebooks`, `notebook_pages`, `page_elements` e `notebook_files` ficam no Supabase com RLS por `user_id`. Arquivos ficam no bucket privado `notebook-files`, sempre no prefixo `<userId>/<notebookId>/`.

## Páginas e coordenadas

Páginas físicas usam A4, A3, A5, Letter, Legal, quadrada, 16:9, 4:3 ou medidas personalizadas. Os objetos de páginas físicas usam coordenadas normalizadas, independentes da resolução da tela.

Canvas infinito usa coordenadas de mundo (`x`, `y`) e câmera persistida (`viewportX`, `viewportY`, `viewportZoom`). Isso evita criar um elemento DOM gigantesco. O editor aceita pan com toque/dedo e zoom por gesto de pinça ou Ctrl + roda do mouse.

## Elementos

Elementos são extensíveis e gravados como uma linha por objeto: `stroke`, `highlight`, `text`, `image`, `pdf_page`, `youtube`, `shape`, `sticky_note` e `link`.

Os pontos de um rabisco ficam juntos dentro do payload de um único elemento. Não existe uma linha por ponto. Texto, imagem, vídeo e formas usam um overlay DOM; rabiscos usam canvas. Isso mantém a escrita rápida e permite selecionar e mover objetos digitais.

## PDF

Ao importar um PDF, o arquivo original é mantido sem alterações no Storage. O usuário pode criar uma página editável para cada página do documento ou inserir a primeira página como objeto. Páginas PDF usam PDF.js como camada de base e as anotações ficam em uma camada separada por cima.

## Offline e sincronização

O Dexie usa a versão 6 do banco `ProvaLabOffline`, adicionando tabelas para cadernos, seções, páginas, elementos e arquivos. A fila existente ganhou entidades próprias para esses dados, com a seguinte ordem: caderno, seção, página, arquivo, elemento. O arquivo é enviado ao Storage antes do registro correspondente no banco.

## Limites atuais do MVP

- A anotação e os objetos inseridos são não destrutivos sobre PDFs.
- O editor oferece exportação/backup como evolução seguinte; ele não afirma alterar o texto interno do PDF.
- Seções e multi-seleção já têm estrutura de dados, mas a primeira interface prioriza criação, páginas, escrita, texto, imagem, YouTube e PDF.
