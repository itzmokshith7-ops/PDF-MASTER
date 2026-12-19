"""Verify TLS trust, browser isolation, catalog and a real in-browser workflow."""
import argparse
import io
import json
import os
from pathlib import Path
import ssl
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

parser = argparse.ArgumentParser()
parser.add_argument("--url",default="https://127.0.0.1:8443")
parser.add_argument("--test-cert",action="store_true",help="Trust the local test certificate for this smoke check")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
base = args.url.rstrip("/")
context = ssl.create_default_context()
if args.test_cert:
    if base != "https://127.0.0.1:8443":
        parser.error("The local certificate check requires the loopback test URL.")
    context.load_verify_locations(cafile=str(root/"deploy/tls/fullchain.pem"))


def request(path, status=200, method="GET"):
    req = Request(base+path, method=method)
    try:
        response = urlopen(req,context=context,timeout=15)
    except HTTPError as exc:
        response=exc
    with response:
        assert response.status == status,(path,response.status)
        return response.read()


assert json.loads(request("/api/v1/health"))["status"] == "ok"
assert len(json.loads(request("/api/v1/tools"))) == 105
request("/api/v1/ai/status",404)
request("/api/v1/ai/jobs",405,"POST")
request("/assets/missing.js",404)
request("/.env",404)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
    page = browser.new_page(ignore_https_errors=args.test_cert)
    page.context.route("**/*",lambda r: r.continue_() if r.request.url.startswith(base+"/") else r.abort())
    response = page.goto(base+"/tools")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
    assert page.evaluate("crossOriginIsolated")
    expect(page.locator(".tool-group .home-card")).to_have_count(105)
    page.goto(base+"/workflows")
    page.locator("input[type=file]").set_input_files(root/"tests/fixtures/invoice-scan.pdf")
    page.get_by_label("Next operation").select_option("searchable-pdf")
    page.get_by_role("button",name="Add step",exact=True).click()
    for n in (3,2):
        page.get_by_role("button",name=f"Move step {n} up").click()
    page.get_by_role("button",name="Run workflow").click()
    expect(page.locator(".result-card")).to_contain_text("1 of 1 completed",timeout=90000)
    with page.expect_download() as pending:
        page.get_by_role("link",name="Download file",exact=True).click()
    pdf=PdfReader(io.BytesIO(pending.value.path().read_bytes()))
    assert "4827" in pdf.pages[0].extract_text() and "7319" in pdf.pages[1].extract_text()
    browser.close()
print("HTTPS, isolation, browser-only catalog, blocked writes, OCR workflow and download passed.")
