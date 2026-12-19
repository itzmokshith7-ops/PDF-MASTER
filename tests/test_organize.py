from io import BytesIO

from playwright.sync_api import expect
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject

from browser_support import URL
from tool_support import APPENDIX, FIX, SAMPLE, ToolCase


def page_label(page):
    text = page.extract_text()
    for label in ("Portrait page", "Landscape page", "Appendix"):
        if label in text:
            return label.split()[0]
    return "Scan" if len(page.images) else "Blank"


class OrganizeTests(ToolCase):
    def check_order(self, *expected):
        self.run_tool()
        data = self.download()
        reader = self.assert_pdf(data, len(expected))
        self.assertEqual([page_label(p) for p in reader.pages], list(expected))
        return data

    def check_error(self, message):
        self.page.get_by_role("button", name="Process files").click()
        expect(self.page.get_by_role("alert")).to_contain_text(message)
        expect(self.page.get_by_role("link", name="Download file")).to_have_count(0)

    def test_extract_and_retry_invalid_selection(self):
        self.open("extract")
        pages = self.page.get_by_label("Pages to extract")
        pages.fill("5")
        self.check_error("between 1 and 3")
        pages.fill("3,1")
        self.check_order("Scan", "Portrait")

    def test_reverse(self):
        self.open("reverse")
        self.check_order("Scan", "Landscape", "Portrait")
        self.open("reverse", APPENDIX)
        self.check_order("Appendix")

    def test_duplicate_in_place_and_edit_one_copy(self):
        self.open("duplicate")
        self.page.get_by_label("Pages to duplicate").fill("2")
        self.page.get_by_label("Extra copies per selected page").fill("2")
        data = self.check_order("Portrait", "Landscape", "Landscape", "Landscape", "Scan")
        pages = PdfReader(BytesIO(data)).pages
        self.assertEqual(len({p.indirect_reference.idnum for p in pages}), 5)
        self.open("watermark", {"name": "copies.pdf", "mimeType": "application/pdf", "buffer": data})
        self.page.get_by_label("Watermark text").fill("ONLY THIS COPY")
        self.page.get_by_label("Pages", exact=True).fill("3")
        self.run_tool()
        edited = self.assert_pdf(self.download(), 5)
        self.assertEqual([i for i,p in enumerate(edited.pages, 1) if "ONLY THIS COPY" in p.extract_text()], [3])

    def test_output_limit_and_retry(self):
        self.open("duplicate", FIX / "repack-sample.pdf")
        copies = self.page.get_by_label("Extra copies per selected page")
        copies.fill("16")
        self.check_error("510 pages")
        copies.fill("1")
        self.run_tool()
        self.assert_pdf(self.download(), 60)

    def test_blank_matches_rotation_and_crop(self):
        writer = PdfWriter()
        writer.append(SAMPLE)
        page = writer.pages[1]
        page.cropbox = RectangleObject((10, 12, 540, 312))
        page.rotate(90)
        buf = BytesIO()
        writer.write(buf)
        self.open("insert-blank", {"name":"cropped.pdf", "mimeType":"application/pdf", "buffer":buf.getvalue()})
        self.page.get_by_label("After page", exact=True).fill("2")
        self.page.get_by_label("Blank page count").fill("2")
        data = self.check_order("Portrait", "Landscape", "Blank", "Blank", "Scan")
        pages = PdfReader(BytesIO(data)).pages
        for index in (2, 3):
            self.assertEqual(pages[index].cropbox, pages[1].cropbox)
            self.assertEqual(pages[index].mediabox, pages[1].mediabox)
            self.assertEqual(pages[index].rotation, 90)
            self.assertIsNone(pages[index].get_contents())

    def test_prepend_and_append_standard_blank(self):
        self.open("insert-blank", APPENDIX)
        after = self.page.get_by_label("After page", exact=True)
        after.fill("0")
        size = self.page.get_by_label("Blank page size")
        size.select_option("US Letter portrait")
        data = self.check_order("Blank", "Appendix")
        self.assertEqual(list(PdfReader(BytesIO(data)).pages[0].mediabox), [0,0,612,792])
        after.fill("end")
        size.select_option("A4 portrait")
        data = self.check_order("Appendix", "Blank")
        blank = PdfReader(BytesIO(data)).pages[1]
        self.assertAlmostEqual(float(blank.mediabox.width), 595.28, places=2)

    def test_insert_from_second_file_and_swap_roles(self):
        self.open("insert-pages", [APPENDIX, SAMPLE])
        rows = self.page.locator(".source-list li")
        expect(rows.first).to_contain_text("Base PDF")
        after = self.page.get_by_label("After base page")
        after.fill("2")
        self.check_error("between 0 and 1")
        after.fill("0")
        selected = self.page.get_by_label("Pages from second PDF")
        selected.fill("3,1")
        self.check_order("Scan", "Portrait", "Appendix")
        self.page.get_by_role("button", name="Move file 2 earlier").click()
        expect(rows.first).to_contain_text("preview-sample.pdf")
        selected.fill("all")
        after.fill("end")
        self.check_order("Portrait", "Landscape", "Scan", "Appendix")

    def test_replace_range_and_whole_document(self):
        self.open("replace-pages", [SAMPLE, APPENDIX])
        target = self.page.get_by_label("Base pages to replace")
        target.fill("1,3")
        self.check_error("consecutive")
        target.fill("2-3")
        self.check_order("Portrait", "Appendix")
        target.fill("all")
        self.check_order("Appendix")
        self.page.get_by_role("button", name="Move file 2 earlier").click()
        self.page.get_by_label("Pages from second PDF").fill("3,1")
        self.check_order("Scan", "Portrait")

    def test_interleave_forward_reverse_and_unequal_stacks(self):
        self.open("interleave", [SAMPLE, SAMPLE])
        self.check_order("Portrait", "Portrait", "Landscape", "Landscape", "Scan", "Scan")
        self.page.get_by_label("Second stack order").select_option("Reverse")
        self.check_order("Portrait", "Scan", "Landscape", "Landscape", "Scan", "Portrait")
        self.open("interleave", [APPENDIX, SAMPLE])
        self.page.get_by_label("Second stack order").select_option("Reverse")
        self.check_order("Appendix", "Scan", "Landscape", "Portrait")

    def test_dashboard_discovers_interleave(self):
        self.page.goto(URL + "/dashboard")
        self.page.get_by_role("searchbox").fill("interleave")
        card = self.page.get_by_role("article", name="Organize")
        card.locator("summary").click()
        card.get_by_role("link", name="Interleave two PDFs").click()
        expect(self.page.get_by_role("heading", name="Interleave two PDFs")).to_be_visible()
