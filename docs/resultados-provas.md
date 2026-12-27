# Provas do fechamento de atendimento

A prévia da Casa Caramelo usa a leitura de dezembro de 2026. O relatório que a equipe vê em Projetos → Resultados → Relatório apresenta casos individuais. O link de leitura e o PDF usam uma projeção separada, sem mensagens, identificadores de contato ou decisões da conferência. Os dados reais ficam fora do repositório. O link da prévia só funciona na máquina local.

## Como ler os totais

A base conta conversas, depois exclui os contatos ignorados no cadastro. Um contato pode voltar e gerar mais de um atendimento. A nota usa avaliações com critérios aplicáveis. Os registros sem contexto ficam separados. As provas mostram somente atendimentos que foi possível ligar às anotações. Quando várias marcações recaem no mesmo atendimento, as mensagens aparecem uma vez. Contagens agregadas sem vínculo continuam no fechamento.

As categorias usam palavras do cliente e a indicação de consulta registrada na análise. Uma conversa conta até uma vez em cada categoria. O volume de procura pode incluir dúvidas e pedidos que ficaram sem venda. Áudios e fotos sem texto não são transcritos.

O relatório mantém os pedidos identificados na leitura. A confirmação de recebimento do dinheiro depende da loja. O indício de envio de Pix, cartão ou forma de pagamento fica numa fila própria quando não há venda identificada. A marca de compra no Tintim pertence ao contato, e reflete o instante da leitura. O CSV contém uma linha por contato selecionado, com os horários de Brasília, para conferir na conta correta. Nenhuma seleção altera o sistema externo. As decisões podem ser desfeitas e ficam no armazenamento local do navegador, por fechamento.

## Arquivo de provas

O servidor de desenvolvimento lê o arquivo definido em `DADOS_LOCAIS` e, ao lado dele, o mesmo nome com sufixo `.provas.json`. A data da leitura e o mês precisam coincidir. Os trechos são carregados sob demanda pelo navegador da prévia local. A ocultação automática tem limites. Confira as mensagens antes de compartilhar a tela e mantenha os arquivos e as exportações em local privado.

O importador local abaixo é específico do formato do primeiro fechamento, com conversas, índice de contatos, marcações por atendimento e a grade do primeiro lote. Ele valida os horários e totais antes de gerar o arquivo privado. Uma vez criado, o arquivo não depende da pasta de importação. Em caso de nova análise com outro formato, gere o contrato de dados definido em `src/lib/service/evidence.ts`, com o mapa de contatos do Tintim restrito ao servidor.

```sh
node --experimental-strip-types scripts/provas-atendimento.mjs "$DADOS_LOCAIS" "$PASTA_DA_LEITURA"
```

O relatório histórico é independente da sincronização de atendimento em produção, que conserva apenas medidas. As telas públicas existentes continuam usando a permissão do relatório publicado. A prévia não publica o fechamento.

## Capas de anúncios

A visualização interna, o link de leitura e o PDF usam a mesma peça. No fechamento, cada entrada de `traffic.ads` ou `traffic.profile` aceita `creative_id`, `ad_id`, `image_url`, `thumbnail_url` e `video_url`. Em relatórios publicados em `project_results`, use esses mesmos campos como colunas de uma tabela iniciada por **Anúncio**. O sistema retira essas colunas da tabela apresentada. Para relatórios que já incluem `table.previews`, cada posição acompanha a respectiva linha, com `poster`, `video` e `title` opcionais.

1. Inclua o ID do criativo e a mídia final autorizada na origem do relatório. Quando disponível, a imagem ou miniatura vira capa. Para vídeo sem imagem, o navegador extrai o primeiro quadro decodificável. A mídia precisa estar disponível para o navegador, com CORS liberado para a origem do OS. Use somente URLs de mídia destinadas ao cliente, sem credenciais ou links internos.
2. Ao abrir o relatório com permissão de gestão, a equipe salva automaticamente a capa gerada. O servidor restringe a gravação ao projeto e a uma peça presente naquele relatório. O link do cliente é somente leitura. A mesma identidade de criativo reutiliza a capa nos meses seguintes do projeto. Sem o ID da peça, usa-se o ID do anúncio. Se o anúncio muda de criativo, envie o novo ID de peça. Sem IDs, o vínculo fica restrito ao fechamento. Linhas de totais e agrupamentos não recebem uma capa individual.
3. Se a exportação só trouxer nomes e números, **Adicionar capa** aceita imagem ou vídeo e transmite apenas um JPEG reduzido. Quando o arquivo escolhido é um vídeo, seu primeiro quadro vira capa. Para reprodução, forneça também o vídeo na origem. O OS não deduz uma peça a partir de nomes semelhantes e não consulta a Meta nesse fluxo.
4. Na prévia local, as capas ficam em `.capas` junto aos dados privados. Um índice opcional em `<DADOS_LOCAIS>.midias/index.json` associa os trechos locais ao fechamento por nome de projeto, mês e instante da leitura. Os binários ficam fora do Git. Para o ambiente com banco, a migração aditiva `20270101120000_project_ad_covers.sql` cria a tabela privada. Aplique apenas na implantação autorizada.
