# Reproduce the product captures

All four images come from the running Web app in **local mock mode**. The trips, account initials, invitation and route estimates come from the built-in fixtures. The map is switched off using the itinerary toolbar. The captures show no live routing, API persistence or production account activity.

## Run locally

Use the [Web setup](../../README.md#quick-start) and install the Python tools in an isolated environment. The capture used Python 3.13, Playwright 1.62.0 with its Chromium build and Pillow 12.3.0. From the Web repository root, start a dedicated server in one terminal.

```sh
corepack pnpm run dev:mock --host 127.0.0.1 --port 59403 --strictPort
```

In a second terminal, activate your Python environment. If needed, install the two pinned packages and Chromium.

```sh
python -m pip install playwright==1.62.0 Pillow==12.3.0
python -m playwright install chromium
```

Stage a review copy outside the tracked assets.

```sh
python docs/readme/scripts/capture.py --port 59403 --out .readme-work/product/review
```

If the port is occupied, use another free port for both commands. The [script](scripts/capture.py) accepts only a local port. It uses a new Chromium context, blocks service workers and allows only local, non-API HTTP GET requests through its request handler. It clicks the **Fill in** button in the mock sign-in dialog, signs in and checks for the mock banner before any capture. Keep this workflow on the mock server. Never supply real credentials or point it at a production account.

## What to expect

The browser uses English (`en-US`), light mode, reduced motion and the Asia/Ho_Chi_Minh time zone. Its clock is fixed at noon on 18 December 2026 so the relative trip dates remain reproducible. The manifest records the actual capture date separately.

The app reads its language from `wolfari.lang`. The script sets that preference to `en` in the isolated context before navigation. Some built-in sample values are independent of the interface language. The `FIXTURES` table in the capture script provides English trip titles, descriptions, place labels, map credits and packing items for the two local mock modules in this browser session. These translations preserve the OpenStreetMap link and the simulated-data disclosure. Place names such as Ngũ Hành Sơn keep their local spelling so the search works in an unmodified checkout.

The script requires exact matches for the fixture strings. If a match fails, check the current fixtures and Vite output before updating the table. No change is written to the application files or the page DOM. The recorded gestures, route order, warnings and travel estimates come from the running app.

The sizes below are browser viewports. For each still, Playwright measures the mock notice and captures the area below it. The README caption identifies the sample data once for all four captures. Route credits and schedule warnings remain visible in the itinerary.

1. **Dashboard** · `/app`, 1440 × 915. Decline the synthetic invitation in the mock session and wait for its confirmation to disappear. The active Ninh Bình trip shows day two of three, the upcoming trips and the time-zone panel. A thin browser frame surrounds the unscaled screenshot in [dashboard.png](assets/dashboard.png).
2. **Route edit** · `/app/trips/:tripId/itinerary`, 1060 × 1010. Open the Đà Nẵng – Hội An fixture, hide the map and search for “Ngũ Hành”. Select Ngũ Hành Sơn, then drag the seventh stop ahead of Hội An Ancient Town. Check that the fifth stop is still marked **Not scheduled yet**. [The GIF](assets/add-stop.gif) uses real browser frames with edited timing and an English caption strip above the cropped route list. [The full result](assets/itinerary.png) retains the two existing schedule warnings.
3. **Responsive web** · `/app/trips/:tripId/packing`, 390 × 867. Bring the active tab into view and check that the clothing list shows two of four items packed in [packing-mobile.png](assets/packing-mobile.png).

If the sample data changes, check the [trip fixtures](../../src/features/trips/trips-repository.mock.ts) and [route and packing fixtures](../../src/features/plan/plan-repository.mock.ts). Update the selectors, clock and crop in the capture script to match the new scenario. The dashboard photos are credited in [Media credits](../../public/media/CREDITS.md). The caption strip uses the app’s installed Be Vietnam Pro font.

## Review and replace

Inspect each PNG and play the GIF through the return to the first frame. Check all frames for sensitive data, broken images, clipped rows and unexpected dialogs. Keep the final unscheduled stop visible. The dashboard frame and the GIF captions are drawn on separate pages without changing the app DOM.

Copy only the four reviewed files into `docs/readme/assets/`, then follow [media maintenance](MAINTENANCE.md) to refresh the manifest and render the README. Omitting `--out` writes directly to the asset directory. Stop your dedicated dev server with Ctrl+C when done.
