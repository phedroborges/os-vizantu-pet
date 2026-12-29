# O que vai em cada campo do conteúdo

Vale para todos os clientes, na tela e no MCP. O código das regras fica em `src/lib/content-fields.ts`, e a IA recebe este mesmo texto nas instruções do MCP e no `preparar_conteudo`.

| Campo | O que entra |
|---|---|
| Direcionamento | Tudo o que não é falado: objetivo, contexto, quem grava, cenário, imagens, texto na tela, edição e a explicação das fontes |
| Roteiro | Em vídeo, só as falas, prontas para o teleprompter. Em carrossel, estático e stories, só o texto que aparece na arte |
| Legenda | Só o texto da publicação, pronto para copiar |
| Referência | Só links, um por linha |

Texto simples em todos os campos: sem negrito, títulos, tabelas ou qualquer marcação de Markdown.

## Linguagem fácil

Vale para roteiro, legenda e texto de arte, porque é o que o público lê ou ouve.

- Do jeito que a pessoa fala: frase curta e palavra do dia a dia. Termo técnico só quando precisa, explicado na mesma frase.
- Pontuação só com ponto, vírgula, interrogação e exclamação. Nunca travessão, dois-pontos nem ponto e vírgula.
- Marca interna não conta: "Título:", "Slide 2:" e "Cliente:" (quem fala na cena) continuam, porque o público não vê.
- O MCP recusa roteiro ou legenda com essa pontuação e mostra a linha. Palavra difícil não dá para o sistema medir: é regra de quem escreve.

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

## Padrão dos pacotes do mês

- "Pacote de Reels": todos os vídeos do mês, em um pacote só. Cliente com captação usa o tipo captação, porque os vídeos são gravados no mesmo dia. Cliente sem captação usa o tipo criação.
- "Pacote de Imagens": carrosséis e estáticos. Stories, capas e impressos ficam fora.
- O tipo do pacote decide o próximo passo do texto aprovado: captação vai para "Aguardando captação"; criação vai direto para "Pronto para criação".
- Vídeo de pacote de captação que fica pronto para criação vai para quem edita o pacote. O resto segue para o design.

## Demanda com problema

Problema é o mesmo que descartada. Continua na lista para consulta, mas não entra em total, progresso, formatos, atraso nem pendência. A regra é `isDiscarded`, em `src/lib/types.ts`.

## Organizar um trabalho que acabou

- Mês encerrado não recebe demanda, na tela e no banco. Para separar por mês um trabalho que acabou, use um plano de campanha por mês e feche no fim.
- Plano arquivado e sem demanda sai das listas, sem ser apagado.
