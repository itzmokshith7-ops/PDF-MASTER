import json
from io import BytesIO

from playwright.sync_api import expect
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject

from browser_support import URL
from tool_support import FIX, SAMPLE, ToolCase


class EditSecurityTests(ToolCase):
    def test_protect_unlock_roundtrip_and_privacy(self):
        password = "Study pass 73-é!"
        calls = []
        logs = []
        self.page.context.on("request", lambda r: calls.append((r.method, r.url)))
        self.page.on("console", lambda msg: logs.append(msg.text))
        self.page.context.route("**/api/**", lambda route: route.abort())
        self.open("protect")
        field = self.page.get_by_label("New opening password")
        confirm = self.page.get_by_label("Confirm opening password")
        expect(field).to_have_attribute("type", "password")
        field.fill(password)
        confirm.fill("different")
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text("do not match")
        confirm.fill(password)
        self.run_tool()
        first = self.download()
        reader = PdfReader(BytesIO(first), strict=True)
        self.assertTrue(reader.is_encrypted)
        encryption = reader.trailer["/Encrypt"]
        self.assertEqual((encryption["/V"], encryption["/R"], encryption["/Length"]), (5, 6, 256))
        self.assertEqual(encryption["/CF"]["/StdCF"]["/CFM"], "/AESV3")
        self.assertFalse(reader.decrypt("incorrect"))
        self.assertTrue(reader.decrypt(password))
        self.assertEqual(len(reader.pages), 3)
        expect(field).to_have_value("")
        self.page.get_by_label("Document password").fill(password)
        self.page.get_by_role("button", name="Open PDF", exact=True).click()
        expect(self.page.get_by_role("img", name="Preview of page 1", exact=True)).to_be_visible()
        # Two encryptions of the same input and password must use fresh randomness.
        field.fill(password)
        confirm.fill(password)
        self.run_tool()
        second = PdfReader(BytesIO(self.download()))
        self.assertNotEqual(encryption["/U"].original_bytes, second.trailer["/Encrypt"]["/U"].original_bytes)
        self.open("unlock", {"name":"encrypted.pdf","mimeType":"application/pdf","buffer":first})
        existing = self.page.get_by_label("Existing PDF password")
        existing.fill("wrong")
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text("did not open")
        existing.fill(password)
        self.run_tool()
        unlocked = self.assert_pdf(self.download(), 3)
        self.assertFalse(unlocked.is_encrypted)
        self.assertIn("Landscape page", unlocked.pages[1].extract_text())
        self.assertEqual(unlocked.pages[2].mediabox, reader.pages[2].mediabox)
        self.assertTrue(all(method == "GET" and "/api/" not in url and password not in url for method,url in calls))
        self.assertFalse(any(password in line for line in logs))

    def test_existing_protected_sample_and_plain_rejection(self):
        self.open("unlock", FIX / "password-sample.pdf")
        self.page.get_by_label("Existing PDF password").fill("preview-demo")
        self.run_tool()
        self.assertFalse(self.assert_pdf(self.download(), 3).is_encrypted)
        self.page.get_by_role("button", name="Process another").click()
        self.input.set_input_files(SAMPLE)
        expect(self.page.get_by_role("alert")).to_contain_text("already unencrypted")

    def test_metadata_report(self):
        self.open("inspect-metadata")
        self.run_tool()
        data = json.loads(self.download())
        self.assertEqual((data["pages"], data["title"]), (3, "Local preview sample"))
        self.assertEqual(data["created"], "2000-01-01T00:00:00.000Z")
        expect(self.page.locator(".text-result")).to_contain_text("ReportLab")

    def test_editor_pointer_keyboard_and_output_placement(self):
        # Offset crop and rotation make top-left screen coordinates differ
        # from the PDF's lower-left coordinate system.
        writer = PdfWriter()
        writer.append(SAMPLE)
        target = writer.pages[1]
        target.cropbox = RectangleObject((20, 10, 580, 310))
        target.rotate(90)
        buf = BytesIO()
        writer.write(buf)
        self.page.goto(URL + "/tools/annotate")
        self.page.locator('input[type=file]').set_input_files({"name":"rotated.pdf","mimeType":"application/pdf","buffer":buf.getvalue()})
        self.page.get_by_label("Editor page").select_option("2")
        layer = self.page.locator(".mark-layer")
        expect(self.page.get_by_role("img", name="Preview of page 2", exact=True)).to_be_visible()
        layer.click(position={"x":20, "y":25})
        self.page.get_by_role("button", name="Add mark").click()
        self.page.get_by_role("button", name="Remove mark 1").click()
        self.page.get_by_label("Left (%)").fill("25")
        self.page.get_by_label("Top (%)").fill("40")
        self.page.get_by_role("button", name="Add mark").click()
        self.page.get_by_label("Mark type").select_option("Label")
        self.page.get_by_label("Label text").fill("CHECKED")
        self.page.get_by_role("button", name="Add mark").click()
        self.run_tool()
        pdf = self.assert_pdf(self.download(), 3)
        self.assertNotIn("CHECKED", pdf.pages[0].extract_text())
        self.assertIn("CHECKED", pdf.pages[1].extract_text())
        self.assertEqual(pdf.pages[1].rotation, 90)
        ops = pdf.pages[1].get_contents().operations
        # Rotated viewing area is 300 x 560. The highlight's lower-left
        # is at 25% horizontally and 54% vertically in that space.
        matrices = [list(map(float,args)) for args,op in ops if op == b"cm"]
        self.assertTrue(any(abs(m[4] - 277.6) < .01 and abs(m[5] - 85) < .01 for m in matrices), matrices)

    def test_editor_replacement_discards_marks(self):
        self.open("annotate")
        self.page.get_by_role("button", name="Add mark").click()
        self.input.set_input_files(FIX / "appendix.pdf")
        expect(self.page.locator(".source-list li")).to_contain_text("appendix.pdf")
        expect(self.page.get_by_role("button", name="Remove mark 1")).to_have_count(0)
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text("Add at least one mark")
