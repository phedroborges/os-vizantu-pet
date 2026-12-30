# Vizantu OS

O Vizantu OS é um sistema novo, separado do Vizantu Tarefas. Ele mora em `vizantu-pet/sistemas/vizantu-os` e nasceu de uma cópia do commit `a8092fd` do antigo. Ele vai para o ar em `os.vizantu.pet`, pelo Easypanel, com o mesmo banco do Vizantu Tarefas e aberto só para quem está em `VIZANTU_ACESSO`. O que preencher no Easypanel está em `.env.example`. A landing page e o projeto de origem continuam independentes.

## Como abrir

No Mac, clique duas vezes em **Abrir Vizantu OS.command**, na pasta `sistemas`. O atalho abre o Chrome e inicia o servidor se necessário. Se uma janela do Terminal iniciar o servidor, deixe-a aberta durante o uso. Para encerrar, pressione Control + C nela.

Também é possível rodar `npm run preview:os` nesta pasta e abrir [o dashboard](http://127.0.0.1:31112/design-system/os). A prévia usa o Next.js em desenvolvimento e escuta apenas no computador local. Se precisar reinstalar as dependências, use Node 22.13 ou superior e `pnpm install --frozen-lockfile`.

## Entrar

A [tela de entrar](http://127.0.0.1:31112/design-system/os/entrar) aceita qualquer e-mail com a senha `vizantu-demo`. Não use uma senha sua. Veja também [esqueci a senha](http://127.0.0.1:31112/design-system/os/entrar?tela=esqueci), [senha nova](http://127.0.0.1:31112/design-system/os/entrar?tela=nova), [link vencido](http://127.0.0.1:31112/design-system/os/entrar?tela=vencido) e [o aviso que o cliente vê](http://127.0.0.1:31112/design-system/os/entrar?tela=cliente). O botão de sair, ao lado do seu nome, leva para lá.

## O que experimentar

1. Em **Visão geral**, clique no nome de um cliente para ver os conteúdos que aguardam resposta. A duração ao lado do cliente representa o item que espera há mais tempo.
2. Clique em **Em atraso** e pesquise pelo nome de uma pessoa. A lista mostra a etapa e os dias de atraso de cada tarefa.
3. Clique em **Em aprovação** e depois em **Bloqueadas**. Uma mesma peça pode aguardar aprovação e estar sem o link do material. Por isso as filas podem ter itens em comum.
4. Mude o projeto e o período. Os totais de entregas refletem o intervalo selecionado. As pendências representam o fim do período. A comparação usa o intervalo anterior de igual duração.
5. Em **Ritmo de produção**, alterne entre linhas e barras. Clique na legenda para ocultar uma série. No histórico completo, o gráfico mostra as últimas oito semanas.
6. Confira em **Equipe** as métricas individuais, o ranking e os gargalos. Em **Clientes**, compare a espera por textos e por peças e veja as respostas pelo link.

## IA

A [IA](http://127.0.0.1:31112/design-system/os/ia) é um chat só por pessoa. Não se escolhe cliente nem se abre conversa: a pessoa pede, e o sistema descobre o cliente e o assunto. Começa no Sonnet 5.6 Médio; modelo e esforço trocam no próprio campo. Para ver o chat de outra pessoa: [IA da Cynthia](http://127.0.0.1:31112/design-system/os/ia?como=equipe).

Como funciona, em `src/lib/ai`:

- `skill.ts`: o que a IA sempre sabe (a Vizantu, como o sistema funciona, onde fica cada coisa, como responder). Vai em toda pergunta, então deve ficar curto.
- `office.ts`: o sistema lê a pergunta, sem gastar token, e abre só o necessário: guia do cliente, tarefas, processo ou equipe. Também escolhe o que da conversa volta: as últimas mensagens do mesmo cliente e, se a pessoa citar algo antigo, o trecho que combina.
- `turn.ts`: faz a pergunta. Se faltar algo, a IA pede com `ABRIR: ...`, o sistema abre e pergunta de novo, no máximo duas vezes.
- `chat.ts`: modelos e formato do pedido. Quem responde fica atrás da função `send` da tela.

Cada pessoa só alcança os clientes que atende. Senhas, contratos, financeiro e documentos "só você" não vão para a IA. Ela lê o sistema e não altera nada.

Na prévia, os dados são de exemplo e as conversas ficam neste navegador (as últimas 1.000 mensagens). Quem responde é o Claude Code deste computador, com o login do dono; se vencer, a tela mostra `claude auth login`. A rota só atende a prévia em `127.0.0.1`, e a visão da equipe mostra só a tela.

## Limites da prévia

Os dados são simulados e não permitem avaliar o desempenho real de ninguém. A rota de desenvolvimento monta o mesmo componente e relatório da página autenticada. A prévia não confere senha de verdade, guarda alterações de demonstração apenas na sessão da aba e bloqueia a API local e os agendadores quando iniciada pelo atalho. Dashboard, Tarefas, Projetos, Planos, Notificações, Comunicação, Pesquisas, Contratos, Financeiro e Configurações já estão no visual novo. A prévia antiga (`/design-system/previa`) e os endereços do sistema real, como `/configuracoes`, abrem a tela nova equivalente. A seção Marcas saiu do sistema: os planos de marca antigos continuam no banco e as etapas deles aparecem em Tarefas.

A revisão visual abrange o dashboard, Tarefas, Projetos, Planos, a aprovação do cliente, Notificações, Comunicação, Pesquisas, a navegação e o título do aplicativo. A versão autenticada mantém o controle de acesso existente. Ainda é preciso validar a integração com uma base de homologação antes de publicar. Nenhuma alteração em DNS, produção, credenciais ou automações externas faz parte desta etapa.

## Segunda rodada do dashboard

O filtro de projetos permite pesquisar por nome e exibe o avatar cadastrado. A demonstração usa a marca Casa Caramelo da landing page e símbolos ilustrativos para os demais projetos. O filtro de período aceita dois cliques para marcar início e fim, inclusive em meses diferentes. Confirme em **Aplicar**. Os períodos predefinidos entram em vigor com um clique.

A lateral segue o tema. Em **Equipe**, selecione um nome no ranking para consultar a composição da pontuação. Em **Clientes**, abra uma linha para ver envios, pendências e tempo de espera. Em **Produção**, alterne a área da equipe. Em **Qualidade**, separe bloqueios dos demais avisos e confira o efeito das mudanças de prazo. Em **Fluxo e prazos**, o filtro **Fila e produção** destaca o volume que ainda está em trabalho.

## Tarefas

Em [Tarefas](http://127.0.0.1:31112/design-system/os/tarefas), os números filtram Lista, Calendário e Quadro. Os totais acompanham a busca e os filtros. Uma aprovação de texto com prazo vencido pode estar tanto em aprovação quanto em atraso. As tarefas em aprovação da peça já saíram do prazo operacional.

A janela que pergunta das tarefas paradas em "Pronto para criação" abre [por este endereço](http://127.0.0.1:31112/design-system/os/tarefas?aviso=paradas). Na prévia, nada é gravado nem adiado.

Use **Minhas tarefas** para selecionar seu nome como responsável. Clique no título para abrir a tarefa, ou ajuste a etapa e o responsável na própria linha. No calendário, use **+** no dia para iniciar uma tarefa com o prazo preenchido. Um único projeto filtrado vem pré-selecionado. Nos demais casos, escolha o cliente antes de criar.

Na demonstração, edições e novas tarefas duram só durante a sessão da aba e aparecem também dentro do projeto. Comentários, anexos, histórico remoto, exclusão, duplicação e alterações no catálogo ficam fora da simulação.

### Quadro e calendário

No **Quadro**, arraste um cartão para mudar de status ou use o botão de setas no cartão. Ative **Mostrar etapas vazias** para soltar cartões em colunas ainda sem tarefas. No **Calendário**, o atalho **Sem data** mostra as tarefas sem prazo acima da grade, mantendo as entregas já agendadas como referência. As células mostram até dois cartões. Clique em **+ tarefas** para consultar a lista completa do dia.

O painel **Atividade** abre sob demanda. O campo **Data fixa** saiu do editor. As marcações antigas continuam preservadas. A rolagem segue disponível, com barras ocultas.

## Projetos

Em [Projetos](http://127.0.0.1:31112/design-system/os/projetos), alterne entre galeria e lista e abra a [Casa Caramelo](http://127.0.0.1:31112/design-system/os/projetos/pet-0). A Visão geral resume o cliente, a meta vigente, as entregas e os contatos. Na linha do tempo, clique no título, no detalhe ou na origem para editar no lugar. As datas e o tipo também podem ser alterados no registro. Use **Novo registro** para incluir uma entrada e **Mudou** para manter a ligação com a decisão anterior. Em [Gestão](http://127.0.0.1:31112/design-system/os/projetos/pet-0?aba=gestao), clique em qualquer palavra de uma resposta para editar o guia. **Ver todas as perguntas** mostra também as que faltam. Em **Dados cadastrais**, abra **Perfil do projeto** para alterar o nome, a logo e o status.

Gestão também reúne contratos, acessos, equipe, comunicação e pesquisas conforme o cargo. A Casa Caramelo usa exemplos fictícios. Em **Comunicação**, altere o grupo e o prazo para conferir a prévia da mensagem.

Em **Acessos**, selecione **Adicionar acesso** e use somente dados fictícios. Clique no olho e informe `vizantu-demo`. As contas de teste ficam na memória da página até recarregar. Na versão autenticada, cada consulta exige a senha do próprio usuário. Em **Comunicação**, experimente os modelos individuais e em grupo. A prévia usa os modelos padrão do sistema e exemplos fictícios.

O onboarding é um checklist independente. As etapas Site, CRM e ERP incluem as respectivas perguntas. A resposta conta no progresso e define os próximos itens. As observações são editadas diretamente no texto. **Tarefas** reaproveita a lista, o quadro e o calendário gerais com o projeto fixado. Alterações na demonstração acompanham a navegação pela mesma aba. **Planos** calcula o progresso pelos itens finalizados entre os que a pessoa pode ver. Na prévia, o cartão expande os itens simulados. Na versão autenticada, ele abre o plano existente.

Em [Resultados](http://127.0.0.1:31112/design-system/os/projetos/pet-0?aba=resultados), teste **Copiar link** e **Baixar PDF**. Ao copiar, o botão mostra **Copiado** por alguns segundos. Os exemplos de outubro e novembro incluem o desempenho por canal, os conteúdos, as conversas de atendimento e o plano de ação. O PDF inclui a comparação com o período anterior quando houver dados. O link da demonstração funciona só neste computador. O cofre, os envios por WhatsApp e a geração por IA ficam desligados na prévia.

A versão autenticada usa um endereço de leitura por relatório. O endereço depende do vínculo ativo do cliente e respeita bloqueio e revogação. Para comparar valores, o relatório aceita `previousPeriod` no período e `previous` em cada indicador, com a mesma unidade de `value`. Sem esses dados, mantém a variação publicada. Antes de publicar, validar permissões, revogação e tempo de abertura com uma base de homologação.

## Planos

Em [Planos](http://127.0.0.1:31112/design-system/os/planos), abra um plano para ver os pacotes e o calendário, que é o mesmo de Tarefas. Em **Aprovações**, cada conteúdo mostra em que etapa está, primeiro o texto e depois o material. As respostas dadas na página do cliente aparecem ali.

Na aba **Pacotes**, cada linha diz o que falta. Abra o [pacote de Reels](http://127.0.0.1:31112/design-system/os/planos/pet-0-now?pacote=pet-0-now-f1):

1. No quadro **Pronto para gravar?**, troque data e pessoas ali mesmo. O check muda sozinho, a partir do estado real.
2. Clique em um conteúdo para ler o roteiro e mudar a ordem de gravação.
3. Mude o status do primeiro para **Aguardando captação**, abra **Modo gravação** e marque **Gravado**. A tarefa passa para **Pronto para criação**.

## Aprovação do cliente

Abra primeiro o [plano da Casa Caramelo](http://127.0.0.1:31112/design-system/os/planos/pet-0-now) e depois a [página que o cliente recebe](http://127.0.0.1:31112/design-system/os/planos/pet-0-now/cliente).

1. Filtre por **Esperando você** e abra um conteúdo.
2. Aprove, peça ajuste ou reprove. Também dá para comentar e pedir outra data.
3. Alterne para o calendário e abra um conteúdo pelo dia.
4. Volte ao plano e confira a resposta em **Aprovações**.

Um conteúdo reprovado sai da lista do cliente quando a página é recarregada.

## Notificações

Em [Notificações](http://127.0.0.1:31112/design-system/os/notificacoes), cada tarefa atrasada aparece uma vez, mesmo que tenha gerado vários avisos. O sino mostra o mesmo total de não lidas. A página funciona como histórico.

## CRM

Fica em Relacionamento, só para o dono. Tem cinco abas:

- **Funil**: quadro por etapa, com valor e próximo passo em cada cartão. Arraste para mudar de etapa, para "Vendeu" ou para "Não fechou". Também tem lista, busca, filtros por origem e etiqueta e exportação para planilha. O botão de ajuste muda etapas, chance, dias parado, meta e motivos de perda.
- **Conversas**: o WhatsApp da Vizantu. Quem ainda não é lead tem o botão "Cadastrar lead".
- **Agenda**: ligações, reuniões e tarefas, com o que está atrasado em cima.
- **Resultados**: vendas, meta, até onde os leads chegam, motivos de perda, origem e campanhas.
- **Links**: monta o endereço com UTM no padrão da casa. Todo link de anúncio sai daqui.

Os formulários de `lp.vizantu.pet` e `lps.vizantu.pet` mandam para `/api/leads`. Cada etapa respondida completa o mesmo lead, e a autorização de contato fica guardada numa tabela que não aceita edição (texto, hora, página, navegador e IP).

As mensagens chegam por `/api/webhooks/whatsapp`, assinadas com um segredo que o próprio sistema cria ao ligar o número. Só entram conversas de uma pessoa; grupos ficam de fora. Na prévia, todos os dados são inventados e nada é enviado.

Banco: `supabase/migrations/20261225030000_crm.sql`. Só cria tabelas `crm_*`, pode ser rodada de novo e não mexe em nada do Vizantu Tarefas.

## Comunicação

Em [Comunicação](http://127.0.0.1:31112/design-system/os/comunicacao), **Clientes** mostra quem ainda precisa ser avisado. **Comunicados** envia uma mensagem para vários grupos. **Mensagens automáticas** guarda os textos e os horários, que só mudam depois de **Salvar**. **Grupo da equipe** controla os avisos internos. Todos os envios são simulados e nenhuma mensagem sai do computador.

## Pesquisas

Em [Pesquisas](http://127.0.0.1:31112/design-system/os/pesquisas), abra a pesquisa da Casa Caramelo para ver os formatos com respostas de exemplo. A da VetVida mostra a leitura de uma pessoa só.

São 12 formatos, escolhidos no menu abaixo de cada pergunta:

- **Marcar:** escolha única, múltipla escolha e sim ou não. Uma opção chamada “Outro” abre um campo para o cliente escrever qual.
- **Comparar:** ordem de prioridade, nota por item, entre dois lados, escala de 1 a 5 e NPS.
- **Preencher:** texto curto, texto longo, número com unidade e data.

As setas trocam a pergunta de lugar com a vizinha. No fim de um bloco, ela passa para o próximo. Em **Respostas**, o resumo junta todas as pessoas, e cada nome abre a resposta individual. O [formulário do cliente](http://127.0.0.1:31112/design-system/os/pesquisas/formulario/casa-caramelo) pode ser respondido e enviado. A resposta aparece na pesquisa, só neste navegador, e a simulação recomeça a cada dia.

## Projeto novo e contratos

O [cadastro de um projeto](http://127.0.0.1:31112/design-system/os/projetos/novo) tem quatro passos: dados, serviço, contrato e projeto. Ele passa a existir no primeiro, então dá para parar e continuar depois pelo cartão em Projetos. No fim, o começo e o objetivo do cliente entram na linha do tempo, e o que o cadastro já respondeu fica marcado no Onboarding.

O contrato sai do cadastro. Enquanto é rascunho, acompanha a ficha do cliente. Enviado ou assinado, o texto trava. Marcar como assinado escreve o marco na linha do tempo, coloca o valor no Financeiro e marca os itens do Onboarding. Desfazer a assinatura desfaz isso. Ao encerrar, a tela pede o último dia, e o valor conta até ele.

Em [Contratos](http://127.0.0.1:31112/design-system/os/contratos) há onze exemplos fictícios: três rascunhos, um enviado, cinco assinados e dois encerrados. O PDF tem capa, uma página de resumo, as cláusulas e as assinaturas.

A assinatura é marcada à mão. Os modelos precisam da revisão de um advogado antes do uso real. O banco precisa da migração `20261224100000_cadastro_que_vira_contrato.sql`, já aplicada no banco real em 24/12/2026.

## Financeiro

O [Financeiro](http://127.0.0.1:31112/design-system/os/financeiro) tem duas abas. Não é fluxo de caixa: custo, imposto, margem e simulador saíram da tela, e os dados antigos continuam guardados.

- **Contratos:** quanto está contratado no mês, cliente por cliente, com quem entrou, quem saiu e o que já está assinado para a frente. O valor vem do contrato assinado, sem digitação. Contrato com prazo mínimo segue contando mês a mês até ser encerrado. Projeto fechado aparece separado. Cadastro antigo, feito à mão, conta até o cliente ter contrato.
- **Equipe criativa:** o que cada pessoa produziu e quanto recebe, peça por peça. Só entra peça aprovada ou finalizada. O mês fecha sozinho no dia 1º; dá para fechar antes, ajustar com motivo, anexar a nota e marcar como pago. A tabela de preços fica na mesma aba.

O [Meu financeiro](http://127.0.0.1:31112/design-system/os/meu-financeiro) mostra a visão da Erika, do criativo. O estratégico tem salário fechado e não tem essa página.

Pausar a página do cliente saiu do Financeiro e foi para a aba **Gestão** do projeto, só para o dono.

Na prévia, fechamentos, pagamentos, notas e preços ficam só na aba aberta do navegador. Nenhum aviso é enviado e nenhum pagamento é feito: marcar como pago é só um registro.

## Configurações

Membros e Base de conhecimento ficam em **Configurações**, na engrenagem ao lado do seu nome, no fim do menu: [abrir](http://127.0.0.1:31112/design-system/os/configuracoes). Os endereços antigos `/membros` e `/conhecimento` levam para lá.

- **Meu perfil:** foto, nome, tema e senha. Na prévia, a senha atual é `vizantu-demo`.
- **Membros** (só o dono): cargo, clientes, listas de tarefas, uso da IA e acesso de cada pessoa. O dono não consegue tirar o próprio acesso.
- **Base de conhecimento** (toda a equipe): três partes. *Vizantu* guarda como a gente escreve e trabalha, *Nicho pet* guarda o que vale para qualquer cliente, e *Clientes* vem pronto do guia, da linha do tempo e dos conteúdos aprovados. O dono escreve e aprova; a equipe lê e sugere.
- **Conexões de IA** (só o dono): liga o Claude ou o ChatGPT, mostra o que cada um leu e pausa ou desliga.

**Como a base aprende.** Nenhuma IA aprende sozinha: quem cresce é a base. O mesmo pedido de ajuste em dois conteúdos do cliente, ou uma reprovação com motivo escrito, vira sugestão. A equipe e as IAs ligadas também sugerem. Só vale depois do sim do dono.

**O que a IA recebe.** [Ver o que a IA recebe](http://127.0.0.1:31112/design-system/os/configuracoes?aba=conhecimento&cliente=pet-0&ver=ia) mostra o texto exato, com botão para copiar e colar em qualquer IA. Senhas, contratos, financeiro, verba, dados pessoais e a nossa opinião sobre o cliente ficam fora. CPF, CNPJ, telefone e e-mail escritos no meio do texto são escondidos.

Para ver como a equipe vê, abra [a visão da Erika](http://127.0.0.1:31112/design-system/os/configuracoes?como=equipe&aba=conhecimento).

Na prévia a conexão é simulada e a chave é de exemplo. Uma IA de verdade só alcança o sistema publicado, com a migração `20261224110000_base_de_conhecimento.sql`, já aplicada no banco real em 24/12/2026. Documentos que já existiam entram como "Só você" até o dono liberar. O Claude aceita a conexão em todos os planos; o ChatGPT, só nos planos de empresa, e falta confirmar se ele aceita este tipo de chave.
