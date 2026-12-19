from io import BytesIO
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import expect
from pypdf import PdfReader, PdfWriter

from tool_support import FIX, ToolCase


class OcrImageTests(ToolCase):
    def test_recognize_image_private(self):
        requests = []
        def local_only(route):
            url = urlsplit(route.request.url)
            requests.append((route.request.method, url.hostname, url.path))
            if url.hostname == "127.0.0.1" and "/api/" not in url.path:
                route.continue_()
            else:
                route.abort()
        self.page.context.route("http*/**", local_only)
        self.open("ocr-image-text", FIX / "invoice-scan.png")
        self.run_tool()
        self.assertIn("Library invoice 4827", self.download().decode())
        expect(self.page.locator(".text-result")).to_contain_text("Payment received")
        self.assertTrue(all(m == "GET" and h == "127.0.0.1" and "/api/" not in p for m,h,p in requests))
        self.assertTrue(any(p.endswith("/eng.traineddata.gz") for _,_,p in requests))

    def test_pdf_ocr_order_and_bounds(self):
        self.open("ocr-pdf-text", FIX / "invoice-scan.pdf")
        self.page.get_by_label("Pages to recognize").fill("3")
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text("between 1 and 2")
        self.page.get_by_label("Pages to recognize").fill("2,1")
        self.run_tool()
        first, second = self.download().decode().split("\f")
        self.assertIn("7319", first)
        self.assertIn("4827", second)

    def test_searchable_pdf_roundtrip_and_selection(self):
        self.open("searchable-pdf", FIX / "invoice-scan.pdf")
        self.page.get_by_label("Pages to recognize").fill("2")
        self.run_tool()
        data = self.download()
        doc = self.assert_pdf(data, 2)
        self.assertFalse(doc.pages[0].extract_text().strip())
        self.assertIn("7319", doc.pages[1].extract_text())
        self.assertEqual(len(doc.pages[1].images), 1)
        self.open("searchable-pdf", {"name":"again.pdf", "mimeType":"application/pdf", "buffer":data})
        self.page.get_by_label("Pages to recognize").fill("2")
        self.run_tool()
        expect(self.page.locator(".result-card")).to_contain_text("Already had text: 1")
        self.assertEqual(self.download(), data)

    def test_cancel_then_retry_and_blank_scan(self):
        self.open("ocr-image-text", FIX / "invoice-scan.png")
        self.page.get_by_role("button", name="Process files").click()
        self.page.get_by_role("button", name="Cancel", exact=True).click()
        expect(self.page.get_by_role("alert")).to_contain_text("Canceled")
        self.run_tool()
        self.assertIn("4827", self.download().decode())
        blank = BytesIO()
        Image.new("RGB", (300, 300), "white").save(blank, "PNG")
        self.open("ocr-image-text", {"name":"blank.png","mimeType":"image/png","buffer":blank.getvalue()})
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text("No printed English", timeout=30000)

    def test_selected_page_limit(self):
        page = PdfReader(FIX / "invoice-scan.pdf").pages[0]
        doc = PdfWriter()
        for _ in range(13):
            doc.add_page(page)
        out = BytesIO()
        doc.write(out)
        self.open("ocr-pdf-text", {"name":"pages.pdf","mimeType":"application/pdf","buffer":out.getvalue()})
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text("up to 12")

    def test_image_crop_resize_rotation_and_alpha(self):
        pixels = Image.new("RGBA",(100,60), (0,0,0,0))
        pixels.paste((255,0,0,255),(0,0,50,30))
        stream = BytesIO()
        pixels.save(stream,"PNG")
        image = {"name":"blocks.png","mimeType":"image/png","buffer":stream.getvalue()}
        self.open("crop-image", image)
        self.page.get_by_label("Left (%)").fill("80")
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text("outside")
        self.page.get_by_label("Left (%)").fill("0")
        self.run_tool()
        cropped = Image.open(BytesIO(self.download())).convert("RGBA")
        self.assertEqual(cropped.size,(50,30))
        self.assertEqual(cropped.getpixel((25,15)),(255,0,0,255))
        self.open("resize-image", image)
        self.page.get_by_label("Output width").fill("200")
        self.page.get_by_label("Output format").select_option("JPEG")
        self.run_tool()
        resized = Image.open(BytesIO(self.download()))
        self.assertEqual((resized.format,resized.size),("JPEG",(200,120)))
        self.assertEqual(resized.getpixel((150,100)),(255,255,255))
        self.open("rotate-image", image)
        self.run_tool()
        rotated = Image.open(BytesIO(self.download())).convert("RGBA")
        self.assertEqual(rotated.size,(60,100))
        self.assertEqual(rotated.getpixel((45,25)),(255,0,0,255))
        self.assertEqual(rotated.getpixel((15,75))[3],0)
