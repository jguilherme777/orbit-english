# Auditoria — Orbit English v5 → v6 (upgrade-pro)

## 1. Inventário do original

| Área | Antes | Depois |
| --- | --- | --- |
| Flashcards | 8 unidades / 161 cards (chunks, cloze, contrast, production, listening) | Mesmos dados migrados para `js/cards-data.js` com export ES |
| Repetição | SRS próprio (SM-2 simplificado) | `js/srs.js` mantém SM-2 com intervalos ajustados |
| Estado | `localStorage` `orbit-english-v1` | `orbit-english-v3` com migração e chaves legadas |
| Áudio | Web Speech API | Mantido; pronúncia US/UK no dicionário |
| Tema | Classe + toggle | Classe + toggle + View Transitions API (clip-path circular) + fallback |
| Cena 3D | Three.js CDN 0.170.0 + Saturno/JPG | Three.js vendor local 0.170.0 + cena procedural completa |
| PWA | Sem service worker | `sw.js` versionado (shell cache-first/stale-while-revalidate/network-first navegação) |
| i18n | PT-BR hardcoded | 6 idiomas, 578 chaves, `Intl.*` |

## 2. Arquitetura modular (v6)

```
index.html
style.css
fonts.css + fonts/*.woff2        (Manrope + Unbounded, latin/cyrillic/latin-ext/cyrillic-ext)
js/ util, loop, state, i18n, ui, theme, scroll, srs, cards, cards-data, progress, plan,
  pomodoro, practice, translator, library, settings, scene, main
data/  phrasal-verbs.json (120), idioms.json (80), us-uk.json (150)
vendor/ three.module.js, lenis.mjs (fixos, publicados há >14 dias)
i18n/ pt-BR, en, es, fr, uk, de (578 chaves cada)
icons/, og-image.png, manifest.webmanifest, sw.js, robots.txt, sitemap.xml, .nojekyll
```

- Um único `requestAnimationFrame` (`js/loop.js`) agrega Lenis, cena, Pomodoro e métricas.
- Cenas 3D são carregadas via `import()` com `requestIdleCallback`; destruídas em reduced motion/lite.
- Estado e traduções são os únicos containers de lógica compartilhada; componentes recebem via eventos.

## 3. Verificações executadas

- `node --check` em todos os módulos JS: OK.
- Validação programática: 578 chaves i18n consistentes entre os 6 idiomas (ordem e conteúdo), placeholders
  preservados, sem valores vazios; 281 chaves utilizadas no código/HTML conferem.
- Datasets: phrasal verbs 120, idioms 80, US↔UK 150 (60/60/30).
- Smoke (Playwright/Edge headless, servidor local): sem console/pageerror/requestfailed; WebGL on; canvas
  opacity 1; 8 seções presentes; todos os mounts renderizados; FPS ~82–86; WebGL 33 calls.
- Medição de layout: hero com 2 linhas corretas (desktop 66px / mobile ~32px); sem overflow horizontal;
  viewport 1440×900 e 390×844 sem erros.
- E2E (Playwright): revisão (start → mostrar resposta → nota) OK; Pomodoro countdown OK; mini timer OK
  (oculto na seção de foco, visível fora, pausa e fecha); tradutor
  (MyMemory: “I am looking forward to the trip.” → “Estou ansioso pela viagem.”) OK; dicionário OK;
  troca de idioma (pt-BR → en), tema (dark → light) e barra de progresso (`scaleX(1)`) OK; console limpo.
- Lighthouse 13.7 mobile (Edge headless, throttling simulado 390×844): **90 Performance · 100
  Acessibilidade · 100 Boas práticas · 100 SEO**. Relatório em `screenshots/lighthouse-mobile.json`.
- axe-core 4.10: **0 violações** após ajuste de hierarquia de headings (prática/biblioteca).
- `prefers-reduced-motion`: cena pausada (`motion-paused`, canvas opacidade 0), conteúdo renderizado,
  sem overflow horizontal e sem erros de console.
- Offline: service worker registrado; recarga com rede desligada entrega o shell completo (15 seções).
- Teclado: primeiro Tab = “Pular para o conteúdo”; Enter no botão “Mostrar resposta” revela o card.

## 4. Pendências conhecidas

- Traduções dos 6 idiomas geradas por pares/LLM: exigem revisão nativa (registrada no README).
- LibreTranslate público: instável; mantida como terceiro fallback na cascata.
- Fontes: subconjuntos latin/cyrillic servidos localmente; subset grego/vietnamita não incluídos (não usados).
- Testes de dispositivo: feitos em emulação headless (1440×900 e 390×844) e Edge; recomenda-se um smoke
  final em iPhone/Android físicos antes de divulgar em massa.
