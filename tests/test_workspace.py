from playwright.sync_api import expect

from browser_support import BrowserCase, URL


class WorkspaceTests(BrowserCase):
    def test_routes_and_navigation(self):
        page = self.page
        page.goto(URL)
        expect(page.get_by_role("heading", level=1)).to_contain_text("PDF workspace")
        page.get_by_role("link", name="Open dashboard").click()
        expect(page).to_have_url(URL + "/dashboard")
        expect(page.get_by_role("article")).to_have_count(15)
        page.reload()
        expect(page.get_by_role("heading", name="Dashboard")).to_be_visible()
        page.go_back()
        expect(page.get_by_role("heading", level=1)).to_contain_text("PDF workspace")
        page.get_by_role("link", name="Connection check").click()
        expect(page.get_by_role("status")).to_have_text("Connected")

    def test_home_shortcut_search_and_empty_results(self):
        page = self.page
        page.goto(URL)
        page.get_by_role("link", name="Organize Bring pages into the right order.").click()
        search = page.get_by_role("searchbox")
        expect(search).to_have_value("Organize")
        search.fill("merge")
        expect(page.get_by_role("article")).to_have_count(1)
        card = page.get_by_role("article", name="Organize", exact=True)
        card.locator("summary").click()
        expect(card.get_by_text("Merge PDFs", exact=True)).to_be_visible()
        search.fill("zzzz-no-match")
        expect(page.get_by_role("heading", name="No matching modules")).to_be_visible()
        page.get_by_role("button", name="Reset search").click()
        expect(page.get_by_role("article")).to_have_count(15)

    def test_favorites_survive_refresh_and_can_be_removed(self):
        page = self.page
        page.goto(URL + "/dashboard")
        page.get_by_role("button", name="Favorite Organize", exact=True).click()
        page.get_by_role("button", name="Favorites 1").click()
        expect(page.get_by_role("article")).to_have_count(1)
        page.reload()
        star = page.get_by_role("button", name="Favorite Organize", exact=True)
        expect(star).to_have_attribute("aria-pressed", "true")
        star.click()
        expect(page.get_by_role("heading", name="No favorites yet")).to_be_visible()
        page.get_by_role("button", name="Browse modules").click()
        expect(page.get_by_role("article")).to_have_count(15)

    def test_theme_persists(self):
        page = self.page
        page.goto(URL)
        page.get_by_role("button", name="Switch to light theme").click()
        page.reload()
        expect(page.locator("html")).to_have_attribute("data-theme", "light")
        page.get_by_role("link", name="Open dashboard").click()
        page.get_by_role("button", name="Switch to dark theme").click()
        expect(page.locator("html")).to_have_attribute("data-theme", "dark")

    def test_blocked_storage_allows_session_favorites(self):
        page = self.page
        page.add_init_script("Storage.prototype.setItem = () => { throw new Error('blocked') }")
        page.goto(URL + "/dashboard")
        star = page.get_by_role("button", name="Favorite Organize", exact=True)
        star.click()
        expect(star).to_have_attribute("aria-pressed", "true")
        expect(page.get_by_role("alert")).to_contain_text("tab session")

    def test_pages_at_small_width_with_api_unavailable(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 700})
        page.route("**/api/v1/**", lambda route: route.abort())
        for path in ["", "/dashboard"]:
            page.goto(URL + path)
            expect(page.get_by_role("heading", level=1)).to_be_visible()
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        page.get_by_role("button", name="Favorite Compress", exact=True).click()
        expect(page.get_by_role("button", name="Favorites 1")).to_be_visible()

    def test_unknown_route_has_way_home(self):
        page = self.page
        page.goto(URL + "/unknown")
        expect(page.get_by_role("heading", name="Page not found")).to_be_visible()
        page.get_by_role("link", name="Return home").click()
        expect(page).to_have_url(URL + "/")
