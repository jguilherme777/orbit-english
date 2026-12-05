# Orbit English — seu inglês em movimento

Plataforma estática de estudo de inglês com identidade visual de **sistema solar vivo**: o Sol gigante,
planetas orbitando e câmera cinematográfica que reagem ao seu progresso.

![Visão geral](og-image.png)

**Live:** <https://jguilherme777.github.io/orbit-english/>

## O que é

- **Flashcards com repetição espaçada** (SRS baseado no SM-2) — 8 unidades, 161 cards, 5 tipos.
- **Plano de estudo** — jornada de 90 dias com tarefas semanais e diário.
- **Pomodoro** — ciclos focus/short/long com alarme Web Audio sintetizado, mini timer arrastável, PiP.
- **Fala e escrita** — prompt diário, gravação de áudio (MediaRecorder) e escrita.
- **Tradutor** — DeepL-style com dicionário, expressões, datasets US/UK, histórico, cache.
- **Biblioteca** — podcasts, leitura, vídeo, dicas e gerador de flashcards.

Tudo roda em uma **cena 3D procedural** (Three.js vendor local) com câmera CatmullRom e parallax.

## Stack

- HTML/CSS/JS puros (módulos ES) — sem framework.
- Three.js r170 e Lenis 1.1.20 **vendorizados localmente** (offline-first, sem CDN).
- Fontes Manrope + Unbounded **localizadas** (latin + cyrílico).
- Web Audio API (alarme), Web Speech API (pronúncia), MediaRecorder, Notification API, PiP.

## Desenvolvimento

```bash
npm install
npm run serve        # http://localhost:8080
node tools/smoke.mjs # smoke com Playwright/Edge headless
node tools/shots.mjs # screenshots por seção
node tools/e2e.mjs   # fluxo E2E
node tools/validate.mjs # validação de i18n/datasets
```

## Internacionalização

6 idiomas: **pt-BR, en, es, fr, uk, de** — 578 chaves de UI por idioma (`i18n/<lang>.json`).
Detecção via `navigator.language` + preferência salva; formatação via `Intl`.

> As traduções foram geradas automaticamente e **exigem revisão nativa** antes de produção.

## Qualidade e acessibilidade

- WCAG AA: skip link, aria-live, foco, teclado, atalhos (espaço / 1–4), contraste.
- Lighthouse mobile (medido): **90 Performance · 100 Acessibilidade · 100 Boas práticas · 100 SEO**.
- axe-core: 0 violações; `prefers-reduced-motion`, modo leve, fallback CSS, WebGL off.
- PWA offline verificada: recarga sem rede entrega o shell completo.

## Deploy

GitHub Pages (estático): `.nojekyll`, `sw.js` versionado, `manifest.webmanifest`, OG image, sitemap, robots.

```bash
git add -A && git commit -m "Orbit English v6"
git push origin upgrade-pro
```
