# Nomenclatura obrigatória das demandas

Toda demanda recebe `SIGLA + número · Título`, por exemplo `V1 · Como emitir sua primeira nota`.
A regra vale para todos os clientes, planos, status e criadores: equipe, IA, importação ou integração.

| Tipo de peça | Sigla |
|---|---|
| Reels ou Vídeo longo | V |
| Carrossel | C |
| Estático | E |
| Stories | S |
| Impresso | I |
| Apresentação | AP |
| Sem tipo (briefing, reunião, tarefa interna) | T |

O que é cada tipo está em [tipo-de-peca.md](tipo-de-peca.md).

O título não leva o nome do cliente: `S4 · Agenda da semana`, nunca `S4 · Agenda da semana | Cliente`. O projeto já tem campo próprio, e o sistema tira o nome sozinho ao gravar, na tela e no MCP. Outro complemento depois da barra continua.

## Sequência e edição

- A sequência começa em 1 para cada sigla dentro de cada plano. Não reinicia por pacote de captação.
- Anúncio não muda a sigla: anúncio em vídeo usa V e anúncio estático usa E. Quem diz que é anúncio é a marcação “É anúncio”.
- Cada demanda tem um tipo de peça só.
- O banco acrescenta e corrige o código automaticamente. O cliente da API deve usar o nome retornado pelo servidor.
- A IA deve informar o título descritivo e o tipo de peça correto; não calcular números por conta própria nem duplicar códigos.
- Sem evidência do tipo de peça, manter T e indicar a informação pendente; não inventar um tipo com base no tema.
- Renomear, mudar prazo, status ou responsável mantém o número. Não renumerar para ordenar o calendário.
- Trocar o tipo de peça para outra sigla ou transferir para outro plano aloca o próximo número do destino.
- Duplicar uma tarefa gera outro código. Excluir não reutiliza números. Lacunas são normais.
- A sequência é atômica no banco para evitar colisões entre pessoas criando ao mesmo tempo.

## Aplicação aos registros existentes

Todos os registros existentes recebem o padrão, inclusive finalizados e planos antigos.
Na implantação, códigos já padronizados vêm primeiro; os demais seguem prazo, criação e ID.
Os títulos anteriores ficam no histórico. IDs, textos, prazos, responsáveis e status são preservados.

Implementação: `supabase/migrations/20261103205305_task_naming_standard.sql` e `20270102090000_tipo_de_peca.sql`.
Os campos `naming_prefix` e `naming_number` pertencem à automação, não à edição manual.
