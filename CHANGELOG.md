# Changelog — Orbit English v6.0.0

## [6.0.0] — 2026-12-04 — “Sua jornada no sistema solar”

### Fase 1 — Cena 3D
- Saturno e imagem de fundo removidos; Sol gigante procedural (shader de ruído, corona, halo, labaredas, luz).
- Planetas procedurais por aba: Terra, Marte, Júpiter, Mercúrio, Vênus, Urano, Saturno (anel e sombra) e Netuno.
- Terra com nuvens e luzes noturnas; cinturão de asteroides com InstancedMesh; 3 camadas de estrelas.
- Câmera CatmullRomCurve3 com damping suave e parallax de mouse; cena viva pausada em `document.hidden`.
- Hover com raycast no planeta atual; fallback CSS; `prefers-reduced-motion`; `dispose()` no destroy.

### Fase 2 — Scroll e transições
- Lenis fixa no único `requestAnimationFrame`; easing ~0.08 / duração ~1.2s.
- Portal circular de navegação com animação de warp; scrollspy; hash via `history.replaceState`.
- Tema com View Transitions API (clip-path circular) + fallback por classe; ícone sol/lua animado; cena reage ao tema.

### Fase 3 — Progresso
- Barra de progresso fixa + painel na Visão geral; meta diária configurável (padrão: 10 cards ou 1 Pomodoro).
- Jornada de 90 dias com marcos; streak; count-up; mensagens motivacionais; celebração discreta.
- Estado versionado (`orbit-english-v3`) com migração do v1; virada de dia local; export/import.

### Fase 4 — Foco
- Pomodoro com alarme Web Audio sintetizado; timer `Date.now()`; mini timer arrastável com snap nos cantos.
- Document Picture-in-Picture com fallback; título do documento; notificações opcionais; ciclo alimenta progresso.

### Fase 5 — Internacionalização
- 6 idiomas (pt-BR, en, es, fr, uk, de) com 578 chaves de UI; detecção por `navigator.language` + preferência.
- Formatação via `Intl.PluralRules`, `Intl.DateTimeFormat`, `Intl.NumberFormat`; fontes com suporte a cirílico.

### Fase 6 — Tradutor
- Tradutor estilo DeepL com origem/destino, detecção automática, debounce 400ms, copiar/ouvir/limpar/histórico.
- Dicionário, expressões e pares US/UK; cascata Chrome Translator → MyMemory → LibreTranslate; cache local.
- Tooltip de seleção; “Adicionar aos flashcards”; aviso de privacidade.

### Fase 7 — Qualidade
- Símbolos substituídos por SVG inline; microcopy em todos os idiomas; WCAG AA; skip link; aria-live; teclado; atalhos.
- Lighthouse mobile: 90 Performance / 100 A11y / 100 BP / 100 SEO; axe-core sem violações; PWA offline com service worker versionado; 320–2560px.
- Validações automatizadas: chaves i18n, placeholders, datasets, console limpo.

## [5.0.0] — anterior
- Base anterior: flashcards SRS próprio, plano, Pomodoro, biblioteca, PWA mínima.
