from io import BytesIO
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

from playwright.sync_api import expect

from browser_support import URL
from tool_support import FIX, ToolCase


class ConversionTests(ToolCase):
    def test_docx_xlsx_pptx_to_pdf_locally(self):
        requests = []
        self.page.context.on("request", lambda req: requests.append((req.method, req.url)))
        self.page.context.route("**/api/**", lambda route: route.abort())
        for filename, expected in [
            ("meeting-notes.docx", ["Project notes", "Final review"]),
            ("budget.xlsx", ["Desk"]),
            ("review-slides.pptx", ["Opening slide", "Second slide"]),
        ]:
            with self.subTest(filename=filename):
                self.open("office-to-pdf", FIX / filename)
                self.run_tool(timeout=120000)
                pdf = self.assert_pdf(self.download(), len(expected))
                for page, text in zip(pdf.pages, expected):
                    self.assertIn(text, page.extract_text())
                expect(self.page.get_by_role("img", name="Preview of page 1", exact=True)).to_be_visible()
        self.assertFalse(any("/api/" in url or method != "GET" or
                             (urlsplit(url).scheme != "blob" and urlsplit(url).hostname != "127.0.0.1")
                             for method, url in requests))

    def test_text_page_order_and_image_only_page(self):
        self.open("pdf-to-text")
        pages = self.page.get_by_label("Pages", exact=True)
        pages.fill("2,3,1")
        self.run_tool()
        text = self.download().decode("utf-8").split("\f")
        self.assertEqual(len(text), 3)
        self.assertIn("Landscape page", text[0])
        self.assertEqual(text[1].strip(), "")
        self.assertIn("Portrait page", text[2])
        expect(self.page.get_by_label("Extracted text preview")).to_contain_text("Landscape page")
        expect(self.page.locator(".result-card")).to_contain_text("1 selected page")
        pages.fill("3")
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text("need OCR")
        expect(self.page.get_by_role("link", name="Download file")).to_have_count(0)
        pages.fill("1")
        self.run_tool()

    def test_word_contains_editable_text_and_opens_in_office_engine(self):
        self.open("pdf-to-word")
        self.page.get_by_label("Pages", exact=True).fill("2,1")
        self.run_tool()
        data = self.download()
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        with ZipFile(BytesIO(data)) as archive:
            self.assertIsNone(archive.testzip())
            doc = ET.fromstring(archive.read("word/document.xml"))
            text = "\n".join(n.text or "" for n in doc.findall(".//w:t", ns))
            self.assertLess(text.index("Landscape page"), text.index("Portrait page"))
            self.assertEqual(len(doc.findall(".//w:pageBreakBefore", ns)), 1)
        self.open("office-to-pdf", {"name":"editable.docx", "mimeType":"application/octet-stream", "buffer":data})
        self.run_tool(timeout=120000)
        pdf = self.assert_pdf(self.download(), 2)
        self.assertIn("Landscape page", pdf.pages[0].extract_text())
        self.assertIn("Portrait page", pdf.pages[1].extract_text())

    def test_office_validation_and_retry(self):
        self.page.goto(URL + "/tools/office-to-pdf")
        field = self.page.locator('input[type=file]')
        def choose(data, expected):
            field.set_input_files({"name":"wrong.docx", "mimeType":"application/octet-stream", "buffer":data})
            expect(self.page.get_by_role("alert")).to_contain_text(expected)
        choose(b"ordinary text", "ZIP header")
        choose((FIX / "budget.xlsx").read_bytes(), "do not match")
        buf = BytesIO()
        with ZipFile(buf, "w", ZIP_DEFLATED) as archive:
            archive.writestr("word/document.xml", b"A" * (21 * 1024 * 1024))
        choose(buf.getvalue(), "expanded Office package")
        with ZipFile(buf := BytesIO(), "w") as archive:
            archive.writestr("word/vbaProject.bin", b"test marker")
        choose(buf.getvalue(), "without macros")
        field.set_input_files(FIX / "meeting-notes.docx")
        expect(self.page.locator(".source-list li")).to_contain_text("meeting-notes.docx")
        expect(self.page.get_by_role("button", name="Process files")).to_be_enabled()

    def test_office_cancel_then_run_again(self):
        self.open("office-to-pdf", FIX / "budget.xlsx")
        self.page.get_by_role("button", name="Process files").click()
        self.page.get_by_role("button", name="Cancel", exact=True).click()
        expect(self.page.get_by_role("alert")).to_contain_text("Canceled")
        expect(self.page.get_by_role("link", name="Download file")).to_have_count(0)
        self.run_tool(timeout=120000)
        self.assert_pdf(self.download(), 1)

    def test_stalled_office_worker_is_replaced(self):
        # Simulate a worker that accepts the workbook but never finishes its
        # import. Shorten only the inactivity timer in this browser context.
        self.page.add_init_script("""(() => {
          const NativeWorker = window.Worker;
          const setTimer = window.setTimeout.bind(window);
          window.setTimeout = (fn, delay, ...rest) =>
            setTimer(fn, delay === 35000 ? 150 : delay, ...rest);
          window.officeStarts = 0;
          window.Worker = class extends NativeWorker {
            constructor(url, options) {
              super(url, options);
              if (String(url).endsWith('/office-engine/office-worker.js')) {
                window.officeStarts++;
                if (window.officeStarts === 1) {
                  const send = this.postMessage.bind(this);
                  this.postMessage = (msg, ...rest) => {
                    if (msg.type !== 'convert') send(msg, ...rest);
                  };
                }
              }
            }
          };
        })()""")
        self.open("office-to-pdf", FIX / "budget.xlsx")
        self.run_tool(timeout=120000)
        self.assertEqual(self.page.evaluate("window.officeStarts"), 2)
        self.assertIn("Desk", self.assert_pdf(self.download(), 1).pages[0].extract_text())
