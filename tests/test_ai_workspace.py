import os
import unittest
from urllib.parse import urlsplit

from playwright.sync_api import expect

from browser_support import URL
from tool_support import FIX, ToolCase


class AiWorkspaceTests(ToolCase):
    def open_workspace(self):
        self.page.goto(URL+"/ai")
        self.page.locator("input[type=file]").set_input_files(FIX/"lab-guide.pdf")
        expect(self.page.locator(".source-list")).to_contain_text("lab-guide.pdf")

    def test_scan_and_empty_question_do_not_submit(self):
        posts=[]
        self.page.on("request",lambda req: posts.append(req) if req.method=="POST" else None)
        self.open_workspace()
        self.page.get_by_role("button",name="Run local AI").click()
        expect(self.page.get_by_role("alert")).to_contain_text("Enter a question")
        self.page.get_by_label("Question",exact=True).fill("What is on this page?")
        self.page.locator("input[type=file]").set_input_files(FIX/"invoice-scan.pdf")
        expect(self.page.locator(".source-list")).to_contain_text("invoice-scan.pdf")
        question = self.page.get_by_label("Question", exact=True)
        expect(question).to_have_value("")
        question.fill("What text can you read from this scan?")
        self.page.get_by_role("button",name="Run local AI").click()
        expect(self.page.get_by_role("alert")).to_contain_text("no embedded text")
        self.assertEqual(posts,[])

    def test_model_setup_and_backend_error(self):
        self.page.route("**/ai/status",lambda r:r.fulfill(json={"online":False,"models":{}}))
        self.page.route("**/ai/jobs",lambda r:r.fulfill(status=503,json={"detail":"Local model unavailable"}))
        self.open_workspace()
        self.page.get_by_role("button",name="Check local models").click()
        expect(self.page.get_by_role("status")).to_contain_text("Start Ollama")
        self.page.get_by_label("AI Workspace mode").select_option("ai-summary")
        self.page.get_by_role("button",name="Run local AI").click()
        expect(self.page.get_by_role("alert")).to_contain_text("Local model unavailable")
        expect(self.page.locator(".source-list")).to_contain_text("lab-guide.pdf")

    @unittest.skipUnless(os.environ.get("PDF_MASTER_LIVE_AI")=="1","Set PDF_MASTER_LIVE_AI=1 with Ollama and both models ready.")
    def test_live_all_modes_sources_and_private_requests(self):
        page=self.page
        requests=[]
        page.context.on("request",lambda r:requests.append((r.method,r.url,r.post_data if r.method=="POST" else None)))
        self.open_workspace()
        self.assertFalse(any(m=="POST" for m,_,_ in requests))
        page.get_by_role("button",name="Check local models").click()
        expect(page.get_by_role("status")).to_contain_text("Both local models",timeout=10000)
        for mode in ["chat","summary","flashcards","quiz","translate"]:
            with self.subTest(mode=mode):
                page.get_by_label("AI Workspace mode").select_option("ai-"+mode)
                page.get_by_label("Pages",exact=True).fill("1-2" if mode=="chat" else "2")
                if mode=="chat":
                    page.get_by_label("Question",exact=True).fill("What time does the engineering lab open on Monday?")
                if mode=="translate":
                    page.get_by_label("Target language").select_option("Spanish")
                page.get_by_role("button",name="Run local AI").click()
                page.locator(".result-card,.tool-error").first.wait_for(timeout=470000)
                self.assertEqual(page.locator(".tool-error").all_text_contents(),[])
                ans=page.locator(".ai-answer").first
                expect(ans).to_be_visible()
                if mode=="flashcards": ans.get_by_text("Reveal answer").click()
                if mode=="quiz": ans.locator(".ai-choices button").first.click()
                if mode=="chat": self.assertIn("9",ans.inner_text())
                ans.get_by_role("button",name="View source · page 2").click()
                expect(page.get_by_role("img",name="Preview of page 2")).to_be_visible()
                expect(page.locator(".ai-highlight polygon").first).to_be_visible()
                exact=page.locator(".ai-source mark").inner_text()
                self.assertIn(exact,self.download().decode())
                if mode=="chat":
                    page.get_by_label("Question",exact=True).fill("What must I wear inside that lab?")
                    page.get_by_role("button",name="Run local AI").click()
                    expect(page.locator(".ai-answer").first).to_contain_text("goggles",ignore_case=True,timeout=180000)
                    expect(page.get_by_text("Recent questions (2)")).to_be_visible()
                if mode=="translate": self.assertEqual(page.locator(".ai-answer").count(),1)
        posted=[data for method,url,data in requests if method=="POST"]
        self.assertEqual(len(posted),6)
        self.assertTrue(all("lab-guide.pdf" not in data and "%PDF" not in data for data in posted))
        self.assertTrue(all(urlsplit(url).hostname=="127.0.0.1" for _,url,_ in requests if url.startswith("http")))
