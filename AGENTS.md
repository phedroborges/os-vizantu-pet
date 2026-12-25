# Regras do Vizantu OS

O Vizantu OS é um sistema novo, separado do Vizantu Tarefas (`tarefas.vizantu.com.br`, pasta `vizantu-tarefas`). Nada daqui muda o antigo.
Os dois usam o MESMO banco: tudo que é criado aqui aparece lá. Segredo vem do ambiente do Easypanel, nunca do código; em `.env.production` só entra o que é público.
Enquanto `VIZANTU_ACESSO` não for `todos` (`src/lib/launch.ts`), só quem está na lista entra e nada avisa a equipe ou o cliente.
Mudou o banco? Crie uma migration que só acrescente: apagar ou renomear quebra o antigo, que segue em uso. Toda tabela nova precisa de `enable row level security`.

Para criar, editar ou importar demandas, siga `docs/nomenclatura-demandas.md`.
Toda demanda tem nome `SIGLA + número · Título`; a sigla depende do formato e o número é automático por plano/sigla.
Informe o formato correto e um título descritivo. Use sempre o nome retornado pelo banco; não invente nem duplique números.
Vídeos/Reels = V, carrosséis = C, estáticos = E, Stories = S. Demais siglas e exceções estão no documento.
O trigger do banco garante o padrão independentemente do criador, inclusive IA, UI, API e importação.

## Projeto do cliente

A demanda fica no projeto do cliente dono do material; o aviso de aprovação vai para o grupo de WhatsApp desse projeto.
Antes de criar, importar ou mover, identifique o cliente pelo pedido e confira projeto, plano, título, referência e arquivo.
Nunca escolha um projeto por padrão, por ordem da lista ou por nome parecido. Se houver dúvida ou conflito, pergunte antes de gravar.
Depois de gravar, confira o projeto salvo e informe qual foi.

## Ajustes e aprovação de conteúdo

Antes de interpretar feedback do cliente, revisar textos, reenviar peças ou alterar aprovações, leia `docs/validacao-ajustes-cliente.md`.
Classifique cada pedido pelo significado do comentário, não apenas pelo status registrado. Ajuste explícito executado, mudança de data e adaptação de fala na gravação não exigem automaticamente nova aprovação. Mudança relevante de mensagem exige reavaliação. Preserve textos aceitos, registre a origem da decisão e confira o resultado salvo antes de informar conclusão.

## Visual

Existe um check só no sistema: o círculo com o check dentro, cinza vazio e verde (#21946b) quando marcado. Use `CompletionMark` (`src/components/project-controls.tsx`) ou a classe `vz-check` no `<input>`. Nunca desenhe caixinha quadrada; `tests/check-mark.test.ts` barra.
Documento da base usa `DocText` para ler e `LiveMarkdownEditor doc` para escrever. O texto salvo não muda só por abrir: `tests/markdown-doc.test.tsx` barra.
