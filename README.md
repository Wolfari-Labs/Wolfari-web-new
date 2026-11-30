# Wolfari Web

**Plan smarter. Travel together.** The web app for Wolfari, a collaborative trip planner. It covers the whole trip: Discover → Plan → Collaborate → Travel → Track → Export.

This repository is a rewrite of the web interface. It talks to the [Wolfari backend](https://github.com/Wolfari-Labs/Wolfari-backend) through its API Gateway (`/api/v1`).

## Quick start

Requirements: Node.js 20.19+ (22 or 24 recommended) and npm.

```bash
npm install
npm run dev:mock   # offline, with sample data: no backend needed
```

Open http://localhost:5173. In mock mode you are already signed in. To test the login form, sign out and use `demo@wolfari.local` / `wolfari123`. Mock data lives only in the browser tab.

### Against the real backend

1. Start the Wolfari backend: the API Gateway listens on `http://127.0.0.1:3000` by default.
2. In the Gateway environment, set `WEB_ORIGIN=http://localhost:5173`. The web session refresh cookie and CSRF check only accept that origin.
3. Copy `.env.example` to `.env.local` and adjust it if needed, then run:

```bash
npm run dev
```

The dev server forwards `/api/*` to `VITE_API_PROXY_TARGET`. The browser always calls the API on its own origin, because the Gateway does not enable CORS. In production, serve the built files and the Gateway behind one origin (a reverse proxy that routes `/api/` to the Gateway).

## Environment

| Variable                                                                                       | Default                 | Purpose                                                          |
| ---------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------- |
| `VITE_DATA_MODE`                                                                               | `api`                   | `api` uses the Gateway; `mock` uses in-memory sample data        |
| `VITE_API_PROXY_TARGET`                                                                        | `http://127.0.0.1:3000` | Where `npm run dev` / `preview` forward `/api`                   |
| `VITE_FEATURE_POLLS`, `VITE_FEATURE_TASKS`, `VITE_FEATURE_AI_PLANNER`, `VITE_FEATURE_DISCOVER` | off (on in mock mode)   | Modules that have no backend yet and only run on local mock data |

Everything prefixed `VITE_` is bundled into the browser, so never put secrets in these files. `.env.local` is git-ignored.

## Scripts

| Command                                | What it does                                              |
| -------------------------------------- | --------------------------------------------------------- |
| `npm run dev` / `npm run dev:mock`     | Dev server (real API / sample data)                       |
| `npm run build` / `npm run build:mock` | Type-check and production build into `dist/`              |
| `npm run preview`                      | Serve `dist/` locally (with the same `/api` proxy)        |
| `npm run lint` / `npm run typecheck`   | ESLint (TypeScript, React hooks, jsx-a11y) / TypeScript   |
| `npm test`                             | Vitest + Testing Library                                  |
| `npm run format`                       | Prettier (with Tailwind class sorting)                    |
| `npm run gen:api`                      | Regenerate API types from the backend's OpenAPI documents |

## Stack

Vite, React 19 and TypeScript (strict), with React Router, TanStack Query, Tailwind CSS v4, Radix primitives (shadcn-style components in `src/components/ui`), react-i18next and lucide icons. Tests use Vitest, Testing Library and jsdom.

## Project layout

```
src/
  app/            app shell: providers, router (lazy routes), repositories, error pages
  components/
    ui/           design-system primitives (Button, Field, Dialog, Toaster, states…)
    layout/       public and app layouts, theme and language switchers
    brand/        Wolfari wolf mark
  features/       one folder per product area (auth, trips, landing, …)
    <feature>/    *-repository.ts (real API) + *-repository.mock.ts, queries, pages, components
  lib/
    api/          Gateway client (session refresh, errors) and generated/ OpenAPI types
    config.ts     data mode and feature flags
  locales/        vi (default, source of keys) and en
  styles/         design tokens (index.css) — the only place colours/radii/fonts are defined
```

### Data layer

UI code never calls `fetch` directly. Each feature defines a repository interface, a Gateway implementation and a mock implementation with the same interface. `src/app/repositories.tsx` picks one from `VITE_DATA_MODE`. When a backend endpoint arrives for a mock-only module, add a Gateway implementation and the UI does not change.

API request and response types come from the backend's reviewed OpenAPI files, so no endpoint is invented here:

```bash
WOLFARI_BACKEND_DIR=../Wolfari-backend WOLFARI_BACKEND_REF=<commit> npm run gen:api
```

Web sessions follow the backend contract. The access token is kept in memory only. The refresh token is an HttpOnly cookie. A 401 triggers one shared refresh (`GET /auth/csrf`, then `POST /auth/refresh` with `X-CSRF-Token`) and the request is retried once. Writes that the backend makes idempotent send an `Idempotency-Key`, which is reused when a submission is retried.

### Design, accessibility, i18n

- Tokens for colour, radius, shadow and font live in `src/styles/index.css`, with light and dark themes. A unit test checks that text colour pairs meet WCAG AA (4.5:1) in both themes.
- Layouts are mobile-first and work from 360 px up to 1440 px. Interactive controls are at least 44 px tall. Every page has a visible focus ring and a skip link, icon buttons have `aria-label`, and reduced-motion settings are respected.
- No UI string is hard-coded. Vietnamese is the default language and the source of truth for translation keys, and English must match it key for key; both the compiler and a test check this.

## Contributing

Work on a feature branch, keep commits small and follow [Conventional Commits](https://www.conventionalcommits.org/), then open a pull request. Do not push to `main`. Before pushing, run `npm run lint && npm run typecheck && npm test && npm run build`.

**Windows note:** run the tools from a path with an upper-case drive letter (`D:\…`). A lower-case drive (`d:\…`, which some terminals use) makes Vitest load itself twice and fail with "failed to find the current suite".
