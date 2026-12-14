# Wolfari Web

**Plan smarter. Travel together.** The web app for Wolfari, a collaborative trip planner. It covers the whole trip: Discover → Plan → Collaborate → Travel → Track → Export.

This repository is a rewrite of the web interface. It talks to the [Wolfari backend](https://github.com/Wolfari-Labs/Wolfari-backend) through its API Gateway (`/api/v1`).

## Quick start

Use Node 24 from `.node-version`. Corepack selects the pnpm version in `package.json`. Install the locked dependencies once for either runtime.

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm run dev:mock   # offline, with sample data: no backend needed
```

Open http://127.0.0.1:5173. To test the login form in mock mode, use `demo@wolfari.local` / `wolfari123`. Mock data lives only in the browser tab.

### Against the real backend

1. Start the Wolfari backend: the API Gateway listens on `http://127.0.0.1:3000` by default.
2. In the Gateway environment, set `WEB_ORIGIN=http://127.0.0.1:5173`. Open the web app at that exact origin, not `localhost`.
3. Copy `.env.example` to `.env.local` and adjust it if needed, then run:

```bash
corepack pnpm run dev
```

The dev server forwards `/api/*` to `VITE_API_PROXY_TARGET`. The browser always calls the API on its own origin, because the Gateway does not enable CORS. In production, serve the built files and the Gateway behind one origin (a reverse proxy that routes `/api/` to the Gateway).

### Verify Web and Gateway together

Keep `VITE_DATA_MODE=api` and use the same `WEB_ORIGIN` as above. Stop one server before starting the next on the same port.

| Runtime                           | Command                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Development with React StrictMode | `corepack pnpm dev`                                                                                     |
| Local preview of the API build    | `corepack pnpm build` followed by `corepack pnpm run preview --host 127.0.0.1 --port 5173 --strictPort` |

1. Register a local account at [the Web app](http://127.0.0.1:5173/register). Get the email code from [Mailpit](http://127.0.0.1:8025/) when using the default development environment. Sign in and open an itinerary in day view.
2. Reload it and open it in another tab. Each successful cold restore uses one CSRF request and one refresh, whose response includes the profile. The URL and view should stay intact. A signed-out visit can return 401 on the initial CSRF request. Browsers with Web Locks serialize cookie changes across tabs. BroadcastChannel announces sign-in and sign-out without including tokens. Browsers without these APIs retain per-tab coordination.
3. Create a trip covering an existing trip's last day. Check that the warning names the overlapping trip and that an adjacent trip produces no warning. The Gateway accepts paired `overlaps_from` and `overlaps_to` with a half-open window of at most 400 days.
4. Add two activities with overlapping times and save. Check the daily warnings and sidebar, change one time, then check that the warnings clear. The app shares `GET /api/v1/trips/{trip_id}/plan/conflicts` for a plan revision. It reuses a result for 60 seconds and an unavailable response for 10 seconds to avoid repeated requests from separate panels. If the service or travel-time checks are unavailable, the page indicates this and still allows edits. A 404 on an empty trip's `/fund` is expected.
5. Sign out and reload the protected URL. It should return to sign-in. Repeat in both runtimes. Run `corepack pnpm test --maxWorkers=2` separately for the component and client tests.

Deploy the compatible Gateway and Trip service before the Web build. Run `corepack pnpm run gen:api --check` against the reviewed Backend checkout before switching the Web release.

## Environment

| Variable                                                                                                             | Default                 | Purpose                                                          |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------- |
| `VITE_DATA_MODE`                                                                                                     | `api`                   | `api` uses the Gateway; `mock` uses in-memory sample data        |
| `VITE_API_PROXY_TARGET`                                                                                              | `http://127.0.0.1:3000` | Where `corepack pnpm run dev` / `preview` forward `/api`         |
| `VITE_FEATURE_TASKS`, `VITE_FEATURE_AI_PLANNER`, `VITE_FEATURE_DISCOVER`, `VITE_FEATURE_SHARE`, `VITE_FEATURE_ADMIN` | off (on in mock mode)   | Modules that have no backend yet and only run on local mock data |

Everything prefixed `VITE_` is bundled into the browser, so never put secrets in these files. `.env.local` is git-ignored.

## Scripts

| Command                                                    | What it does                                              |
| ---------------------------------------------------------- | --------------------------------------------------------- |
| `corepack pnpm run dev` / `corepack pnpm run dev:mock`     | Dev server (real API / sample data)                       |
| `corepack pnpm run build` / `corepack pnpm run build:mock` | Type-check and production build into `dist/`              |
| `corepack pnpm run preview`                                | Serve `dist/` locally (with the same `/api` proxy)        |
| `corepack pnpm run lint` / `corepack pnpm run typecheck`   | ESLint (TypeScript, React hooks, jsx-a11y) / TypeScript   |
| `corepack pnpm test`                                       | Vitest + Testing Library                                  |
| `corepack pnpm run format`                                 | Prettier (with Tailwind class sorting)                    |
| `corepack pnpm run gen:api`                                | Regenerate API types from the backend's OpenAPI documents |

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

### Check the OpenAPI types

The generator reads `../Wolfari-backend/docs/api` by default. Set `WOLFARI_BACKEND_DIR` to the Backend repository root if it is elsewhere. With both checkouts at the intended versions, verify all modules from the Web root.

```bash
corepack pnpm run gen:api --check
```

`--check` is read-only. It verifies each source path and SHA-256 in `src/lib/api/generated/source-manifest.json`, then compares the checked-in TypeScript with a fresh in-memory generation, including its recorded header. CRLF becomes LF for hashing and comparison on all systems. Every other whitespace difference counts. During development, append `--only=trip-core,plan` to limit the check to those two modules.

After reviewing an API change, run `corepack pnpm run gen:api` for a full regeneration or append `--only=trip-core,plan` to update just those modules and their manifest entries. Repeat the full check. By default, the `working-tree-` label fingerprints the sorted file names and normalized source hashes in that batch. It identifies local content. Set `WOLFARI_BACKEND_REF` to a reviewed commit when generating from that commit. During a check, this optional variable also requires each selected module to carry that label.

Web sessions follow the backend contract. The access token is kept in memory only. The refresh token is an HttpOnly cookie. A 401 triggers one shared refresh (`GET /auth/csrf`, then `POST /auth/refresh` with `X-CSRF-Token`) and the request is retried once. Writes that the backend makes idempotent send an `Idempotency-Key`, which is reused when a submission is retried.

### Design, accessibility, i18n

- Tokens for colour, radius, shadow and font live in `src/styles/index.css`, with light and dark themes. A unit test checks that text colour pairs meet WCAG AA (4.5:1) in both themes.
- Layouts are mobile-first and work from 360 px up to 1440 px. Interactive controls are at least 44 px tall. Every page has a visible focus ring and a skip link, icon buttons have `aria-label`, and reduced-motion settings are respected.
- No UI string is hard-coded. Vietnamese is the default language and the source of truth for translation keys, and English must match it key for key; both the compiler and a test check this.

## CI/CD

GitHub Actions runs everything with Node from `.node-version` and the pnpm pinned in `package.json` (`corepack enable`).

- **CI** (`.github/workflows/ci.yml`) runs on every pull request to `main` and on pushes to `main`, `feat/**`, `fix/**` and `chore/**`. It checks formatting, lint and types, runs the tests, builds both the sample-data and the API version, and keeps the API build as an artifact for 14 days. Make the `Lint, test and build` check required on `main` in the branch protection settings.
- **Deploy** (`.github/workflows/deploy.yml`) builds `main` once CI has passed on it, uploads it over SSH to `releases/<time>-<commit>` on the web host, then points the `current` symlink at it. Switching the symlink is atomic, and the five newest releases are kept. It then checks that the site answers. To roll back, run **Deploy** by hand (Actions → Deploy → Run workflow) with an older commit or tag.
- **Dependabot** opens weekly pull requests for npm packages and GitHub Actions.

Deploy stays off until it is set up. In **Settings → Environments**, create `production` and add required reviewers if releases need approval. Then add:

| Kind     | Name                 | Value                                                                    |
| -------- | -------------------- | ------------------------------------------------------------------------ |
| Variable | `DEPLOY_ENABLED`     | `true`                                                                   |
| Variable | `DEPLOY_HOST`        | Host name or IP of the web server                                        |
| Variable | `DEPLOY_USER`        | SSH user that owns `DEPLOY_PATH` (not root)                              |
| Variable | `DEPLOY_PATH`        | e.g. `/srv/wolfari-web`                                                  |
| Variable | `DEPLOY_URL`         | Public URL checked after the switch, e.g. `https://wolfari.example.com`  |
| Secret   | `DEPLOY_SSH_KEY`     | Private key of a deploy-only key pair (public half in `authorized_keys`) |
| Secret   | `DEPLOY_KNOWN_HOSTS` | Output of `ssh-keyscan <host>`, checked by hand against the server       |

The server needs `rsync` and a web server that serves `DEPLOY_PATH/current`, sends unknown paths to `index.html` and forwards `/api/v1` to the Gateway on the same origin. [`deploy/Caddyfile.example`](deploy/Caddyfile.example) does all of that. The build talks to `/api/v1` on its own origin, so no build-time variables are needed.

## Contributing

Work on a feature branch, keep commits small and follow [Conventional Commits](https://www.conventionalcommits.org/), then open a pull request. Do not push to `main`. Before pushing, run `corepack pnpm run lint && corepack pnpm run typecheck && corepack pnpm test && corepack pnpm run build`. CI runs the same checks.

**Windows note:** run the tools from a path with an upper-case drive letter (`D:\…`). A lower-case drive (`d:\…`, which some terminals use) makes Vitest load itself twice and fail with "failed to find the current suite".
