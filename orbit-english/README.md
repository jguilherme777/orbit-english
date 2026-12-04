# Orbit English

Versão independente em HTML, CSS e JavaScript puro. Abra `index.html` ou publique todos os arquivos na raiz de um repositório do GitHub Pages. O botão de microfone requer HTTPS (ou localhost) e permissão do navegador. A voz é sintetizada pelo navegador: pode variar ou estar indisponível no dispositivo.

## Arquivos
- `index.html`: estrutura do site
- `style.css`: visual, animações leves e responsividade
- `app.js`: revisão, plano, Pomodoro, prática, backup e configurações
- `cards.js`: os 161 cartões das 8 unidades e dos cinco tipos fornecidos no código da mensagem
- `logo.svg`: identidade visual própria
- `manifest.webmanifest`: metadados de instalação; esta versão não inclui service worker nem garante funcionamento offline

## Revisão espaçada
O agendamento é próprio e inspirado no SM-2, não é o algoritmo FSRS do Anki nem uma cópia exata do agendamento do Anki. Os cartões novos aprendem em etapas de 1 e 10 minutos; os intervalos de revisão crescem com a autoavaliação. É possível avaliar De novo, Difícil, Bom ou Fácil. Até 10 cartões novos por dia, com prioridade para revisões vencidas. Faça uma tentativa ativa antes de revelar a resposta. Atividades de produção devem ser respondidas em voz alta ou por escrito, em vez de apenas reconhecidas. A retenção não é garantida e depende de uma avaliação honesta e da prática.

O material foi transcrito da mensagem e conserva seu conteúdo didático, inclusive eventuais imprecisões pedagógicas. O código Python enviado possui inconsistências sintáticas e linhas de chunks sem campo de nota; os campos vazios correspondentes foram interpretados como notas vazias. Os 161 cartões são o conteúdo da mensagem, não um arquivo `.apkg` importado. Histórico/intervalos individuais do Anki não foram fornecidos e não são transferidos.

## Seus dados e versão anterior
Os dados Orbit usam `localStorage` na chave `orbit-english-v1`. Exporte regularmente em Configurações. O backup também inclui os dados antigos `eng-plan-v1`, `eng-v3`, `eng-gram` e `eng-light` quando presentes; ele **não** inclui gravações antigas no IndexedDB. A nova versão lê as marcações antigas do plano sem apagá-las, mas não incorpora automaticamente palavras, diários, progresso SRS ou gravações antigos à interface Orbit. Mantenha uma cópia dos arquivos e dos dados antigos antes de atualizar. Gravações novas são temporárias até serem baixadas.

Esta é uma reconstrução independente, não uma modificação fiel de cada tela do código anterior: o plano conserva os 31 temas e uma rotina-base de 60 minutos, mas não reproduz todos os detalhes semanais, bloco de 3 horas, lembretes, estatísticas de listening e outras funções anteriores. Não substitua a versão anterior sem verificar se a nova cobre suas necessidades.

Se o site anterior usava `sw.js`, ele pode continuar servindo arquivos antigos do cache. Atualize ou remova o service worker de forma controlada e teste em outra aba/navegador antes de publicar. Não apague dados do navegador sem fazer backup. Para instalação como PWA completo ou uso offline é necessário implementar e testar uma estratégia de service worker.

## Teste local
Execute `python3 -m http.server 8000` nesta pasta e abra `http://localhost:8000`. Para GitHub Pages, envie todos os arquivos desta pasta ao repositório e habilite Pages para a branch e pasta escolhidas.
