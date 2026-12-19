"""Create synthetic documents in memory and test the production bundle."""
import io
import json
import os
from pathlib import Path
import sys
from threading import Thread
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from zipfile import ZipFile
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject as N, EncodedStreamObject, NumberObject
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(root/"frontend/dist"),**kwargs)
    def do_GET(self):
        if self.path.startswith(("/editor","/tools")):
            self.path="/index.html"
        super().do_GET()
    def log_message(self,*args):
        pass

if len(sys.argv)>1:
    base=sys.argv[1]
else:
    server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
    Thread(target=server.serve_forever,daemon=True).start()
    base="http://127.0.0.1:"+str(server.server_port)

def sample(text):
    w=PdfWriter()
    font=DictionaryObject({N("/Type"):N("/Font"),N("/Subtype"):N("/Type1"),N("/BaseFont"):N("/Helvetica")})
    image=EncodedStreamObject()
    img=io.BytesIO()
    Image.new("RGB",(8,8),"green").save(img,"JPEG")
    image._data=img.getvalue()
    image.update({N("/Type"):N("/XObject"),N("/Subtype"):N("/Image"),N("/Filter"):N("/DCTDecode"),
                  N("/ColorSpace"):N("/DeviceRGB"),N("/Width"):NumberObject(8),N("/Height"):NumberObject(8),N("/BitsPerComponent"):NumberObject(8)})
    ref=w._add_object(image)
    for label in (text,"SECOND",text):
        p=w.add_blank_page(300,400)
        p[N("/Resources")]=DictionaryObject({N("/Font"):DictionaryObject({N("/F1"):font}),N("/XObject"):DictionaryObject({N("/I"):ref})})
        s=DecodedStreamObject()
        s.set_data(f"BT /F1 16 Tf 40 325 Td ({label}) Tj ET q 20 0 0 20 22 22 cm /I Do Q".encode())
        p[N("/Contents")]=w._add_object(s)
    w.add_attachment("sample.txt",b"Example")
    buf=io.BytesIO()
    w.write(buf)
    return buf.getvalue()

a,b=sample("SAMPLE"),sample("CHANGED")
def upload(loc,data):
    loc.set_input_files({"name":"synthetic.pdf","mimeType":"application/pdf","buffer":data})

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
    tab=browser.new_page(viewport={"width":1280,"height":1400})
    tab.set_default_timeout(15000)
    tab.on("pageerror",lambda e:print("pageerror",e,flush=True))
    tab.goto(base+"/tools")
    tab.locator(".tool-group .home-card").first.wait_for()
    assert tab.locator(".tool-group .home-card").count()==105
    tab.goto(base+"/editor")
    upload(tab.locator(".studio-open input"),a)
    tab.locator(".text-hit").first.click()
    tab.get_by_label("Edit existing text",exact=True).fill("REWRITTEN")
    tab.get_by_label("Edit existing text",exact=True).press("Enter")
    tab.locator("[title=REWRITTEN], [role=alert]").first.wait_for()
    if tab.locator("[role=alert]").count():
        raise AssertionError(tab.locator("[role=alert]").first.inner_text())
    with tab.expect_download() as d:
        tab.get_by_text("Download edited PDF",exact=True).click()
    p=PdfReader(d.value.path()).pages
    assert "REWRITTEN" in p[0].extract_text() and "SAMPLE" not in p[0].extract_text()
    assert "SAMPLE" in p[2].extract_text()
    print("Native text replacement OK",flush=True)
    tab.locator("[title=REWRITTEN]").first.click()
    tab.locator("#apply-text select").select_option("Courier")
    tab.get_by_label("Edit existing text",exact=True).fill("CHANGED")
    tab.get_by_text("Apply change",exact=True).click()
    tab.locator("[title=CHANGED], [role=alert]").first.wait_for()
    if tab.locator("[role=alert]").count():
        raise AssertionError(tab.locator("[role=alert]").first.inner_text())
    tab.locator("[title=CHANGED]").first.click()
    tab.get_by_label("Edit existing text",exact=True).fill("")
    tab.get_by_text("Delete text",exact=True).click()
    tab.get_by_text("No editable text objects here",exact=False).first.wait_for()
    with tab.expect_download() as d:
        tab.get_by_text("Download edited PDF",exact=True).click()
    assert not PdfReader(d.value.path()).pages[0].extract_text()
    tab.get_by_text("Undo edit",exact=True).click()
    tab.locator("[title=CHANGED]").first.wait_for()
    print("Font change, deletion and undo OK",flush=True)
    if os.getenv("EDITOR_ONLY"):
        browser.close()
        sys.exit(0)
    tools=[json.loads(f.read_text(encoding="utf8")) for f in (root/"frontend/modules/tools/manifests").glob("*/*.json")]
    advanced=[t for t in tools if t["engine"]=="advanced"]
    assert len(advanced)==60
    errors=[]
    form=a
    for t in sorted(advanced,key=lambda t:(t["id"]!="text-field",t["id"])):
        name=t["id"]
        try:
            tab.goto(base+"/tools/"+name)
            tab.locator(".advanced form").wait_for()
            for i in range(t["inputs"]["maxFiles"]):
                upload(tab.locator(".advanced input[type=file]").nth(i),b if i else form if t["category"]=="forms" and name not in ("text-field","check-field","choice-field") else a)
            if name=="fill-fields":
                tab.get_by_label("Response",exact=True).fill("Answer")
            if name=="import-form":
                tab.locator("textarea").fill('{"Response":"Answer"}')
            if name=="text-pdf":
                tab.locator("textarea").fill("Example text")
            if name in ("keep-match","split-match","find-text"):
                tab.get_by_label("Find phrase").fill("SAMPLE")
            tab.get_by_text("Run tool",exact=True).click()
            tab.locator(".advanced a[download], .advanced [role=alert]").first.wait_for()
            if tab.locator(".advanced [role=alert]").count():
                raise AssertionError(tab.locator(".advanced [role=alert]").first.inner_text())
            with tab.expect_download() as d:
                tab.locator(".advanced a[download]").click()
            data=d.value.path().read_bytes()
            assert data
            ext=d.value.suggested_filename.split(".")[-1]
            if ext=="pdf":
                reader=PdfReader(io.BytesIO(data))
                assert len(reader.pages)
                if name=="text-field":
                    form=data
                    assert "Response" in reader.get_fields()
                if name in ("import-form","fill-fields"):
                    assert reader.get_fields()["Response"]["/V"]=="Answer"
                if name=="dedupe-pages":assert len(reader.pages)==2
                if name=="cut-spread":assert len(reader.pages)==6
            if ext=="zip":assert ZipFile(io.BytesIO(data)).namelist()
            if ext=="json":json.loads(data)
            print(name,"OK",flush=True)
        except Exception as e:
            errors.append(name)
            print("FAIL",name,str(e)[:260],flush=True)
    browser.close()
    assert not errors,errors
