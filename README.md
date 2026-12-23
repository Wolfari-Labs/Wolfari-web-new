[![Wolfari Web · a sailboat crossing Hạ Long Bay](docs/readme/assets/hero.gif)](docs/readme/assets/hero.png)

**Wolfari Web** helps a group turn a list of places into a day-by-day trip, share packing lists and keep track of the trip fund.

[Visit Wolfari](https://wolfari.thepiece.io.vn/) · [Quick start](#quick-start) · [Backend](https://github.com/Wolfari-Labs/Wolfari-backend) · [Docs](docs/readme/DEVELOPMENT.md)

[![Web stack · React, TypeScript, Vite, Tailwind CSS, React Router and Vitest](docs/readme/assets/stack.gif)](docs/readme/assets/stack.png)

[![Wolfari dashboard showing the current Ninh Bình trip, upcoming trips and time zones](docs/readme/assets/dashboard.png)](docs/readme/assets/dashboard.png)

_Day two in Ninh Bình. These screens use the English interface and local sample data._ [Full size](docs/readme/assets/dashboard.png) · [Static banner](docs/readme/assets/hero.png)

## Add and reorder a stop

On the Đà Nẵng and Hội An trip, search for **Ngũ Hành Sơn** (the Marble Mountains) and select **Add**. Drag the new stop from seventh to fifth, just before **Hội An Ancient Town**. Travel estimates update as soon as you drop it. The stop stays marked **Not scheduled yet** until you assign it a day.

[![Local demo of adding Ngũ Hành Sơn to a six-stop route and dragging it into fifth place](docs/readme/assets/add-stop.gif)](docs/readme/assets/itinerary.png)

[See the final route without animation](docs/readme/assets/itinerary.png) · [Reproduce this demo](docs/readme/CAPTURE.md)

## From the route to departure

- **Plan each day.** Switch from the route to the daily schedule. Check for overlapping activities before settling on a time.
- **Travel together.** Invite people to the trip, review who is coming and follow contributions and expenses in the shared fund.
- **Pack for the trip.** Keep personal items separate from shared supplies. The responsive web view below shows the same trip.
- **Take a copy.** The [plan PDF](src/features/trips/components/plan-pdf-export.tsx) includes the itinerary, packing and outfits. Fund details stay out of the export.

<p align="center">
  <a href="docs/readme/assets/packing-mobile.png"><img src="docs/readme/assets/packing-mobile.png" width="282" alt="Responsive web view of the demo packing checklist for Đà Nẵng and Hội An"></a>
</p>

## Quick start

Use **Node.js 24** and Corepack. [package.json](package.json) pins pnpm 12.18.0. Run these commands from the repository root.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm run dev:mock
```

Open `http://127.0.0.1:5173`, switch the language to **English** and use the sign-in hint in the local dialog. Mock mode loads sample trips in the browser. Use a fresh browser profile to start with clean local preferences.

### Connect to the Gateway

1. Start the [Backend](https://github.com/Wolfari-Labs/Wolfari-backend) with `WEB_ORIGIN=http://127.0.0.1:5173`. Use that exact origin in your browser.
2. Stop the mock server. Use [.env.example](.env.example) as a guide for `.env.local`. Keep `VITE_DATA_MODE=api` and adjust `VITE_API_PROXY_TARGET` if the Gateway runs elsewhere. Its default is `http://127.0.0.1:3000`.
3. Run `corepack pnpm run dev`. [Vite](vite.config.ts) proxies `/api` to the Gateway. The browser calls `/api/v1` on the Web origin.

Keep secrets out of `VITE_*` variables. The browser can read them. [Session handling, email verification and Google sign-in](docs/readme/DEVELOPMENT.md) have separate configuration and acceptance checks.

## Working in the codebase

[React Router](src/app/router.tsx) loads pages by feature. Each [feature](src/features) pairs its React 19 views with TypeScript repositories and TanStack Query hooks. [The repository factory](src/app/repositories.tsx) selects the data source. [The API client](src/lib/api/client.ts) handles session refresh and retries.

[Tailwind CSS tokens](src/styles/index.css) define both themes. [Translation files](src/locales) cover Vietnamese and English. Start with the [route list](src/features/plan/components/route-list.tsx) to trace the gesture in the demo.

```sh
corepack pnpm run lint
corepack pnpm run typecheck
corepack pnpm test
corepack pnpm run build
```

With a matching Backend checkout alongside Web, run `corepack pnpm run gen:api --check` to compare generated types with OpenAPI. See the [developer guide](docs/readme/DEVELOPMENT.md) for custom paths, the Vitest workflow and release checks.

### What ships

The API build goes to `dist/`. The separate `corepack pnpm run build:mock` target writes `dist-mock/`. Tasks, AI Planner, Discover and public sharing are [demo-only](src/lib/config.ts). Google sign-in and payment or fare providers depend on configuration. Check provider availability against your own Gateway before testing either flow. The operator console is a separate app, [web-admin](https://github.com/Wolfari-Labs/web-admin).

[Web CI](.github/workflows/ci.yml) checks both builds. Releases pair the API build with Backend. See [contributing and release notes](docs/readme/DEVELOPMENT.md) and [README media](docs/readme/MAINTENANCE.md).

## Contribution log

From **29 November to 19 December 2026**, the Web repository recorded **114 commits** across **15 active days**. The busiest day was 3 December with 21 commits.

[![Web commits per day with a moving marker and a row of contribution squares](docs/readme/assets/activity.gif)](docs/readme/assets/activity.png)

Each square represents one day. Brighter green means more commits. This snapshot uses committer dates in UTC+7 through `2a15e1b` and excludes merges.

[Static chart](docs/readme/assets/activity.png) · [Daily counts](docs/readme/source/activity.csv) · [GitHub activity](https://github.com/Wolfari-Labs/Wolfari-web-new/graphs/commit-activity) · [Code frequency](https://github.com/Wolfari-Labs/Wolfari-web-new/graphs/code-frequency) · [Contributors](https://github.com/Wolfari-Labs/Wolfari-web-new/graphs/contributors)
