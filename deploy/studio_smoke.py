"""Exercise the editor with synthetic pages only."""
import io
import os
import sys
from playwright.sync_api import sync_playwright
from pypdf import PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject, DictionaryObject

base = sys.argv[1].rstrip("/")
writer = PdfWriter()
font = DictionaryObject({NameObject("/Type"): NameObject("/Font"),
                         NameObject("/Subtype"): NameObject("/Type1"),
                         NameObject("/BaseFont"): NameObject("/Helvetica")})
for level in (0, .35, .7):
    page = writer.add_blank_page(300, 400)
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})})
    stream = DecodedStreamObject()
    stream.set_data(f"{level} g 0 0 300 400 re f 1 g BT /F1 12 Tf 30 355 Td (SAMPLE) Tj ET".encode())
    page[NameObject("/Contents")] = writer._add_object(stream)
buf = io.BytesIO()
writer.write(buf)
assert "SAMPLE" in PdfReader(io.BytesIO(buf.getvalue())).pages[0].extract_text()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
    tab = browser.new_page(viewport={"width": 1250, "height": 1600})
    tab.set_default_timeout(12000)
    tab.on("pageerror", lambda e: print(e))
    for name in "studio sign crop gray grid booklet resize mono flatten redact".split():
        tab.goto(base + ("/editor" if name == "studio" else "/tools/" + name))
        if name == "studio":
            tab.get_by_text("Draw & annotate", exact=True).click()
        tab.locator(".studio-open input").set_input_files(
            {"name": "generated.pdf", "mimeType": "application/pdf", "buffer": buf.getvalue()})
        canvas = tab.locator(".studio canvas")
        canvas.scroll_into_view_if_needed()
        if name == "studio":
            tab.get_by_placeholder("Type your text").fill("Example")
            canvas.click()
        if name in ("sign", "crop", "redact"):
            box = canvas.bounding_box()
            tab.mouse.move(box["x"] + box["width"] * .04, box["y"] + box["height"] * .04)
            tab.mouse.down()
            tab.mouse.move(box["x"] + box["width"] * .55, box["y"] + box["height"] * .45, steps=8)
            tab.mouse.up()
        with tab.expect_download() as download:
            tab.get_by_text("Download PDF", exact=True).click()
        pages = PdfReader(download.value.path()).pages
        assert len(pages) == (2 if name in ("grid", "booklet") else 3)
        if name == "crop":
            assert pages[0].mediabox.width < 300
        if name in ("studio", "sign"):
            assert "SAMPLE" in pages[0].extract_text() and len(pages[0].images) == 1
        if name == "booklet":
            levels = [round(i.image.convert("L").getpixel((50, 50))) for p in pages for i in p.images]
            assert len(levels) == 3 and levels[0] < levels[1] < levels[2]
        if name == "redact":
            assert all(not p.extract_text() and len(p.images) == 1 for p in pages)
        print(name, "OK", flush=True)
    browser.close()
