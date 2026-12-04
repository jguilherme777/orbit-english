# Orbit English v5 — verificação e instalação

## Instalação
O ZIP completo já contém `assets/saturn.jpg`: não é necessário enviar a imagem separadamente. Extraia o ZIP e envie o conteúdo para a pasta do site no GitHub, mantendo a pasta `assets` e substituindo os arquivos de mesmo nome. Faça antes um backup em Configurações; cards e progresso ficam no armazenamento do navegador.

A imagem fornecida é um JPEG de 736 × 1472 px (aproximadamente 86 KB), usado sem inventar outra imagem. Se quiser substituí-la futuramente, use exatamente `assets/saturn.jpg`. Para melhorar a nitidez, uma imagem vertical de aproximadamente 1440 × 2880 px em JPEG otimizado (preferencialmente abaixo de 500 KB) funciona; o enquadramento em telas horizontais pode exigir ajustes adicionais.

## Conferência das ocorrências pedidas
- Não há `display:none`, atributo `hidden`, `aria-hidden`, `.active` nem funções de troca de tela nas sete tags `<section>`. Elas permanecem no documento e no fluxo; o scroll é da janela.
- `display:none` restante no CSS serve para detalhes da barra lateral em telas pequenas, o modal fechado, o preloader em modo leve/movimento reduzido e um brilho decorativo. Nenhuma ocorrência oculta uma seção.
- `hidden` restante é usado no modal, em campos de upload e para alternar os controles de mostrar resposta/avaliar do flashcard; `document.hidden` pausa os loops quando a aba fica oculta. `aria-hidden` serve para decoração e para a face não visível do flashcard.
- `.active` restante apenas marca o item atual da navegação e o ponto atual da barra de progresso. A propriedade de dados `orbitScroll.active` identifica a seção no diagnóstico.
- Não há `hashchange`, `showView`, `setView` nem `switchTab`. O hash inicial é lido para posicionar a janela; ao rolar, `history.replaceState` atualiza o endereço sem substituir conteúdo.
- O modal pode rolar internamente em telas pequenas para manter seus campos acessíveis, mas ele é uma sobreposição temporária; o conteúdo principal não possui scroller interno com altura fixa.

## Testes e limitações
Foram testados em Chromium: rolagem pela roda do mouse pelas sete seções, menu e hash, cards próprios e repetição espaçada, persistência dos cards, Pomodoro, persistência de tema, WebGL em renderização por software, amostragem da imagem, movimento da cena com scroll e fallback ao bloquear Three.js. No teste em renderização por software, o desempenho variou; o site muda automaticamente para a imagem se o WebGL ficar persistentemente abaixo de 8 FPS. No modo leve, o WebGL também fica desativado. O movimento reduzido mantém uma rotação lenta no 3D e um movimento suave na imagem de fallback.

O projeto anterior não contém service worker, portanto não havia cache de service worker para versionar; o manifest foi mantido. A imagem é local, mas Three.js e Unbounded são carregados de CDNs e precisam de rede. Caso Three.js ou WebGL falhe, a imagem continua disponível; se a fonte não carregar, usa-se a fonte de fallback do sistema. O manifest sozinho não garante funcionamento offline.

Para conferir, abra o site, role sem clicar até passar pelas sete seções, use os botões do menu e alterne o tema. Adicione `?debug` ao endereço (antes do `#`) para ver scroll, seção, progresso, FPS e situação do WebGL. Teste também em celular e em um navegador com aceleração gráfica real.
