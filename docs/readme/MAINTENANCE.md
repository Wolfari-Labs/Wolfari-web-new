# README media

[Web README](../../README.md) · [Design evidence and credits](DESIGN.md) · [Capture scenarios](CAPTURE.md) · [File manifest](manifest.json)

## Tools

Run from the Web root. Use a separate Python 3.13 environment. The versions below match the local render. The install commands are for a fresh environment. They do not change the Web lockfile.

```sh
python -m venv .readme-work/venv
```

Activate with `.\.readme-work\venv\Scripts\Activate.ps1` in PowerShell or `source .readme-work/venv/bin/activate` in Bash. Then run the following commands.

```sh
python -m pip install Pillow==12.3.0 playwright==1.62.0 markdown-it-py==4.2.0
python -m playwright install chromium
```

## Refresh the artwork or the demo

- `python docs/readme/scripts/hero.py` builds [the GIF](assets/hero.gif) and [its still](assets/hero.png) offline. Edit the [bay SVG](source/hero-bay.svg) and motion in [hero.py](scripts/hero.py). The [logo and role](source/hero-lockup.png) are already rendered. To refresh them from this Web checkout, install its locked dependencies and add `--refresh-brand .`.
- For screenshots and the route demo, follow [CAPTURE.md](CAPTURE.md). The [capture script](scripts/capture.py) reads the running local mock. Keep unreviewed files in `.readme-work/`. No saved session, trace, external account or API key is required. See Playwright's [screenshots](https://playwright.dev/docs/screenshots), [video](https://playwright.dev/docs/videos) and [auth state](https://playwright.dev/docs/auth) documentation. This GIF uses selected frames with edited timing.
- Verify that the mock notice is present in the browser and outside the screenshot. Check every step and the loop seam. Reject captures containing email addresses, accounts, notifications with private details or broken photos. Confirm that the trip and order still match the README. Retain schedule warnings, source credits and the sample-data caption.

## Technology logos and contribution log

[showcase.py](scripts/showcase.py) renders a GIF and a PNG for each panel. The [six Devicon logos](ICONS.md) and [daily counts](source/activity.csv) are local. With Web dependencies installed, the renderer uses Be Vietnam Pro. To use a separate copy, pass `--font-dir` pointing to the Fontsource `files` directory. The system sans-serif fallback can change text metrics.

Run the first command to rebuild from the saved CSV without Git. The second checks all 21 rows against the original revision in a full clone.

```sh
python docs/readme/scripts/showcase.py
python docs/readme/scripts/showcase.py --check-history 2a15e1b
```

To **refresh** the snapshot, run `python docs/readme/scripts/showcase.py --ref HEAD` in a full clone. This replaces the CSV and both panels. The 21 days end on the selected revision's committer date in UTC+7. Each day counts reachable non-merge commits, including days with zero. The five shades represent 0, 1–2, 3–5, 6–10 and 11+ commits. The marker moves across the series in 12.6 seconds. The PNG marks the first peak. This is a manual snapshot of activity, independent of project completion.

Check the new range, total, active days, peak and short revision in the README. Update `history_revision` and the date range in `data` on **both** activity entries in the manifest. Check the new rows with `--check-history HEAD`. Inspect all six labels, every daily count and the transition back to day one before recording the new files.

```sh
python docs/readme/scripts/verify.py --record stack.gif stack.png activity.gif activity.png
```

## Verify and preview

After replacing files, update their source and data notes in [manifest.json](manifest.json) when needed. Stamp **only files just generated** with the working date and source HEAD. For example, after rebuilding both banner files, run the first command. The second is read-only for tracked files.

```sh
python docs/readme/scripts/verify.py --record hero.gif hero.png
python docs/readme/scripts/verify.py --preview
```

For a recapture, use `--record dashboard.png add-stop.gif itinerary.png packing-mobile.png` instead. Dates describe capture or rendering, independent of the fixture clock. Each entry records dimensions, byte count, SHA-256, frame count and duration in milliseconds. The commit identifies the checkout used as input, not an uploaded release.

[verify.py](scripts/verify.py) checks media inventory, image decoding, loop flags, alt text, link targets with exact case and local anchors. The first preview downloads a checksum-pinned [github-markdown-css 5.8.1](https://github.com/sindresorhus/github-markdown-css) stylesheet into the ignored folder. No repository content is sent. The check without `--preview` is offline.

Open `.readme-work/preview.html` and inspect the full and first-screen PNGs for 1280 and 390 px, light and dark. Check the welcome image, step captions, outcome, responsive checklist, code blocks and each loop. GIFs have no built-in pause control here. Static versions are linked in the README. A local Markdown renderer does not verify GitHub sanitization, proxying or playback. Recheck the repository page after an authorized publication.
