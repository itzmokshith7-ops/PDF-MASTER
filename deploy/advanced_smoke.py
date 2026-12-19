"""Create synthetic documents in memory and test the production bundle."""
import io
import json
import os
from pathlib import Path
import sys
from threading import Thread
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from zipfile import ZipFile
from PIL import Image, ImageDraw, ImageFont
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

def sample(text,scale=1):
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
        s.set_data(f"BT /F1 16 Tf {scale} 0 0 1 40 325 Tm ({label}) Tj ET q 20 0 0 20 22 22 cm /I Do Q".encode())
        p[N("/Contents")]=w._add_object(s)
    w.add_attachment("sample.txt",b"Example")
    buf=io.BytesIO()
    w.write(buf)
    return buf.getvalue()

a,b=sample("SAMPLE"),sample("CHANGED")
def upload(loc,data):
    loc.set_input_files({"name":"synthetic.pdf","mimeType":"application/pdf","buffer":data})

def check_paragraphs(tab):
    w=PdfWriter()
    font=DictionaryObject({N("/Type"):N("/Font"),N("/Subtype"):N("/Type1"),N("/BaseFont"):N("/Times-Roman")})
    for sheet in range(2):
        page=w.add_blank_page(520,420)
        page[N("/Resources")]=DictionaryObject({N("/Font"):DictionaryObject({N("/F1"):font})})
        commands=[]
        for x,y,s in [(28,370,"Begin this example with some original"),(28,354,"words in the left column."),
                      (28,318,"Following paragraph"),(28,302,"More content below."),
                      (288,370,"Right column remains unchanged."),(288,354,"Same position as before.")]:
            commands.append(f"BT 0.12 0.2 0.5 rg /F1 12 Tf 1 0 0 1 {x} {y} Tm ({s if not sheet else 'NEXT ORIGINAL PAGE'}) Tj ET")
        stream=DecodedStreamObject()
        stream.set_data(" ".join(commands).encode())
        page[N("/Contents")]=w._add_object(stream)
    buf=io.BytesIO()
    w.write(buf)

    def edit(data,value,keyboard=False):
        tab.goto(base+"/editor")
        upload(tab.locator(".studio-open input"),data)
        tab.locator(".paragraph-hit").first.wait_for(timeout=90000)
        tab.locator(".paragraph-hit").first.click()
        box=tab.get_by_label("Paragraph text")
        print("Detected:",box.input_value()[:130],flush=True)
        if keyboard:
            assert box.evaluate("el=>el===document.activeElement")
            assert tab.locator(".paragraph-work fieldset").count()==0
            def last_ink():
                return tab.locator(".paper-sheet canvas").first.evaluate("""c=>{
                  const ctx=c.getContext('2d'), w=Math.floor(c.width*.48),h=c.height
                  const d=ctx.getImageData(0,0,w,h).data
                  for(let i=d.length-4;i>=0;i-=4)if(d[i]<110)return Math.floor(i/4/w)/h
                  return 0
                }""")
            start=last_ink()
            original=box.input_value()
            tab.keyboard.type("XY")
            assert box.input_value().replace("XY","")==original
            tab.keyboard.press("Backspace")
            tab.keyboard.press("Backspace")
            assert box.input_value()==original
            tab.keyboard.press("Control+a")
            tab.keyboard.insert_text(value)
            tab.wait_for_function("()=>document.querySelector('.paragraph-work .export:enabled')")
            down=last_ink()
            tab.keyboard.press("Control+a")
            tab.keyboard.press("Backspace")
            up=last_ink()
            print("Ink before / extended / deleted:",start,down,up,flush=True)
            assert down>start+.03 and up<start-.01
            tab.keyboard.insert_text(value)
        else:
            box.fill(value)
        tab.locator(".paragraph-work .export:enabled, .paragraph-work [role=alert]").first.wait_for(timeout=40000)
        if tab.locator(".paragraph-work [role=alert]").count():
            raise AssertionError(tab.locator(".paragraph-work [role=alert]").first.inner_text())
        print(tab.locator(".paragraph-work [role=status]").inner_text(),flush=True)
        tab.get_by_text("Apply paragraph",exact=True).click()
        with tab.expect_download() as dl:
            tab.get_by_text("Download edited PDF",exact=True).click()
        return PdfReader(dl.value.path())

    for n in (5,34):
        pdf=edit(buf.getvalue(),"Improved wording stays readable throughout this document. "*n,n==5)
        found={}
        def inspect(text,cm,tm,font,size):
            if text.strip():
                key=text.strip().split()[0]
                found.setdefault(key,[]).append((i,tm[4]+cm[4],tm[5]+cm[5],size))
        for i,p in enumerate(pdf.pages):
            p.extract_text(visitor_text=inspect)
        print("Flow",len(pdf.pages),str(found.get("Following")),str(found.get("Right")),flush=True)
        assert "Begin" not in found and "Improved" in found
        assert abs(found["Improved"][0][-1]-12)<.1
        assert found["Right"][0][:3]==(0,288,370)
        assert found["NEXT"][0][0]==len(pdf.pages)-1
        if n==5:
            assert len(pdf.pages)==2 and found["Following"][0][2]<310
        else:
            assert len(pdf.pages)>2 and found["Following"][0][0]>0
        assert sum(page.extract_text().count("Improved") for page in pdf.pages)==n
    print("Native paragraph flow, adjacent column, continuation pages OK",flush=True)
    tab.goto(base+"/editor")
    upload(tab.locator(".studio-open input"),buf.getvalue())
    tab.locator(".paragraph-hit").first.click()
    tab.keyboard.press("Control+a")
    tab.keyboard.insert_text("First paragraph updated.")
    paper=tab.locator(".paper-sheet canvas").first
    rect=paper.bounding_box()
    paper.click(position={"x":rect["width"]*320/520,"y":rect["height"]*45/420})
    tab.wait_for_function("""()=>document.querySelector('.paper-input')?.value.startsWith('Right column')""")
    assert tab.get_by_label("Paragraph text").evaluate("el=>el===document.activeElement")
    tab.keyboard.press("Control+a")
    tab.keyboard.insert_text("Second paragraph updated.")
    with tab.expect_download() as dl:
        tab.get_by_role("button",name="Download PDF",exact=True).click()
    result=PdfReader(dl.value.path()).pages[0].extract_text()
    assert "First paragraph updated." in result and "Second paragraph updated." in result
    print("Direct paragraph switching and download OK",flush=True)
    # Place a rule below the paragraph and verify that it forces a break.
    original=w.pages[0]["/Contents"].get_data()
    w.pages[0]["/Contents"].set_data(original+b"\nq 0 0 0 rg 28 289 215 3 re f Q")
    ruled=io.BytesIO()
    w.write(ruled)
    pdf=edit(ruled.getvalue(),"Improved wording stays readable throughout this document. "*5)
    assert len(pdf.pages)==3 and "Following" in pdf.pages[1].extract_text()
    assert b" re" in pdf.pages[0].get_contents().get_data() or b" l" in pdf.pages[0].get_contents().get_data()
    print("Fixed artwork break OK",flush=True)
    image=Image.new("RGB",(1200,1600),"white")
    pen=ImageDraw.Draw(image)
    face=ImageFont.truetype("times.ttf",46)
    for y,line in [(100,"Sample words on this scanned page include"),(160,"more text on a second line."),(270,"Following text remains clear.")]:
        pen.text((70,y),line,font=face,fill=(25,50,125))
    scan=io.BytesIO()
    image.save(scan,"PDF",resolution=144,quality=98)
    pdf=edit(scan.getvalue(),"Changes in this scanned paragraph should move everything below it. "*4,True)
    assert pdf.pages[0].extract_text().count("Changes")==4
    pixels=pdf.pages[0].images[0].image.convert("L")
    k=pixels.height/1600
    assert pixels.crop((0,int(465*k),pixels.width,int(1350*k))).getextrema()[0]<150
    print("Scanned paragraph reflow OK",flush=True)
    # Narrow gutter, staggered baselines and physical gaps instead of spaces.
    fixture=PdfWriter()
    page=fixture.add_blank_page(612,792)
    font=DictionaryObject({N("/Type"):N("/Font"),N("/Subtype"):N("/Type1"),N("/BaseFont"):N("/Courier-Bold")})
    page[N("/Resources")]=DictionaryObject({N("/Font"):DictionaryObject({N("/F1"):font})})
    commands=[]
    for index in range(20):
        words="Abstract sample line with multiple example words"
        words=words[:46].ljust(46,'x')
        spaced=") -600 (".join(words.split(" "))
        commands.append(f"BT /F1 9 Tf 1 0 0 1 51 {532-index*10} Tm [({spaced})] TJ ET")
        commands.append(f"BT /F1 10 Tf 1 0 0 1 312 {532-index*12} Tm (RIGHT column keeps its spacing) Tj ET")
    stream=DecodedStreamObject()
    stream.set_data(" ".join(commands).encode())
    page[N("/Contents")]=fixture._add_object(stream)
    data=io.BytesIO()
    fixture.write(data)
    check_columns(tab,data.getvalue())

def check_local_columns(tab,path):
    # User-selected test documents must stay on loopback.
    assert base.startswith("http://127.0.0.1:")
    tab.route("**/*",lambda route: route.continue_() if route.request.url.startswith(base+"/") else route.abort())
    check_columns(tab,Path(path).read_bytes())

def check_columns(tab,data):
    tab.goto(base+"/editor")
    upload(tab.locator(".studio-open input"),data)
    tab.locator(".paragraph-hit").first.wait_for()
    tab.locator('.paragraph-hit[title*="Abstract"]').first.click()
    box=tab.get_by_label("Paragraph text")
    text=box.input_value()
    assert "RIGHT column" not in text
    assert not any(ord(c)<32 for c in text)
    canvas=tab.locator(".paper-sheet canvas").first
    def region():
        return canvas.evaluate("""c=>{
            const g=c.getContext('2d'),x=Math.floor(c.width*.502)
            const data=g.getImageData(x,0,c.width-x,c.height).data
            let hash=0;for(let j=0;j<data.length;j+=4)hash=(Math.imul(hash,31)+data[j])|0
            return hash
        }""")
    before=region()
    insertion="CHECK"+"M"*140
    offset=text.find(" ",max(0,len(text)//3))
    box.fill(text[:offset]+" "+insertion+text[offset:])
    tab.wait_for_function("()=>document.querySelector('.paragraph-work .export:enabled,.paragraph-work [role=alert]')")
    assert before==region(),"The adjacent column changed while typing"
    print("Right column stable",flush=True)
    if tab.locator(".paragraph-work [role=alert]").count():
        raise AssertionError(tab.locator(".paragraph-work [role=alert]").first.inner_text())
    else:
        def gutter(c):
            return c.evaluate("""c=>{
              const d=c.getContext('2d').getImageData(c.width*.496,c.height*.32,c.width*.008,c.height*.25).data
              return d.every(channel=>channel>205)
            }""")
        assert gutter(canvas),"Text entered the preview gutter"
        downloads=[]
        tab.on("download",lambda d:downloads.append(d))
        tab.get_by_role("button",name="Download PDF",exact=True).click()
        tab.locator(".paragraph-work [role=alert], .paper-pick .export:enabled").first.wait_for()
        if not downloads:
            raise AssertionError(tab.locator(".paragraph-work [role=alert]").first.inner_text(timeout=1000))
        saved=PdfReader(downloads[0].path())
        content=" ".join(p.extract_text() for p in saved.pages)
        assert insertion in "".join(content.split())
        assert " ".join(text.split()[:5]) in " ".join(content.split())
        tab.locator(".paragraph-hit").first.wait_for()
        assert gutter(tab.locator(".paper-pick canvas")),"Text entered the exported gutter"
        print("Column gap and searchability verified after download",flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
    tab=browser.new_page(viewport={"width":1280,"height":1400})
    tab.set_default_timeout(15000)
    tab.on("pageerror",lambda e:print("pageerror",e,flush=True))
    if os.getenv("LOCAL_COLUMN_PDF"):
        check_local_columns(tab,os.environ["LOCAL_COLUMN_PDF"])
        browser.close()
        sys.exit(0)
    if os.getenv("PARAGRAPH_TEST"):
        check_paragraphs(tab)
        browser.close()
        sys.exit(0)
    tab.goto(base+"/tools")
    tab.locator(".tool-group .home-card").first.wait_for()
    assert tab.locator(".tool-group .home-card").count()==105
    tab.goto(base+"/editor")
    upload(tab.locator(".studio-open input"),a)
    tab.get_by_role("button",name="Words",exact=True).click()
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
    tab.get_by_text("0 text blocks",exact=False).first.wait_for()
    with tab.expect_download() as d:
        tab.get_by_text("Download edited PDF",exact=True).click()
    assert not PdfReader(d.value.path()).pages[0].extract_text()
    tab.get_by_text("Undo edit",exact=True).click()
    tab.locator("[title=CHANGED]").first.wait_for()
    print("Font change, deletion and undo OK",flush=True)
    tab.locator("[title=CHANGED]").first.click()
    entry=tab.get_by_label("Edit existing text",exact=True)
    entry.fill("A clear example with enough words to wrap onto another line")
    entry.press("Enter")
    tab.locator(".text-hit").nth(1).wait_for()
    with tab.expect_download() as d:
        tab.get_by_text("Download edited PDF",exact=True).click()
    text=PdfReader(d.value.path()).pages[0].extract_text()
    assert "another line" in " ".join(text.split()),text
    print("Native wrap OK",flush=True)
    tab.goto(base+"/editor")
    upload(tab.locator(".studio-open input"),sample("COMPRESSED",.14))
    tab.get_by_role("button",name="Words",exact=True).click()
    hit=tab.locator("[title=COMPRESSED]").first
    initial=hit.bounding_box()["width"]
    hit.click()
    tab.get_by_text("This text looks squeezed.",exact=False).wait_for()
    tab.get_by_text("Apply change",exact=True).click()
    tab.get_by_text("Download edited PDF",exact=True).wait_for()
    tab.wait_for_function("w=>document.querySelector('[title=COMPRESSED]')?.getBoundingClientRect().width > w*5",arg=initial)
    print("Previously compressed text restored OK",flush=True)
    image=Image.new("RGB",(1200,1500),"white")
    pen=ImageDraw.Draw(image)
    face=ImageFont.truetype("times.ttf",48)
    for i,line in enumerate(["Sample words on a scanned page", "Another line with several words", "Original text should stay clear"]):
        pen.text((80,120+i*62),line,font=face,fill=(24,51,118))
    buffer=io.BytesIO()
    image.save(buffer,format="PDF",resolution=144,quality=98)
    tab.goto(base+"/editor")
    upload(tab.locator(".studio-open input"),buffer.getvalue())
    tab.get_by_role("button",name="Words",exact=True).click()
    tab.locator(".scan-hit, [role=alert]").first.wait_for(timeout=90000)
    if tab.locator("[role=alert]").count():
        raise AssertionError(tab.locator("[role=alert]").first.inner_text())
    tab.locator(".scan-hit[title=Sample]").first.click()
    entry.fill("Much longer than the space before the next word")
    entry.press("Enter")
    tab.get_by_text("There isn’t enough clear space",exact=False).first.wait_for()
    assert entry.input_value().startswith("Much longer")
    entry.fill("New")
    entry.press("Enter")
    tab.locator("[title=New]").first.wait_for()
    with tab.expect_download() as d:
        tab.get_by_text("Download edited PDF",exact=True).click()
    edited=PdfReader(d.value.path()).pages[0]
    assert "New" in edited.extract_text()
    print("Scan OCR, overflow guard and searchable replacement OK",flush=True)
    ops=edited.get_contents().operations
    font=next(args for args,op in ops if op==b"Tf")
    assert "Times" in str(font[0]) and abs(float(font[1])-24)<2,font
    color=[args for args,op in ops if op==b"rg"][-1]
    assert all(abs(float(a)*255-b)<20 for a,b in zip(color,(24,51,118))),color
    print("Estimated typeface, size and ink color OK",flush=True)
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
