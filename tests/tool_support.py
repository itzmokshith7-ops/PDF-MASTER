import re
from io import BytesIO
from pathlib import Path

from playwright.sync_api import expect
from pypdf import PdfReader

from browser_support import BrowserCase, URL

FIX = Path(__file__).parent / "fixtures"
SAMPLE = FIX / "preview-sample.pdf"
APPENDIX = FIX / "appendix.pdf"


class ToolCase(BrowserCase):
    def open(self, tool, files=SAMPLE):
        self.page.goto(URL + "/tools/" + tool)
        self.input = self.page.locator('input[type=file]')
        self.input.set_input_files(files)
        expect(self.page.locator(".source-list li").first).to_be_visible(timeout=20000)

    def run_tool(self, timeout=30000):
        self.page.get_by_role("button", name="Process files").click()
        # Fail promptly if processing reports an error.
        self.page.locator(".result-card, .tool-error").first.wait_for(timeout=timeout)
        expect(self.page.locator(".tool-error")).to_have_count(0)
        expect(self.page.get_by_role("heading", name="Result", exact=True)).to_be_visible()

    def download(self, label="Download file"):
        link = self.page.get_by_role("link", name=label, exact=True)
        expect(link).to_have_attribute("href", re.compile(r"^blob:"))
        with self.page.expect_download() as pending:
            link.click()
        return pending.value.path().read_bytes()

    def assert_pdf(self, data, count):
        reader = PdfReader(BytesIO(data), strict=True)
        self.assertEqual(len(reader.pages), count)
        return reader
