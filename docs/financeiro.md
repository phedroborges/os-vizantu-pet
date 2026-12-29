# Financeiro da Vizantu

O módulo `/financeiro` é exclusivo do cargo `dono`. Menu, guarda da página e API verificam a permissão. As tabelas não concedem acesso direto a `anon` ou `authenticated`: o servidor usa `service_role` depois de autenticar o dono. RPCs usam SECURITY INVOKER e EXECUTE exclusivo do servidor.

## Colocar em operação

1. As migrations `20260913132158_finance_dashboard.sql` e `20260913160000_finance_notifications.sql` **já foram aplicadas** no banco de produção. A ordem importa em qualquer nova instalação: banco primeiro, código depois. O controle de acesso ao portal consulta `finance_project_blocks`, e subir o código sem a tabela derruba o acesso de todo cliente ao plano.
2. Confirmar as variáveis de servidor já usadas pelo app: `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`, além da configuração de autenticação existente. Nunca publicar a chave de serviço em variável NEXT_PUBLIC.
3. Em Financeiro → Configurações, informar a margem-alvo. A alíquota já nasce em **6% sobre o faturamento**, informada pela Vizantu; é alíquota efetiva declarada, sem apuração de Simples nem emissão fiscal. Deixar em branco volta a exibir imposto e margem como indisponíveis.
4. Confirmar a regra de desconto e se os prazos são corridos ou úteis. Padrão inicial: atraso **e** problema confirmado; 1 dia para avulsa, 3 dias para pacote, dias corridos. Dias úteis significam segunda a sexta, sem cadastro de feriados.
5. Conferir contratos importados e cadastrar despesas, recebimentos anteriores e custos de ferramentas/operacionais. Dados não cadastrados não são inferidos.

O schema foi exercitado primeiro em Postgres embarcado (PGlite) e depois no banco real, em transação com rollback: baixa parcial, idempotência por chave de requisição, recusa de baixa acima do saldo, recusa de data futura, recusa de cancelamento sobre baixa ativa, estorno, cancelamento e auditoria. Conferido também que as seis tabelas têm RLS ligada, nenhum privilégio para `anon`/`authenticated`, e que a chave pública recebe *permission denied*.

## O que este painel não faz

Não há fluxo de caixa, baixa, vencimento, atraso, inadimplência nem régua de cobrança. Cobrança e recebimento acontecem no **Asaas**, que é onde o dinheiro circula de verdade; duplicar isso aqui criaria uma segunda versão da verdade, sempre desatualizada.

A pergunta deste painel é outra: **quanto os contratos valem, até quando valem, e o que sobra depois dos custos.**

## Contratos

A tela principal. Cada série recorrente é um contrato: a competência mais antiga é o começo, a mais recente é o fim, e o que falta entrar é a soma das competências daqui para a frente.

Mostra, por contrato: quanto vale por mês, quando começou, quando acaba, meses restantes e quanto ainda falta entrar. E, abaixo, o contratado mês a mês nos próximos doze meses, separando recorrente de avulso. Nada presume renovação — contrato que termina some do mês seguinte, e a queda na tabela é informação, não erro.

Só aparece quem tem contrato recorrente. Projeto sem receita recorrente cadastrada não é carteira, é projeto; listar todos transformava a tela num diretório de clientes com zeros.

## Lançamentos e contratos

Valores monetários usam centavos inteiros. Lançamentos vivem por **competência**; a data de vencimento não é pedida nem exibida.

Receitas e despesas avulsas ou mensais podem ter de 1 a 120 parcelas. O valor informado é o de **cada parcela**. A marcação de receita recorrente determina a entrada no MRR e a presença na aba Contratos; uma campanha parcelada não é recorrente, e fica na aba Avulsos. Cancelar não apaga o histórico.

Na aba **Avulsos**, **Editar** permite ajustar a competência de cada receita. Ao salvar, o lançamento passa a compor o mês escolhido e sai do mês anterior. A edição afeta apenas o lançamento selecionado e fica no histórico.

Novos contratos assinados só entram após escolher **Adicionar ao financeiro** na lista de contratos assinados disponíveis. **Novo contrato** cadastra uma receita recorrente manual com cliente, valor mensal, competência inicial e prazo. Contratos já importados continuam na carteira. Abrir/atualizar gera apenas parcelas faltantes dos contratos incluídos; contratos excluídos não são recriados. A chave contrato + índice da parcela impede duplicação. São usados projeto, início, valor, meses/parcelas e escalonamento. O total do projeto segue o mesmo cálculo do documento; eventuais centavos indivisíveis são distribuídos entre parcelas.

**Editar parcela** altera um lançamento; **Excluir do financeiro** cancela as parcelas da série sem apagar o documento ou o histórico. Parcelas com baixas ativas antigas mantêm a proteção existente contra cancelamento. Contratos assinados excluídos podem ser reativados explicitamente, preservando seus valores anteriores. Contratos incompletos aparecem na lista com a pendência que impede sua inclusão. Alterações posteriores não reescrevem lançamentos ou histórico: divergências aparecem para conferência. Contratos encerrados ou removidos com lançamentos existentes também geram aviso; cabe ao dono cancelar o que deixar de ser devido. Alterar um lançamento não altera o contrato nem as outras parcelas.

## Indicadores

- Receita/DRE: lançamentos não cancelados por competência; o resultado inclui valores ainda não recebidos.
- Retiradas de lucro não entram como despesa operacional: distribuir lucro não é custo de operar.
- Impostos: 6% sobre o faturamento por padrão. A soma dos gastos explicitamente lançados no mês substitui a estimativa; nunca somam. Em Custos, cada categoria oferece **Adicionar gasto**. Exemplo: imposto de R$ 900 e multa de R$ 150 resultam em R$ 1.050. **Editar** altera o valor existente e **Cancelar** o retira dos totais, mantendo o histórico. Sem lançamento e sem alíquota, imposto/resultado/margem ficam sem estimativa.
- Equipe: despesas de produção registradas mais demandas e salários ainda a lançar, sem contar duas vezes. Uma despesa automática cancelada não volta como estimativa. A visão geral distingue lançado e pendente; ambos entram no custo e no resultado.
- Lucro bruto: receita menos imposto e produção. Resultado gerencial: lucro bruto menos operação, ferramentas, aquisição, pró-labore e outros custos.
- MRR: receita recorrente da competência, independentemente da baixa. ARR = MRR × 12, ritmo anual, sem presumir vigência ou renovação por 12 meses.
- Ticket: receita vinculada a clientes ÷ clientes faturados no mês. ARPA: MRR ÷ clientes recorrentes.
- Churn: clientes recorrentes do mês anterior ausentes no atual ÷ clientes recorrentes anteriores. Expiração de contrato sem renovação também conta como saída.
- LTV estimado: ARPA × margem bruta ÷ churn. Sem churn positivo/margem válida, mostra indisponível, não infinito. Uma janela mensal curta pode variar muito.
- CAC: despesas de aquisição/marketing ÷ novos clientes recorrentes identificados no mês. Depende de histórico e classificação dos gastos.
- Ponto de equilíbrio: custo operacional ÷ margem de contribuição.
- Saúde: sem registros → sem dados; imposto ausente → configuração incompleta; resultado negativo → crítica; margem abaixo do alvo → atenção; demais casos → saudável. É uma regra gerencial visível, não uma avaliação externa de crédito.
- Histórico: três meses anteriores. Meses sem registros são lacunas, não zeros. O simulador aplica crescimento e churn compostos sobre o MRR, com custo mensal fixo editável.

DRE gerencial simplificada: não inclui escrituração fiscal, balanço patrimonial, depreciação, estoque ou conciliação bancária automática.

## Satisfação e preço

A pesquisa existente coleta nota de satisfação, não uma pergunta formal de recomendação. O painel chama o índice de aproximação no modelo NPS: percentual de notas 9–10 menos percentual de notas 0–6, usando a última nota de cada cliente. Não apresenta a aproximação como NPS formal.

O preço-base = custo com rateio ÷ (1 − imposto − margem-alvo). Uma nota 9–10 pode aplicar um adicional **simulado e configurável**, inicialmente 5%. Notas baixas indicam correção da experiência; não reduzem o preço abaixo do custo/margem. Não altera preço contratado ou cobranças automaticamente. Sem custo ou imposto válidos, não gera sugestão.

## Margem por cliente

Calculada, não digitada. Receita do cliente na competência menos três custos: imposto sobre o que ele fatura, produção lançada ou pendente na conta dele, salários fixos e a fatia das ferramentas do mês. Salários e despesas de equipe sem cliente são rateados pela participação de cada cliente na receita vinculada do mês. Ferramenta é assinatura da empresa e não vem carimbada por cliente, então é rateada pela participação dele na receita do mês — quem fatura mais puxa mais. Sem receita no mês, não há rateio.

Operacional, marketing e pró-labore ficam de fora: são custo de existir a empresa, não custo de atender aquele cliente. Somá-los faria todo cliente parecer deficitário nos meses fracos. O campo de custo do simulador de preço continua editável, mas nasce preenchido com produção mais ferramentas rateadas.

## Contratos que terminam e reajuste

Contrato assinado que chega ao fim da vigência dentro de 30 dias vira aviso interno para o dono. Contrato que vence sem renovar tira o cliente do MRR em silêncio, e o churn só conta depois de consumado.

O reajuste anual é um percentual fixo configurado, aplicado a cada 12 parcelas de contrato recorrente de valor fixo. Não é índice: ninguém aqui consulta IPCA. Escalonado e parcelamento de projeto não são reajustados — os valores já estão escritos no contrato assinado.

## Produção da equipe

Tabela inicial: Reels 70/280; estáticos 50/200; carrosséis até 8 cards 100/400 (unidade/pacote de cinco); manual de marca 350; apresentação Canva animada até 15 slides 300. Card adicional custa 20.

Diretores criativos e social media aparecem em **Remuneração da equipe**, na aba Produção da equipe. Cada pessoa pode receber **Por demanda**, **Salário fixo mensal** ou **Não contabilizar**, com mês inicial de vigência e histórico das regras. O padrão mantém diretores por demanda e social media sem remuneração automática até a configuração. Para interromper um salário, salve Não contabilizar a partir do mês de encerramento.

Por demanda, só entram tarefas cujo status atual é Aprovado ou Finalizado, atribuídas ao responsável atual. A competência usa o início da sequência final de aprovação/finalização; sair dessa sequência e voltar cria uma nova data. Sem evidência de data, a tarefa fica pendente. Para aprovação e Problema não geram pagamento. O valor vem do tipo de peça e do título; `tasks.paid_as` guarda o valor combinado das peças entregues antes da lista atual de tipos ([tipo-de-peca.md](tipo-de-peca.md)). Grupos de cinco no mesmo projeto, pacote, formato e pessoa recebem preço de pacote; sobras são unitárias. O prazo parte do cadastro em horário de São Paulo. Atraso ativo só aparece em Em criação. Os preços e descontos continuam usando as regras configuradas.

Salário fixo entra no custo mensal mesmo sem tarefas entregues. As tarefas ficam no extrato como **Incluído no salário**, sem adicionar valor por peça. **Lançar salário do mês** registra uma despesa de produção com chave única por pessoa/competência, calculada no servidor. Despesas de equipe já registradas para essa pessoa no mês abatem o valor pendente. Alterar a regra não reescreve despesas anteriores.

## Fechamento por pessoa

O PDF usa a identidade visual do design system: logo oficial, cores do tema claro e Mona Sans incorporada (instâncias estáticas para PDF). O resumo destaca total, lançado, estimativa e quantidade; os trabalhos são separados em blocos com links ativos. Cabeçalho e paginação acompanham todas as páginas. Os arquivos de marca são carregados apenas na exportação e ficam em `public/brand` e `public/fonts`.

Na aba **Produção da equipe**, o botão **Exportar extrato PDF** no bloco de cada pessoa baixa todas as demandas computadas dessa pessoa na competência selecionada. O documento inclui resumo dos valores, cliente, formato, status, cadastro, prazo, data computada de entrega, valor registrado ou estimado, regra de preço e links clicáveis para a tarefa e o material no Drive. Valores registrados preservam as notas do lançamento; estimativas mostram a regra atual. O tempo em criação soma os intervalos encerrados do status `em_criacao`, incluindo esperas, e não representa um cronômetro de horas trabalhadas. Histórico ausente aparece como não registrado. A exportação busca os detalhes completos e informa erros sem baixar um documento parcial.

Na modalidade por demanda, a conferência mostra cada peça e sua regra de preço. O fechamento agrupa as pendências da pessoa no mês; salário fixo usa um único lançamento mensal.

Cada pessoa remunerada tem o seu próprio bloco, separado dos demais, com:

- os números do mês: total, peças entregues, já lançado, falta lançar e quantas levaram desconto;
- um gráfico por tipo de peça, e outro comparando o fechado entre as pessoas;
- o **extrato item a item** de tudo que ele entregou.

O extrato mostra, em cada linha, de onde o valor saiu: prazo e data de entrega, a regra de preço aplicada (pacote de cinco ou unitário, com a conta à vista), os cards acima de oito e quanto custaram, e a condição de prazo — integral, ou 50% com o motivo. Conferência que não dá para refazer na mão não é conferência, é confiança; por isso a regra aplicada é gravada na linha, não escrita na tela.

Um botão lança todas as pendentes da pessoa de uma vez.

O que já foi lançado aparece pelo **valor gravado no lançamento**, não pela tabela de preços atual — mudar preço depois não reescreve o que já foi combinado. O que falta lançar usa a estimativa de hoje, que ainda é negociável.

O fechamento em lote é recalculado no servidor a partir da pessoa e da competência; a lista de tarefas não vem do navegador. Cada peça vira uma despesa com chave própria, então reenviar o fechamento nunca paga a mesma peça duas vezes.

A produção é estimativa até o dono lançar a despesa. Sem tipo de peça, responsável ou evidência de entrega, não há despesa automática. O lançamento guarda valor e regra aplicada; mudar a tabela depois não muda valores já lançados. A mesma tarefa não pode gerar duas despesas automáticas. Escopos além da tabela devem ser negociados e cadastrados como despesa manual.

## Inadimplência e portal

Não há régua de cobrança: quem cobra é o Asaas. O bloqueio é uma decisão sua, e o botão exige um motivo escrito. O bloqueio é manual e reversível; pagar não desbloqueia automaticamente, porque quem decide que a conversa terminou é uma pessoa. O link de entrada, a página e as APIs de itens, aprovação, alteração de data e satisfação consultam o bloqueio. Nenhum número financeiro chega ao portal: ele abre por link, sem login, e um saldo ali publicaria a situação do cliente para quem receber o endereço. Uma sessão já aberta perde o acesso; o polling limpa os itens e redireciona na próxima atualização. Não há comunicação com bureaus de crédito. Formulários de pesquisa `/p` são independentes e continuam públicos.

## Verificação

`pnpm exec vitest run tests/finance-*.test.ts tests/finance-ui.test.tsx --maxWorkers=1 --pool=threads`

Também foram exercitados os testes de aprovação do cliente e de permissões. A interface foi conferida em navegador com dados de exemplo, em desktop e celular. Dados de demonstração ficam exclusivamente em `tests/fixtures`.

## Referências de conceitos

- [Stripe — receita mensal recorrente](https://stripe.com/resources/more/what-is-monthly-recurring-revenue).
- [Stripe — métricas de assinaturas e LTV](https://docs.stripe.com/billing/subscriptions/analytics).
- [Sebrae — implantação de fluxo de caixa](https://sebrae.com.br/sites/PortalSebrae/bis/implantando-a-planilha-de-fluxo-de-caixa-no-seu-dia-a-dia%2C9b183adc5f62d410VgnVCM2000003c74010aRCRD).

As regras comerciais de produção, desconto, prazo e bloqueio vêm do pedido do dono, com configurações explícitas no módulo.
