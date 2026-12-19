import unittest
from urllib.parse import urlsplit

from playwright.sync_api import expect

from browser_support import BrowserCase, HEALTH, URL


class ConnectionBrowserTests(BrowserCase):
    def test_real_api_and_local_assets(self):
        hosts = set()
        self.page.on("request", lambda request: hosts.add(urlsplit(request.url).hostname))
        self.page.goto(URL + "/connection")
        expect(self.page.get_by_role("status")).to_have_text("Connected")
        self.page.get_by_text("View API response").click()
        expect(self.page.locator("pre")).to_contain_text('"service": "pdf-master-api"')
        schema_link = self.page.get_by_role("link", name="API schema")
        schema = self.page.request.get(URL + schema_link.get_attribute("href"))
        self.assertIn("/api/v1/health", schema.json()["paths"])
        self.assertEqual(hosts, {"127.0.0.1"})

    def test_server_error_and_retry(self):
        self.page.route(HEALTH, lambda route: route.fulfill(status=503, body="Unavailable"))
        self.page.goto(URL + "/connection")
        expect(self.page.get_by_role("status")).to_have_text("Unavailable")
        expect(self.page.get_by_role("alert")).to_contain_text("HTTP 503")
        self.page.unroute(HEALTH)
        self.page.get_by_role("button", name="Check again").click()
        expect(self.page.get_by_role("status")).to_have_text("Connected")

    def test_wrong_service(self):
        self.page.route(HEALTH, lambda route: route.fulfill(
            json={"status": "ok", "service": "other-api", "version": "0.1.0"}
        ))
        self.page.goto(URL + "/connection")
        expect(self.page.get_by_role("alert")).to_contain_text("did not match")

    def test_timeout(self):
        pending_routes = []
        self.page.route(HEALTH, lambda route: pending_routes.append(route))
        self.page.goto(URL + "/connection", wait_until="domcontentloaded")
        expect(self.page.get_by_role("status")).to_have_text("Checking…")
        expect(self.page.get_by_role("button", name="Check again")).to_be_disabled()
        expect(self.page.get_by_role("alert")).to_contain_text("timed out", timeout=9000)
        for route in pending_routes:
            route.abort()

    def test_narrow_viewport(self):
        self.page.set_viewport_size({"width": 320, "height": 700})
        self.page.goto(URL + "/connection")
        expect(self.page.get_by_role("status")).to_have_text("Connected")
        self.assertTrue(self.page.evaluate(
            "document.documentElement.scrollWidth <= window.innerWidth"
        ))


if __name__ == "__main__":
    unittest.main()
