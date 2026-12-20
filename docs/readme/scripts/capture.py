"""Reproduce the Web README screens from an isolated, local Vite mock session."""

import argparse
import json
from base64 import b64encode
from datetime import datetime, timezone
from io import BytesIO
from math import ceil, cos, pi
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import expect, sync_playwright

DOC = Path(__file__).resolve().parents[1]
ROOT = DOC.parents[1]
TRIP = "/app/trips/10000000-0000-4000-8000-000000000001/"
PLACE = "Ngũ Hành Sơn"
DEMO = "Running on sample data: changes stay on this device only."
CLOCK = datetime(2026, 12, 18, 5, tzinfo=timezone.utc)
CROP = dict(x=72, y=537, width=988, height=455)
CAPTIONS = ("Search for a stop", "Add it to the route", "Drag it into fifth place")

# These sample values are authored in Vietnamese independently of the UI
# language. Supply English fixture strings only to this isolated mock session.
FIXTURES = {
    "/src/features/trips/trips-repository.mock.ts": {
        "Ninh Bình – Tràng An cuối tuần": "A weekend in Ninh Bình",
        "Chèo thuyền Tràng An, leo Hang Múa ngắm Tam Cốc.": "Row through Tràng An and hike to the viewpoint above Tam Cốc.",
        "Đà Nẵng – Hội An cùng gia đình": "Đà Nẵng & Hội An",
        "Biển Mỹ Khê, Bà Nà và đêm hoa đăng phố cổ.": "Mỹ Khê Beach, Bà Nà Hills and the lanterns of Hội An.",
        "Vòng cung Hà Giang mùa hoa tam giác mạch": "Hà Giang Loop",
        "Đèo Mã Pí Lèng, sông Nho Quế, chợ phiên Đồng Văn.": "Mã Pí Lèng Pass, the Nho Quế River and Đồng Văn Market.",
    },
    "/src/features/plan/plan-repository.mock.ts": {
        "Cầu Rồng": "Dragon Bridge",
        "Biển Mỹ Khê": "Mỹ Khê Beach",
        "Phố cổ Hội An": "Hội An Ancient Town",
        "Rừng dừa Bảy Mẫu": "Bảy Mẫu Coconut Forest",
        "Tham quan": "Sightseeing",
        "Ảnh: Wolfari": "Photo: Wolfari",
        "OpenStreetMap (dữ liệu mô phỏng)": "OpenStreetMap (simulated data)",
        "Quần áo": "Clothing",
        "Áo thun": "T-shirts",
        "Quần short": "Shorts",
        "Đồ bơi": "Swimwear",
        "Áo khoác mỏng": "Light jacket",
        "Giấy tờ & tiền": "Travel documents & cash",
    },
}


def english_samples(route, path):
    # Vite serves these two local fixtures as JS modules. Match complete quoted
    # data values only. The UI, input handlers and repository logic stay intact.
    response = route.fetch(max_redirects=0)
    if not response.ok or "javascript" not in response.headers.get("content-type", ""):
        raise RuntimeError(f"Expected a Vite mock module at {path}.")
    body = response.text()
    for source, translation in FIXTURES[path].items():
        literal = json.dumps(source, ensure_ascii=False)
        if literal not in body:
            raise RuntimeError(f"Review the sample data in {path} before recapturing.")
        body = body.replace(literal, json.dumps(translation, ensure_ascii=False))
    route.fulfill(response=response, body=body)


def loaded(page):
    """Wait for the rendered viewport, including lazy-loaded photos and fonts."""
    page.evaluate("""async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].filter(image => {
            const r = image.getBoundingClientRect();
            return r.width && r.height && r.y < innerHeight && r.bottom > 0;
        }).map(image => image.decode()));
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    }""")


def screenshot(page, clip=None):
    # Never record a login screen, an API session or an open account menu.
    text = page.locator("body").inner_text()
    if DEMO not in text or "@" in text or not urlsplit(page.url).path.startswith("/app"):
        raise RuntimeError("Expected an offline trip view without contact information.")
    animations = "allow" if clip else "disabled"
    if clip is None:
        # The README caption identifies the sample data. Frame stills below the
        # notice, which wraps to two lines on mobile. Leave the app untouched.
        banner = page.get_by_text(DEMO, exact=True).bounding_box()
        viewport = page.viewport_size
        if not banner or abs(banner["y"]) > 1 or banner["width"] < viewport["width"] - 1:
            raise RuntimeError("Check the mock notice and viewport before capturing.")
        top = ceil(banner["y"] + banner["height"])
        clip = dict(x=0, y=top, width=viewport["width"], height=viewport["height"] - top)
    data = page.screenshot(clip=clip, caret="hide", animations=animations)
    return Image.open(BytesIO(data)).convert("RGB")


def label_bars(context):
    """Render editorial captions separately, outside the captured app pixels."""
    font = ROOT / "node_modules/@fontsource/be-vietnam-pro/files/be-vietnam-pro-latin-600-normal.woff2"
    data = b64encode(font.read_bytes()).decode("ascii")
    page = context.new_page()
    page.set_viewport_size({"width": CROP["width"], "height": 68})
    bars = []
    for n, label in enumerate(CAPTIONS, 1):
        page.set_content(f"""
          <style>
            @font-face {{ font-family: Be; src: url(data:font/woff2;base64,{data}); }}
            body {{ margin:0; display:flex; align-items:center; height:68px; padding:0 26px;
                    background:#0f3a45; color:white; gap:18px; font:23px Be; }}
            span {{ color:#f4b740; font-size:18px; font-variant-numeric:tabular-nums }}
            small {{ margin-left:auto; color:#e1f2ec; font-size:16px }}
          </style>
          <span>0{n} / 03</span>{label}<small>Wolfari</small>
        """)
        loaded(page)
        bars.append(Image.open(BytesIO(page.screenshot())).convert("RGB"))
    page.close()
    return bars


def frame_dashboard(context, shot):
    # The shell is drawn on a separate page. The screenshot stays at native scale.
    raw = BytesIO()
    shot.save(raw, "PNG")
    data = b64encode(raw.getvalue()).decode("ascii")
    page = context.new_page()
    page.set_viewport_size({"width": shot.width + 44, "height": shot.height + 90})
    page.set_content(f"""
      <style>
        body {{ margin:0; padding:16px 20px; background:#e1f2ec; }}
        main {{ border:2px solid #e2ddd3; border-radius:22px; overflow:hidden;
                box-shadow:0 8px 18px rgba(15,58,69,.14); background:#fbfaf7; }}
        header {{ height:40px; display:flex; align-items:center; padding:0 18px; gap:8px;
                  border-bottom:1px solid #e2ddd3; }}
        i {{ width:11px; height:11px; border-radius:50%; background:#e2603f; }}
        i+i {{ background:#f4b740; }} i:last-child {{ background:#0c7560; }}
        img {{ display:block; }}
      </style>
      <main><header><i></i><i></i><i></i></header><img src="data:image/png;base64,{data}"></main>
    """)
    loaded(page)
    result = Image.open(BytesIO(page.screenshot())).convert("RGB")
    page.close()
    return result


def dashboard(page):
    page.get_by_role("button", name="Decline", exact=True).click()
    notice = page.get_by_text("Invitation declined.", exact=True)
    notice.wait_for()
    notice.wait_for(state="hidden")
    page.get_by_text("4 destinations", exact=True).first.wait_for()
    page.get_by_text("A weekend in Ninh Bình", exact=True).first.wait_for()
    page.locator('img[src*="ninhbinh-1280"]').first.wait_for()
    page.mouse.move(0, 0)
    loaded(page)
    return frame_dashboard(page.context, screenshot(page))


def itinerary(page, base):
    page.set_viewport_size({"width": 1060, "height": 1010})
    page.goto(base + TRIP + "itinerary", wait_until="domcontentloaded")
    page.get_by_role("button", name="Hide map", exact=True).click()
    rows = page.get_by_role("list", name="Destinations in order").get_by_role("listitem")
    expect(rows).to_have_count(6)
    expect(rows.nth(3)).to_contain_text("Bà Nà Hills")
    search = page.get_by_role("combobox", name="Find a destination")
    search.wait_for()
    loaded(page)
    bars = label_bars(page.context)
    frames, durations = [], []

    def take(step, ms):
        ui = screenshot(page, CROP)
        bar = bars[step - 1]
        frame = Image.new("RGB", (ui.width, ui.height + bar.height))
        frame.paste(bar)
        frame.paste(ui, (0, bar.height))
        frames.append(frame)
        durations.append(ms)

    take(1, 1100)
    search.click()
    for char in "Ngũ Hành":
        page.keyboard.insert_text(char)
        take(1, 150)
    option = page.get_by_role("option").filter(has_text=PLACE)
    expect(option).to_be_visible()
    expect(page.get_by_role("listbox")).to_have_attribute("aria-busy", "false")
    loaded(page)
    take(1, 950)
    add = option.get_by_text("Add", exact=True)
    add.hover()
    take(2, 1000)
    add.click()
    expect(rows).to_have_count(7)
    expect(rows.nth(6)).to_contain_text(PLACE)
    toast = page.get_by_text(f"{PLACE} added to the route.", exact=True)
    toast.wait_for()
    loaded(page)
    take(2, 1450)

    def handle(place):
        grip = page.get_by_role("button", name=f"Drag to reorder {place}", exact=True)
        box = grip.bounding_box()
        return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

    x, start = handle(PLACE)
    _, end = handle("Hội An Ancient Town")
    page.mouse.move(x, start)
    take(3, 650)
    page.mouse.down()
    for i in range(1, 21):
        y = start + (end - start) * (1 - cos(pi * i / 20)) / 2
        page.mouse.move(x, y)
        take(3, 80)
    page.mouse.up()
    expect(rows.nth(4)).to_contain_text(PLACE)
    expect(rows.nth(4)).to_contain_text("Not scheduled yet")
    expect(rows.nth(5)).to_contain_text("Hội An Ancient Town")
    toast.wait_for(state="hidden")
    loaded(page)
    take(3, 2900)
    return screenshot(page), frames, durations


def packing(page, base):
    page.set_viewport_size({"width": 390, "height": 867})
    page.goto(base + TRIP + "packing", wait_until="domcontentloaded")
    page.get_by_text("T-shirts", exact=True).first.wait_for()
    page.get_by_role("link", name="Packing 1 thing needs you").scroll_into_view_if_needed()
    loaded(page)
    return screenshot(page)


def capture(port, out):
    if not 1 <= port <= 65535:
        raise ValueError("Invalid Vite port")
    base = f"http://127.0.0.1:{port}"

    def offline(route):
        req = route.request
        url = urlsplit(req.url)
        if (url.scheme == "http" and url.netloc == f"127.0.0.1:{port}"
                and req.method == "GET" and not url.path.startswith("/api")):
            if url.path in FIXTURES:
                english_samples(route, url.path)
            else:
                route.continue_()
        else:
            route.abort()

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        context = browser.new_context(
            viewport={"width": 1440, "height": 915}, locale="en-US",
            timezone_id="Asia/Ho_Chi_Minh", color_scheme="light",
            reduced_motion="reduce", service_workers="block",
        )
        context.route("**/*", offline)
        context.add_init_script("localStorage.setItem('wolfari.lang', 'en')")
        page = context.new_page()
        page.clock.set_fixed_time(CLOCK)
        page.set_default_timeout(15000)
        page.goto(base + "/login", wait_until="domcontentloaded")
        dialog = page.get_by_role("dialog")
        dialog.get_by_role("button", name="Fill in", exact=True).click()
        dialog.get_by_role("button", name="Log in", exact=True).click()
        page.wait_for_url(base + "/app")
        page.get_by_text(DEMO, exact=True).wait_for()
        home = dashboard(page)
        result, frames, durations = itinerary(page, base)
        phone = packing(page, base)
        context.close()
        browser.close()

    out.mkdir(parents=True, exist_ok=True)
    for name, image in [("dashboard", home), ("itinerary", result), ("packing-mobile", phone)]:
        image.save(out / f"{name}.png", optimize=True)
    frames[0].save(out / "add-stop.gif", save_all=True, append_images=frames[1:],
                   duration=durations, loop=0, optimize=True, disposal=1)
    print(f"Captured three screens and a {sum(durations) / 1000:.2f}s route edit.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=59403, help="Local Vite mock port")
    parser.add_argument("--out", type=Path, default=DOC / "assets")
    args = parser.parse_args()
    capture(args.port, args.out)
