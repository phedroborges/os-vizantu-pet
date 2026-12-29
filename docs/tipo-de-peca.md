# Tipo de peça

O campo se chamava Formato e misturava o que a peça é, onde ela vai e para que serve. Agora são três campos, cada um com uma pergunta.

| Campo | Pergunta |
|---|---|
| Tipo de peça | O que ela é? |
| Canal | Onde ela vai? |
| É anúncio | Vai rodar como anúncio pago? |

## Os sete tipos

A lista é fixa, cada demanda tem um só, e o “i” da tela explica cada um. O texto mora em `src/lib/piece-types.ts`, e a tela e o MCP leem de lá.

| Tipo | Quando usar |
|---|---|
| Reels | Vídeo curto e em pé, de até 90 segundos. Vale para Reels, TikTok e Shorts |
| Vídeo longo | Mais de 90 segundos, como aula, entrevista ou vídeo para o YouTube |
| Stories | Peça em pé que some em 24 horas, parada ou animada |
| Carrossel | Post com duas ou mais telas |
| Estático | Uma arte só. Vale para post do feed e para todas as capas |
| Impresso | O que sai no papel ou vira peça física, e o PDF para imprimir |
| Apresentação | Slides para reunião, evento ou proposta |

Briefing, reunião e tarefa interna não são peça e ficam sem tipo.

## Anúncio

É a coluna `tasks.is_ad`. Demanda criada num plano de tráfego pago já nasce marcada. No filtro, “É anúncio” soma com o tipo escolhido.

## Como as demandas antigas mudaram

A migração `20270102090000_tipo_de_peca.sql` leva cada formato antigo para o tipo novo, escreve o antes no histórico da demanda e guarda uma cópia em `piece_types_backup`. Os planos antigos de marca viram planos de processo.

Peça já aprovada ou finalizada não muda de valor: quando o tipo novo daria outro preço, o anterior fica em `tasks.paid_as`. Trocar o tipo à mão solta esse valor e a peça volta a seguir a tabela.
