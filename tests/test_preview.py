import base64
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect

from browser_support import BrowserCase, URL

FIXTURES = Path(__file__).parent / "fixtures"
SAMPLE = FIXTURES / "preview-sample.pdf"
PASSWORD = FIXTURES / "password-sample.pdf"


class PreviewTests(BrowserCase):
    def setUp(self):
        super().setUp()
        self.page.goto(URL + "/preview")
        self.input = self.page.locator('input[type=file]')
        self.region = self.page.get_by_role("region", name="PDF file drop area")

    def rendered(self, number):
        image = self.page.get_by_role("img", name=f"Preview of page {number}", exact=True)
        expect(image).to_be_visible(timeout=15000)
        return image

    def drop(self, file_expression, data=None):
        files = self.page.evaluate_handle(
            "(data) => { const dt = new DataTransfer();"
            + file_expression + "; return dt }", data
        )
        self.region.dispatch_event("drop", {"dataTransfer": files})
        files.dispose()

    def test_home_dashboard_and_picker(self):
        page = self.page
        for path in ["", "/dashboard"]:
            page.goto(URL + path)
            page.get_by_role("link", name="Preview a PDF").click()
            expect(page).to_have_url(URL + "/preview")
        with page.expect_file_chooser() as chooser:
            page.get_by_role("button", name="Choose PDF").click()
        chooser.value.set_files(SAMPLE)
        self.rendered(1)
        expect(page.get_by_role("heading", name=SAMPLE.name)).to_be_visible()

    def test_real_pages_navigation_text_and_zoom(self):
        self.input.set_input_files(SAMPLE)
        first = self.rendered(1)
        # The sample has a solid violet block in its lower half.
        pixel = first.evaluate("""c => [...c.getContext('2d').getImageData(
            Math.floor(c.width * .5), Math.floor(c.height * .65), 1, 1).data]""")
        self.assertLess(pixel[1], pixel[2] - 40)
        expect(self.page.get_by_role("button", name="Previous page")).to_be_disabled()
        self.page.get_by_text("Page text", exact=True).click()
        expect(self.page.locator(".page-text p")).to_contain_text("Portrait page")
        self.page.get_by_role("button", name="Next page").click()
        second = self.rendered(2)
        self.assertTrue(second.evaluate("c => c.width > c.height"))
        expect(self.page.locator(".page-text p")).to_contain_text("Landscape page")
        size = second.evaluate("c => c.width")
        self.page.get_by_label("Zoom").select_option("0.75")
        expect(self.page.locator("canvas")).to_have_js_property("width", 600)
        self.assertNotEqual(size, 600)
        self.page.get_by_label("Go to page").select_option("3")
        self.rendered(3)
        expect(self.page.get_by_role("button", name="Next page")).to_be_disabled()
        expect(self.page.locator(".page-text p")).to_have_text("No embedded text on this page.")
        self.page.get_by_role("button", name="Previous page").click()
        self.rendered(2)

    def test_password_retry_and_close(self):
        self.input.set_input_files(PASSWORD)
        password = self.page.get_by_label("Document password")
        password.fill("incorrect")
        self.page.get_by_role("button", name="Open PDF", exact=True).click()
        expect(self.page.get_by_text("That password did not open the document. Try again.")).to_be_visible()
        password.fill("preview-demo")
        self.page.get_by_role("button", name="Open PDF", exact=True).click()
        self.rendered(1)
        self.page.get_by_role("button", name="Close PDF").click()
        expect(self.page.get_by_role("button", name="Choose PDF")).to_be_visible()
        expect(self.page.locator("canvas")).to_have_count(0)

    def test_invalid_empty_corrupt_and_recovery(self):
        for body, expected in [(b"", "empty"), (b"plain text", "no PDF header"),
                               (b"%PDF-1.7\nunfinished", "could not be opened")]:
            self.input.set_input_files({"name":"renamed.pdf","mimeType":"application/pdf","buffer":body})
            expect(self.page.get_by_role("alert")).to_contain_text(expected)
        # Drag-and-drop should accept real bytes even if Windows supplies no PDF MIME type.
        self.drop("dt.items.add(new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], 'valid.bin', {type:'application/octet-stream'}))",
                  base64.b64encode(SAMPLE.read_bytes()).decode())
        self.rendered(1)

    def test_limits_and_multiple_files(self):
        self.drop("dt.items.add(new File([new Uint8Array(30 * 1024 * 1024 + 1)], 'large.pdf'))")
        expect(self.page.get_by_role("alert")).to_contain_text("30 MiB")
        self.input.set_input_files(FIXTURES / "over-page-limit.pdf")
        expect(self.page.get_by_role("alert")).to_contain_text("500-page")
        self.input.set_input_files(SAMPLE)
        self.rendered(1)
        self.drop("for (const name of ['a.pdf','b.pdf']) dt.items.add(new File(['%PDF-1.7'],name))")
        expect(self.page.get_by_role("alert")).to_contain_text("one PDF at a time")
        self.rendered(1)

    def test_replacement_while_locked_and_reload(self):
        page = self.page
        self.input.set_input_files(PASSWORD)
        expect(page.get_by_label("Document password")).to_be_visible()
        with page.expect_file_chooser() as chooser:
            page.get_by_role("button", name="Replace PDF").click()
        chooser.value.set_files(SAMPLE)
        self.rendered(1)
        expect(page.get_by_label("Document password")).to_have_count(0)
        page.reload()
        expect(page.get_by_role("button", name="Choose PDF")).to_be_visible()
        expect(page.get_by_role("heading", name=SAMPLE.name)).to_have_count(0)

    def test_drop_with_api_off_and_no_document_transfer(self):
        page = self.page
        requests = []
        page.context.on("request", lambda request: requests.append((request.method, request.url)))
        page.context.route("**/api/**", lambda route: route.abort())
        page.goto(URL + "/preview")
        self.drop("dt.items.add(new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], 'private-marker.pdf', {type:'application/pdf'}))",
                  base64.b64encode(SAMPLE.read_bytes()).decode())
        self.rendered(1)
        page.get_by_label("Go to page").select_option("3")
        self.rendered(3)
        self.assertTrue(requests)
        for method, url in requests:
            self.assertEqual(method, "GET")
            self.assertEqual(urlsplit(url).netloc, "127.0.0.1:5173")
            self.assertNotIn("/api/", url)
            self.assertNotIn("private-marker", url)
        self.assertEqual(page.evaluate("localStorage.length + sessionStorage.length"), 0)

    def test_mobile_document_fits(self):
        page = self.page
        page.set_viewport_size({"width":320,"height":700})
        self.input.set_input_files(SAMPLE)
        self.rendered(1)
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        page.get_by_label("Zoom").select_option("1.5")
        expect(page.locator("canvas")).to_have_js_property("width", 864)
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
