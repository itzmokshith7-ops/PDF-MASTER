from io import BytesIO
from zipfile import ZipFile

from playwright.sync_api import expect
from tool_support import APPENDIX, FIX, SAMPLE, ToolCase, URL


class BatchTests(ToolCase):
    def run_batch(self, expected):
        self.page.get_by_role("button", name="Run batch").click()
        expect(self.page.locator(".result-card")).to_contain_text(expected, timeout=30000)

    def archive(self):
        with ZipFile(BytesIO(self.download("Download all as ZIP"))) as archive:
            self.assertIsNone(archive.testzip())
            return {name: archive.read(name) for name in archive.namelist()}

    def test_mixed_batch_duplicate_names_and_privacy(self):
        requests = []
        self.page.context.on("request", lambda req: requests.append((req.method, req.url)))
        self.page.context.route("**/api/**", lambda r: r.abort())
        self.page.goto(URL + "/batch")
        def upload(path):
            return {"name":"same.pdf","mimeType":"application/pdf","buffer":path.read_bytes()}
        self.page.locator("input[type=file]").set_input_files([
            upload(SAMPLE),upload(FIX/"password-sample.pdf"),
            {"name":"bad.pdf","mimeType":"application/pdf","buffer":b"broken"},upload(APPENDIX)])
        self.run_batch("2 of 4 completed. 2 failed.")
        expect(self.page.locator(".batch-report li").nth(1)).to_contain_text("Failed")
        files = self.archive()
        self.assertEqual(list(files), ["01-same-rotate.pdf", "04-same-rotate.pdf"])
        for data, count in zip(files.values(), [3,1]):
            self.assertTrue(all(p.rotation == 90 for p in self.assert_pdf(data,count).pages))
        self.page.get_by_label("Preview file").select_option("1")
        self.assertEqual(self.download(),files["04-same-rotate.pdf"])
        self.assertFalse(any(m!="GET" or "/api/" in url or "same.pdf" in url for m,url in requests))
        self.page.get_by_text("Process another",exact=True).click()
        expect(self.page.locator(".source-list li")).to_have_count(0)

    def test_range_failure_retry_and_mode_change(self):
        self.open("batch-rotate",[SAMPLE,APPENDIX])
        pages=self.page.get_by_label("Pages",exact=True)
        pages.fill("9")
        self.run_batch("0 of 2 completed")
        expect(self.page.locator("a[download]")).to_have_count(0)
        pages.fill("2")
        self.run_batch("1 of 2 completed")
        self.assertEqual([p.rotation for p in self.assert_pdf(self.download(),3).pages],[0,90,0])
        self.assertEqual(len(self.archive()),1)
        self.page.get_by_label("Batch operation").select_option("batch-watermark")
        expect(self.page.locator("a[download]")).to_have_count(0)
        self.page.get_by_label("Watermark text").fill("CHECKED")
        self.run_batch("2 of 2 completed")
        for data,n in zip(self.archive().values(),[3,1]):
            self.assertTrue(all("CHECKED" in p.extract_text() for p in self.assert_pdf(data,n).pages))

    def test_number_restart_and_compression(self):
        self.open("batch-page-numbers",[FIX/"repack-sample.pdf",APPENDIX])
        self.page.get_by_label("Starting number").fill("784")
        self.run_batch("2 of 2 completed")
        for data,n in zip(self.archive().values(),[30,1]):
            self.assertIn("784",self.assert_pdf(data,n).pages[0].extract_text())
        self.page.get_by_label("Batch operation").select_option("batch-compress")
        self.run_batch("2 of 2 completed")
        for data,n,path in zip(self.archive().values(),[30,1],[FIX/"repack-sample.pdf",APPENDIX]):
            self.assert_pdf(data,n)
            self.assertLessEqual(len(data),path.stat().st_size)

    def test_cancel_retry_and_limits(self):
        self.page.set_viewport_size({"width":320,"height":700})
        self.open("batch-rotate",[SAMPLE,APPENDIX])
        self.input.set_input_files([APPENDIX]*11)
        expect(self.page.get_by_role("alert")).to_contain_text("12 file")
        expect(self.page.locator(".source-list li")).to_have_count(2)
        self.page.get_by_role("button",name="Run batch").click()
        self.page.get_by_role("button",name="Cancel",exact=True).click()
        expect(self.page.get_by_role("alert")).to_contain_text("Canceled")
        self.run_batch("2 of 2 completed")
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        self.assertEqual(len(self.archive()),2)
