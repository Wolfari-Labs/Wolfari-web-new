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

Set the Gateway's `WEB_ORIGIN` to the exact Web origin. Use `corepack pnpm dev` for development. To rehearse the release, set `VITE_DATA_MODE=api` and `VITE_REQUIRE_VERIFIED_EMAIL=true` in the build process, run `corepack pnpm build`, then `corepack pnpm run preview --host 127.0.0.1 --port 5173 --strictPort`. Use one server at a time on this port. Vite preview is only for local checks.

1. Register and confirm the six-digit code or link from the local Mailpit inbox before signing in. A correct password before verification returns 403 and creates no session. Resending a code while signed out invalidates the old code and link. Check that business data stays unavailable until verification. The Gateway enforces authorization independently.
2. Open an invitation at `/invitations#token=…` or `/invitations#code=…` as a signed-out recipient. The fragment must disappear. The sign-in dialog and verification step must return to the invitation. The older `/invitations/local` path still works. Never send invitation credentials in query strings.
3. Create and reload a trip in two tabs. A signed-out CSRF check may return 401. Verify the overlapping-day warning, the conflict view, the plan PDF, and that a trip without a fund handles 404 on its fund request. Sign out and reload the protected URL.
4. Check the fare and payment UI with configured and unavailable providers. The API build does not present demo fares as live or offer MoMo sandbox checkout. The payOS action requires a provider advertised by the Gateway.
5. Run `corepack pnpm run gen:api --check` against the exact Backend checkout, then run the CI checks below. Verify the artifact over HTTPS with the real reverse proxy before release.

## Environment

| Variable                                                                                                             | Default                             | Purpose                                                                                             |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------- |
| `VITE_DATA_MODE`                                                                                                     | `api`                               | `api` uses the Gateway; `mock` uses in-memory sample data                                           |
| `VITE_API_PROXY_TARGET`                                                                                              | `http://127.0.0.1:3000`             | Where `corepack pnpm run dev` / `preview` forward `/api`                                            |
| `VITE_FEATURE_TASKS`, `VITE_FEATURE_AI_PLANNER`, `VITE_FEATURE_DISCOVER`, `VITE_FEATURE_SHARE`, `VITE_FEATURE_ADMIN` | off                                 | Demo-only controls. Enabled by default in explicit mock mode. API builds reject enabled demo flags. |
| `VITE_REQUIRE_VERIFIED_EMAIL`                                                                                        | `false` locally, `true` for release | Hold protected pages and invitation previews until email verification.                              |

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

UI code never calls `fetch` directly. Production features use Gateway repositories. Offline fixtures are available only in the explicit demo build. `src/app/repositories.tsx` picks one from `VITE_DATA_MODE`. The API bundle excludes Tasks, AI Planner, Discover, public Share and Admin. Google sign-in is optional in the API build. Browser push registration is unavailable in this release. Mobile notification preferences remain separate.

### Check the OpenAPI types

The generator reads `../Wolfari-backend/docs/api` by default. Set `WOLFARI_BACKEND_DIR` to the Backend repository root if it is elsewhere. With both checkouts at the intended versions, verify all modules from the Web root.

```bash
corepack pnpm run gen:api --check
```

`--check` is read-only. It verifies each source path and SHA-256 in `src/lib/api/generated/source-manifest.json`, then compares the checked-in TypeScript with a fresh in-memory generation, including its recorded header. CRLF becomes LF for hashing and comparison on all systems. Every other whitespace difference counts. During development, append `--only=trip-core,plan` to limit the check to those two modules.

After reviewing an API change, run `corepack pnpm run gen:api` for a full regeneration or append `--only=trip-core,plan` to update just those modules and their manifest entries. Repeat the full check. By default, the `working-tree-` label fingerprints the sorted file names and normalized source hashes in that batch. It identifies local content. Set `WOLFARI_BACKEND_REF` to a reviewed commit when generating from that commit. During a check, this optional variable also requires each selected module to carry that label.

Web sessions follow the backend contract. The access token is kept in memory only. The refresh token is an HttpOnly cookie. A 401 on a retryable authenticated request triggers one shared refresh (`GET /auth/csrf`, then `POST /auth/refresh` with `X-CSRF-Token`) and the request is retried once. Writes that the backend makes idempotent send an `Idempotency-Key`, which is reused when a submission is retried.

### Google sign-in and account linking

Set only the public Web client ID in `VITE_GOOGLE_OAUTH_CLIENT_ID` when building the API app. The sign-in and registration dialogs hide Google when the ID is empty or in the mock app. Never put the client secret in Web configuration. The paired build reads the **Backend** repository variable of the same name. The standalone Web CI build reads the **Web-new** repository variable. Rebuild after changing the ID.

The callback is `/auth/google/callback` on the current origin. Register that exact URI in Google Cloud and Identity's `GOOGLE_OAUTH_REDIRECT_URIS`. Set Gateway `WEB_ORIGIN` and Identity `IDENTITY_LINK_BASE_URL` to the same Web origin, with verification and reset paths `/verify-email` and `/reset-password`. The local callback already used by the isolated Google test is `http://127.0.0.1:53682/auth/google/callback`. To use that URI with Web-new run preview on port 53682 and stop the separate callback helper first.

The same tab keeps a random state and PKCE verifier for at most ten minutes. The callback removes its query from browser history and takes the pending request once. An existing email requires password login, then **Profile → Link Google** and a fresh Google authorization. After selecting the account, confirm the Wolfari password. The reauthentication proof stays in memory. Neither the code nor the proof is automatically retried on a 401. The private profile returns `google_linked` so the linked state survives refresh.

For browser acceptance, build both repositories and run `node scripts/paired-smoke.mjs` in Backend with the same public ID in the process environment. The smoke isolates Docker, mail and Google token exchange. Playwright intercepts the authorization page. A Google account is unnecessary for this test.

### Design, accessibility, i18n

- Tokens for colour, radius, shadow and font live in `src/styles/index.css`, with light and dark themes. A unit test checks that text colour pairs meet WCAG AA (4.5:1) in both themes.
- Layouts are mobile-first and work from 360 px up to 1440 px. Interactive controls are at least 44 px tall. Every page has a visible focus ring and a skip link, icon buttons have `aria-label`, and reduced-motion settings are respected.
- No UI string is hard-coded. Vietnamese is the default language and the source of truth for translation keys, and English must match it key for key; both the compiler and a test check this.

## CI/CD

Web CI uses the pinned Node and pnpm versions, frozen lockfile, formatting check, lint, typecheck, Vitest, and separate demo and API builds. The offline build goes to `dist-mock/`. Only the API artifact in `dist/` is eligible for release. A bundle guard rejects demo repositories, feature pages and enrollment UI for unsupported browser push.

Standalone Web deployment is disabled. Backend's **Paired AMD64 release** builds the API version of Web-new from its pinned commit on Linux x86_64 with Node 24 and pnpm 12.18.0. Backend checks both `main` heads and their push CI runs. Promotion requires a separate manual dispatch with the reviewed candidate run ID and the protected production environment. Keep production credentials in Backend only.

On the single VPS, [Caddy](deploy/Caddyfile.example) serves `/srv/wolfari/current/Wolfari-web-new/dist` and forwards `/api/v1` to the Gateway on the same HTTPS origin. Retain content-hashed assets in `/srv/wolfari/shared/assets` across releases. Verify a saved tab can still open a lazy-loaded page after release and rollback. The browser retries a stale module by reloading once per minute at most. Missing assets must return 404, and SPA routes must serve the application.

### Request a candidate after a Web change

Automatic requests are **off by default**. From the Backend checkout, preview the fallback with `node scripts/release-ops.mjs package --dry-run`. With an authorized GitHub CLI session, `node scripts/release-ops.mjs package` requests packaging only.

The optional [Web workflow](.github/workflows/request-paired-package.yml) waits for a successful [CI](.github/workflows/ci.yml) push to this repository's `main`. It sends the full Web SHA to Backend's `paired-release.yml` on `main` with `deploy=false` and `rebuild=false`. Backend independently validates the request. A successful dispatch only confirms receipt.

1. After approval, install a dedicated GitHub App only on `Wolfari-Labs/Wolfari-backend`. Grant [Actions write](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event) and mandatory metadata read. This permission also allows dispatching other enabled workflows and managing runs and artifacts. Review all Backend dispatch targets and protect workflow changes on both repositories.
2. Create the Web environment `paired-package` with a [selected branch rule](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments#deployment-branches-and-tags) for `main` only and no tag rules. Store `PAIRED_PACKAGE_CLIENT_ID` as its variable and `PAIRED_PACKAGE_PRIVATE_KEY` as its environment secret. Keep the key out of repository secrets, PRs and Web builds.
3. Set the Web repository variable `PAIRED_PACKAGE_ENABLED=true` last. Verify an actual Web-only push produces the intended Backend candidate before relying on automation. Remove the flag to stop future requests.

Run `python scripts/test-paired-request.py -v` with Python 3, PyYAML and Bash (Git for Windows on Windows) for offline fixtures. These mock the CLI and model the event filter. Live permissions and delivery require a separate check.

## Contributing

Work on a feature branch, keep commits small and follow [Conventional Commits](https://www.conventionalcommits.org/), then open a pull request. Do not push to `main`. Before pushing, run `corepack pnpm run lint && corepack pnpm run typecheck && corepack pnpm test && corepack pnpm run build`. CI runs the same checks.

**Windows note:** run the tools from a path with an upper-case drive letter (`D:\…`). A lower-case drive (`d:\…`, which some terminals use) makes Vitest load itself twice and fail with "failed to find the current suite".
