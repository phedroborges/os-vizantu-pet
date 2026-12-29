# O que vai em cada campo do conteúdo

Vale para todos os clientes, na tela e no MCP. O código das regras fica em `src/lib/content-fields.ts`, e a IA recebe este mesmo texto nas instruções do MCP e no `preparar_conteudo`.

| Campo | O que entra |
|---|---|
| Direcionamento | Tudo o que não é falado: objetivo, contexto, quem grava, cenário, imagens, texto na tela, edição e a explicação das fontes |
| Roteiro | Em vídeo, só as falas, prontas para o teleprompter. Em carrossel, estático e stories, só o texto que aparece na arte |
| Legenda | Só o texto da publicação, pronto para copiar |
| Referência | Só links, um por linha |

Texto simples em todos os campos: sem negrito, títulos, tabelas ou qualquer marcação de Markdown.

## Referência

- A tela aceita só endereço (`https://…`). Cada link vira um cartão que abre a página.
- Fonte sem link, data, página do manual e explicação vão para o Direcionamento.
- Texto antigo que ficou no campo não some: a equipe vê abaixo dos links e leva para o Direcionamento com um clique. Cliente, WhatsApp e leitura do pacote recebem só os links.

## O que o MCP faz ao gravar

- Recebe os campos separados: `direcionamento`, `roteiro`, `legenda` e `referencias` (lista de links). Mudar um não mexe nos outros.
- Tira sozinho a marcação de Markdown e o rótulo "Fala:". Imagem colada continua no texto.
- Recusa, sem gravar nada, referência que não é link e roteiro com linha de cena, visual, imagem, lettering, "na tela", tempo ou observação. A resposta diz qual linha e para onde levar.
- O campo antigo `texto` ainda funciona e passa pelas mesmas regras.

## Pacotes pelo MCP

- `criar_pacote`, `editar_pacote` e `apagar_pacote`, para quem planeja (dono, gestor e social media). Plano encerrado não muda.
- Os conteúdos entram pelo ID ou pelo código (V17, C4) e precisam ser do mesmo plano. Cada um fica em um pacote só.
- Apagar o pacote não apaga os conteúdos.
- `criar_tarefa` e `atualizar_tarefa` aceitam `pacote`. `listar_planos` mostra o ID, o tipo e os códigos de cada pacote.

## Pacotes na tela

"Novo pacote" junta demandas que já existem no plano e não cria nenhuma. Gerar conteúdos em branco por quantidade é outra opção, em "Criar conteúdos novos".

## Demanda com problema

Problema é o mesmo que descartada. Continua na lista para consulta, mas não entra em total, progresso, formatos, atraso nem pendência. A regra é `isDiscarded`, em `src/lib/types.ts`.

## Organizar um trabalho que acabou

- Demanda finalizada ou com problema pode ir para o plano do mês dela, mesmo com o mês encerrado. Demanda aberta continua só em mês atual, mês futuro ou campanha em andamento.
- Plano arquivado e sem demanda sai das listas, sem ser apagado.
