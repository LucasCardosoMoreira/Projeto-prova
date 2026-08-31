# Auditoria Do Stitch

Os arquivos extraídos de `stitch_provalab_tablet_suite (1).zip` foram mantidos como referência visual. Eles não foram usados como arquitetura de componentes nem como fonte de regras de negócio.

## O Que Foi Encontrado

- `tablet_first_educational_workspace/DESIGN.md`: tokens visuais, paleta indigo, neutros, semânticas de sucesso/erro/alerta, Inter e layout tablet-first.
- `logo_provalab/screen.png`: direção de marca com ícone de checklist/caneta e nome ProvaLab.
- `in_cio_dashboard_refinado/screen.png`: dashboard inicial com rail lateral, cartão de retomada, métricas e pontos de atenção.
- `nova_prova_upload_de_arquivos/screen.png`: fluxo de importação em quatro etapas e dois dropzones para PDFs.
- `nova_prova_identifica_o_autom_tica/screen.png`: revisão de metadados e status de processamento.
- `confirma_o_da_vers_o_do_gabarito/screen.png`: confirmação de versão/tipo da prova com confiança.
- `workspace_de_prova/screen.png`: workspace com topbar compacta, PDF central, toolbar inferior e navegação lateral.
- `workspace_cart_o_resposta_drawer/screen.png`: cartão-resposta lateral com alternativas A-E, progresso e ação de finalizar.
- `resultado_da_prova/screen.png`: resultado com porcentagem, contagem de acertos/erros/brancos/anuladas e desempenho por disciplina.
- `minhas_provas_biblioteca/screen.png`: biblioteca com busca, filtros, status e continuação de provas.
- `meu_desempenho_dashboard_completo/screen.png`: painel de desempenho com métricas e evolução.
- `detalhe_de_disciplina_linux/screen.png`: detalhe de disciplina com prioridades de estudo.

## Decisões Aplicadas

- O nome final é ProvaLab, não ProvasPlus.
- O workspace remove a navegação principal e preserva apenas topbar, PDF, toolbar e cartão-resposta.
- O PDF é renderizado com PDF.js; não há reconstrução de questão em HTML para substituir o documento.
- Anotações são vetoriais, por página, com pontos relativos para sobreviver a zoom e rotação.
- O visual usa superfícies claras, bordas sutis, indigo como cor principal e cores semânticas para feedback.
