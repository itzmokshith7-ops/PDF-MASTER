from io import BytesIO
from zipfile import ZipFile

from playwright.sync_api import expect
from tool_support import APPENDIX, FIX, SAMPLE, ToolCase, URL


class WorkflowTests(ToolCase):
    def button(self, name):
        return self.page.get_by_role("button", name=name, exact=True)

    def add(self, operation):
        self.page.get_by_label("Next operation").select_option(operation)
        self.button("Add step").click()

    def run_flow(self, expected):
        self.button("Run workflow").click()
        expect(self.page.locator(".result-card")).to_contain_text(expected, timeout=60000)

    def test_order_changes_numbering_and_invalidates_result(self):
        self.open("workflows", SAMPLE)
        self.page.get_by_label("Starting number").fill("851")
        self.add("extract")
        self.page.get_by_label("Pages to extract").fill("2")
        self.run_flow("1 of 1 completed")
        doc = self.assert_pdf(self.download(), 1)
        self.assertIn("852", doc.pages[0].extract_text())
        self.button("Move step 3 up").click()
        expect(self.page.locator("a[download]")).to_have_count(0)
        self.run_flow("1 of 1 completed")
        page = self.assert_pdf(self.download(), 1).pages[0]
        self.assertIn("851", page.extract_text())
        self.assertIn("Landscape", page.extract_text())

    def test_ocr_compress_watermark_local(self):
        requests = []
        self.page.context.on("request", lambda r: requests.append((r.method,r.url)))
        self.page.context.route("**/api/**", lambda r:r.abort())
        self.open("workflows", FIX / "invoice-scan.pdf")
        self.button("Remove step 2").click()
        self.add("searchable-pdf")
        self.button("Move step 2 up").click()
        self.add("watermark")
        self.page.get_by_label("Watermark text").fill("VERIFIED")
        self.run_flow("1 of 1 completed")
        doc = self.assert_pdf(self.download(), 2)
        for page, expected in zip(doc.pages, ["4827","7319"]):
            text = page.extract_text()
            self.assertIn(expected, text)
            self.assertIn("VERIFIED", text)
        self.assertFalse(any(method!="GET" or "/api/" in url or "invoice-scan" in url for method,url in requests))

    def test_template_persistence_and_duplicate_steps(self):
        self.page.set_viewport_size({"width":320,"height":750})
        self.page.goto(URL + "/workflows")
        self.page.locator("input[type=file]").set_input_files(APPENDIX)
        self.add("rotate")
        self.add("rotate")
        self.page.get_by_label("Clockwise rotation").last.select_option("180")
        self.page.get_by_label("Template name").fill("Quarter turn")
        self.button("Save template").click()
        expect(self.page.locator(".workflow [role=status]")).to_contain_text("Saved")
        saved = self.page.evaluate("localStorage.getItem('pdf-master.workflows.v1')")
        self.assertNotIn("appendix.pdf", saved)
        self.page.reload()
        expect(self.page.locator(".source-list li")).to_have_count(0)
        self.page.get_by_label("Saved templates").select_option("Quarter turn")
        self.button("Load template").click()
        self.page.locator("input[type=file]").set_input_files(APPENDIX)
        self.run_flow("1 of 1 completed")
        self.assertEqual(self.assert_pdf(self.download(),1).pages[0].rotation,270)
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        self.page.once("dialog",lambda dialog:dialog.accept())
        self.button("Delete template").click()
        self.page.reload()
        expect(self.button("Save template")).to_be_visible()
        expect(self.page.get_by_label("Saved templates")).to_have_count(0)

    def test_mixed_files_retry_and_cancel(self):
        self.open("workflows",[APPENDIX,SAMPLE,FIX/"lab-guide.pdf"])
        self.add("extract")
        self.page.get_by_label("Pages to extract").fill("2")
        self.run_flow("2 of 3 completed")
        expect(self.page.locator(".batch-report li").first).to_contain_text("Step 3/3")
        with ZipFile(BytesIO(self.download("Download all as ZIP"))) as archive:
            self.assertEqual(len(archive.namelist()),2)
            for name in archive.namelist():
                self.assert_pdf(archive.read(name),1)
        self.page.get_by_label("Pages to extract").fill("1")
        self.button("Run workflow").click()
        self.button("Cancel").click()
        expect(self.page.get_by_role("alert")).to_contain_text("Canceled")
        self.run_flow("3 of 3 completed")
        self.button("Process another").click()
        expect(self.page.locator(".flow-step")).to_have_count(3)
        expect(self.page.locator(".source-list li")).to_have_count(0)

    def test_blocked_storage_limits_and_validation(self):
        self.page.add_init_script("Storage.prototype.setItem=()=>{throw new Error('blocked')}")
        self.open("workflows",APPENDIX)
        self.page.get_by_label("Template name").fill("Offline")
        self.button("Save template").click()
        expect(self.page.locator(".workflow [role=status]")).to_contain_text("unavailable")
        self.page.get_by_label("Starting number").fill("0")
        self.button("Run workflow").click()
        expect(self.page.locator(".tool-error")).to_contain_text("Step 2")
        self.page.get_by_label("Starting number").fill("1")
        self.run_flow("1 of 1 completed")
        for _ in range(6):
            self.add("reverse")
        expect(self.button("Add step")).to_be_disabled()
