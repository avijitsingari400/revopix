"""Browser test. Start run_stub_server.py on :8010 first, then: python tests/e2e.py"""
import io
import sys
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from skimage import data

URL = "http://127.0.0.1:8010"
out = Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp())
out.mkdir(exist_ok=True)
photo = out / "portrait.png"
Image.fromarray(data.astronaut()).save(photo)


def run(p, name, **ctx_args):
    browser = p.chromium.launch()
    ctx = browser.new_context(accept_downloads=True, **ctx_args)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))

    def overflow():
        return page.evaluate("document.documentElement.scrollWidth - window.innerWidth")

    page.goto(URL)
    expect(page.get_by_role("heading", name="Transform Your Photos with AI")).to_be_visible()
    expect(page.get_by_text("Studio", exact=True).first).to_be_attached()
    page.screenshot(path=out / f"{name}-home.png")
    page.get_by_test_id("file-input").set_input_files(photo)
    expect(page.get_by_text("512 × 512 px")).to_be_visible()
    page.get_by_role("button", name="Generate AI Designs").click()
    expect(page.get_by_text("4 of 4 ready")).to_be_visible(timeout=30000)
    page.locator("#results").screenshot(path=out / f"{name}-gallery.png")
    assert overflow() <= 0, "horizontal overflow"

    cards = page.locator("#results li")
    cards.first.get_by_role("button", name="Preview").click()
    expect(page.get_by_role("dialog")).to_be_visible()
    page.get_by_role("button", name="Compare with original").click()
    page.get_by_label("Before and after position").first.fill("30")
    page.get_by_role("button", name="Close", exact=True).click()

    cards.first.get_by_role("button", name="Regenerate").click()
    expect(page.get_by_text("4 of 4 ready")).to_be_visible(timeout=30000)

    for fmt, pil in (("jpg", "JPEG"), ("png", "PNG")):
        page.get_by_label("Download as").select_option(fmt)
        with page.expect_download() as d:
            cards.first.get_by_role("link").click()
        assert Image.open(d.value.path()).format == pil

    # manual editor: every change must show up in the exported file
    cards.first.get_by_role("button", name="Edit").click()
    editor = page.get_by_role("dialog", name="Photo editor")
    canvas = editor.locator("canvas")
    expect(editor.get_by_role("button", name="PNG", exact=False).last).to_be_enabled()

    def export():
        with page.expect_download() as d:
            editor.get_by_role("button", name="png", exact=True).click()
        return Image.open(io.BytesIO(Path(d.value.path()).read_bytes())).convert("RGB")

    base = export()
    assert base.size == (512, 512)
    editor.get_by_label("Exposure").fill("60")
    editor.get_by_label("Sharpness").fill("40")
    bright = export()
    assert sum(bright.resize((1, 1)).getpixel((0, 0))) > sum(base.resize((1, 1)).getpixel((0, 0))) + 30
    editor.get_by_role("button", name="Transform").click()
    editor.get_by_role("button", name="Free crop").click()
    editor.get_by_role("button", name="16:9").click()
    editor.get_by_role("button", name="Apply crop").click()
    cropped = export()
    assert abs(cropped.width / cropped.height - 16 / 9) < 0.02, cropped.size
    editor.get_by_role("button", name="Rotate right").click()
    editor.get_by_label("Resize: width in pixels").fill("300")
    editor.get_by_label("Resize: width in pixels").press("Enter")
    assert export().width == 300
    editor.get_by_role("button", name="Undo").click()
    editor.get_by_role("button", name="Background").click()
    editor.get_by_role("button", name="color").click()
    page.wait_for_timeout(1500)
    colored = export()
    px = colored.getpixel((colored.width - 4, 4))
    assert max(abs(a - b) for a, b in zip(px, export().getpixel((colored.width - 4, 4)))) < 3
    editor.get_by_role("button", name="Layers").click()
    editor.get_by_role("button", name="Add text").click()
    editor.get_by_label("Layer text").fill("RevoPix test")
    editor.get_by_role("button", name="Add sticker ✨").click()
    page.screenshot(path=out / f"{name}-editor.png")
    editor.get_by_role("button", name="Save").click()
    expect(editor.get_by_text("Saved to your gallery.")).to_be_visible()
    editor.get_by_role("button", name="Close editor").click()
    expect(page.get_by_text("5 of 5 ready")).to_be_visible()
    assert overflow() <= 0

    # removing the photo deletes it server-side
    src = page.get_by_alt_text("Your original photograph").get_attribute("src")
    page.get_by_role("button", name="Remove").click()
    page.wait_for_timeout(500)
    assert page.request.get(URL + src).status == 404
    browser.close()
    assert not errors, errors
    print(name, "passed")


with sync_playwright() as p:
    run(p, "desktop", viewport={"width": 1366, "height": 850})
    device = p.devices["Pixel 7"]
    run(p, "android", **{k: v for k, v in device.items() if k != "default_browser_type"})
    run(p, "narrow", viewport={"width": 320, "height": 700}, has_touch=True)
