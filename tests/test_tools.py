from io import BytesIO
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import expect

from browser_support import URL
from tool_support import APPENDIX, FIX, SAMPLE, ToolCase


class ToolTests(ToolCase):
    def test_merge_and_file_order(self):
        self.open("merge", [SAMPLE, APPENDIX])
        self.page.get_by_role("button", name="Move file 2 earlier").click()
        self.run_tool()
        pdf = self.assert_pdf(self.download(), 4)
        self.assertIn("Appendix", pdf.pages[0].extract_text())
        self.assertIn("Portrait page", pdf.pages[1].extract_text())
        expect(self.page.get_by_role("img", name="Preview of page 1", exact=True)).to_be_visible()
        self.page.get_by_role("button", name="Process another").click()
        expect(self.page.get_by_role("button", name="Process files")).to_be_disabled()

    def test_split_groups_and_download_archive(self):
        self.open("split")
        self.page.get_by_label("Page groups").fill("2-3;1")
        self.run_tool()
        with ZipFile(BytesIO(self.download("Download all as ZIP"))) as archive:
            self.assertIsNone(archive.testzip())
            self.assertEqual(archive.namelist(), ["part-001.pdf", "part-002.pdf"])
            first = self.assert_pdf(archive.read("part-001.pdf"), 2)
            self.assertIn("Landscape page", first.pages[0].extract_text())
            second = self.assert_pdf(archive.read("part-002.pdf"), 1)
            self.assertIn("Portrait page", second.pages[0].extract_text())

    def test_rotate_selected_page_only(self):
        self.open("rotate")
        self.page.get_by_label("Pages", exact=True).fill("2")
        self.run_tool()
        pdf = self.assert_pdf(self.download(), 3)
        self.assertEqual([p.rotation for p in pdf.pages], [0, 90, 0])

    def test_delete_pages_and_refuse_empty_document(self):
        self.open("delete")
        field = self.page.get_by_label("Pages to delete")
        field.fill("all")
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text("at least one page")
        field.fill("2,3")
        self.run_tool()
        pdf = self.assert_pdf(self.download(), 1)
        self.assertIn("Portrait page", pdf.pages[0].extract_text())

    def test_reorder_drag_and_keyboard_buttons(self):
        self.open("reorder")
        tiles = self.page.locator(".order-grid li")
        tiles.nth(2).drag_to(tiles.nth(0))
        expect(self.page.get_by_label("Page order", exact=True).first).to_have_value("3,1,2")
        self.page.get_by_role("button", name="Move page 2 earlier").click()
        self.run_tool()
        pdf = self.assert_pdf(self.download(), 3)
        self.assertFalse(pdf.pages[0].extract_text().strip())
        self.assertIn("Landscape page", pdf.pages[1].extract_text())
        self.assertIn("Portrait page", pdf.pages[2].extract_text())

    def test_watermark_and_settings_invalidate_old_result(self):
        self.open("watermark")
        self.page.get_by_label("Watermark text").fill("REVIEW COPY")
        self.page.get_by_label("Pages", exact=True).fill("1")
        self.run_tool()
        pdf = self.assert_pdf(self.download(), 3)
        self.assertIn("REVIEW COPY", pdf.pages[0].extract_text())
        self.assertNotIn("REVIEW COPY", pdf.pages[1].extract_text())
        self.page.get_by_label("Watermark text").fill("NEW")
        expect(self.page.get_by_role("link", name="Download file")).to_have_count(0)

    def test_numbers_custom_start_and_placement(self):
        self.open("page-numbers")
        self.page.get_by_label("Starting number").fill("17")
        self.page.get_by_label("Position", exact=True).select_option("Right")
        self.run_tool()
        pdf = self.assert_pdf(self.download(), 3)
        for n, page in enumerate(pdf.pages, 17):
            self.assertEqual(page.extract_text().splitlines()[-1].strip(), str(n))
            positions = []
            def collect(text, cm, tm, font, size):
                if text.strip() == str(n):
                    positions.append((tm[4], tm[5]))
            page.extract_text(visitor_text=collect)
            self.assertTrue(any(x > float(page.cropbox.width) * .7 and 0 < y < 30 for x,y in positions))

    def test_compression_savings_and_original_fallback(self):
        original = FIX / "repack-sample.pdf"
        self.open("compress", original)
        self.run_tool()
        compact = self.download()
        self.assertLess(len(compact), original.stat().st_size)
        self.assert_pdf(compact, 30)
        self.input.set_input_files({"name":"compact.pdf", "mimeType":"application/pdf", "buffer":compact})
        expect(self.page.locator(".source-list li")).to_contain_text("compact.pdf")
        self.run_tool()
        self.assertEqual(self.download(), compact)
        expect(self.page.locator(".result-card")).to_contain_text("original bytes")

    def test_pdf_images_content_dimensions_and_formats(self):
        self.open("pdf-to-images")
        self.page.get_by_label("Pages", exact=True).fill("2,1")
        self.page.get_by_label("Resolution (DPI)").select_option("72")
        self.run_tool()
        with ZipFile(BytesIO(self.download("Download all as ZIP"))) as archive:
            self.assertEqual(archive.namelist(), ["page-002.png", "page-001.png"])
            im = Image.open(BytesIO(archive.read("page-001.png"))).convert("RGB")
            self.assertEqual(im.size, (432,540))
            self.assertEqual(im.getpixel((210,350)), (114,87,186))
        self.page.get_by_label("Image format").select_option("JPEG")
        self.page.get_by_label("Pages", exact=True).fill("2")
        self.run_tool()
        im = Image.open(BytesIO(self.download()))
        self.assertEqual((im.format, im.size), ("JPEG",(600,350)))

    def test_images_to_pdf_page_order_and_dimensions(self):
        self.open("images-to-pdf", [FIX/"sample.png", FIX/"sample.jpg"])
        self.run_tool()
        doc = self.assert_pdf(self.download(), 2)
        self.assertEqual([tuple(map(float,(p.mediabox.width,p.mediabox.height))) for p in doc.pages],[(180,120),(150,225)])
        self.assertTrue(all(len(page.images) == 1 for page in doc.pages))

    def test_directory_metadata_and_mobile(self):
        page = self.page
        page.set_viewport_size({"width":320,"height":700})
        page.goto(URL + "/tools")
        expect(page.locator(".tool-group .home-card")).to_have_count(110)
        page.get_by_role("searchbox").fill("watermark")
        expect(page.locator(".tool-group .home-card")).to_have_count(2)
        expect(page.locator('a[href="/tools/batch-watermark"]')).to_be_visible()
        page.locator('a[href="/tools/watermark"]').click()
        expect(page.get_by_role("heading", name="Add a watermark")).to_be_visible()
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))

    def test_local_processing_and_failed_inputs(self):
        page = self.page
        page.context.route("**/api/**", lambda route: route.abort())
        requests = []
        page.context.on("request", lambda request: requests.append((request.method, request.url)))
        self.open("rotate")
        self.run_tool()
        self.assert_pdf(self.download(), 3)
        self.assertFalse(any(method != "GET" or "/api/" in url or "preview-sample.pdf" in url for method,url in requests))
        self.input.set_input_files(FIX/"password-sample.pdf")
        expect(page.get_by_role("alert")).to_contain_text("unencrypted")
        self.input.set_input_files({"name":"fake.pdf", "mimeType":"application/pdf", "buffer":b"just text"})
        expect(page.get_by_role("alert")).to_contain_text("no PDF header")

    def test_cancel_and_retry(self):
        page = self.page
        self.open("pdf-to-images")
        page.get_by_label("Pages", exact=True).fill("1")
        # Hold the image encoder long enough to exercise cancel through the UI.
        page.evaluate("""() => { window.originalEncoder = HTMLCanvasElement.prototype.toBlob;
            HTMLCanvasElement.prototype.toBlob = function (...args) {
                setTimeout(() => window.originalEncoder.apply(this, args), 500)
            } }""")
        page.get_by_role("button", name="Process files").click()
        page.get_by_role("button", name="Cancel", exact=True).click()
        expect(page.get_by_role("alert")).to_contain_text("Canceled")
        expect(page.get_by_role("link", name="Download file")).to_have_count(0)
        page.evaluate("() => { HTMLCanvasElement.prototype.toBlob = window.originalEncoder }")
        self.run_tool()
        self.assertEqual(Image.open(BytesIO(self.download())).size,(864,1080))

    def test_number_position_after_rotation(self):
        self.open("rotate", APPENDIX)
        self.run_tool()
        rotated = self.download()
        self.open("page-numbers", {"name":"rotated.pdf","mimeType":"application/pdf","buffer":rotated})
        self.page.get_by_label("Position", exact=True).select_option("Left")
        self.run_tool()
        pdf = self.assert_pdf(self.download(),1)
        item = pdf.pages[0]
        self.assertEqual(item.rotation, 90)
        positions = []
        def collect(text, cm, tm, font, size):
            if text.strip() == "1":
                # 90-degree rotation maps PDF coordinates to visible (y, width-x).
                positions.append((tm[5],float(item.cropbox.width)-tm[4]))
        item.extract_text(visitor_text=collect)
        self.assertTrue(any(0 < x < 30 and 0 < y < 30 for x,y in positions))
