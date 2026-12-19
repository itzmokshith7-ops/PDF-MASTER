import json
from playwright.sync_api import expect
from browser_support import BrowserCase, URL


class BackupTests(BrowserCase):
    def settings(self):
        self.page.goto(URL + "/settings")
        expect(self.page.get_by_role("heading", name="Settings", exact=True)).to_be_visible()

    def import_data(self, data):
        self.page.locator("#backup-file").set_input_files({
            "name":"backup.json","mimeType":"application/json","buffer":json.dumps(data).encode()})

    def test_roundtrip_merge_and_conflicts(self):
        p = self.page
        p.goto(URL + "/workflows")
        p.get_by_label("Template name").fill("Review copy")
        p.get_by_role("button",name="Save template").click()
        expect(p.locator(".workflow [role=status]")).to_contain_text("Saved")
        p.get_by_role("button",name="Switch to light theme").click()
        p.goto(URL + "/dashboard")
        p.get_by_role("button",name="Favorite Organize",exact=True).click()
        p.get_by_role("link",name="Settings and backups").click()
        with p.expect_download() as download:
            p.get_by_role("button",name="Export backup").click()
        data=json.loads(download.value.path().read_bytes())
        self.assertEqual(set(data),{"format","theme","favorites","templates"})
        self.assertEqual(data["favorites"],["organize"])
        self.assertEqual(data["templates"][0]["name"],"Review copy")
        clean = self.browser.new_page()
        self.addCleanup(clean.close)
        self.page = clean
        clean.goto(URL+"/settings")
        self.import_data(data)
        expect(clean.get_by_text("light theme · 1 favorites · 1 templates")).to_be_visible()
        clean.get_by_role("button",name="Restore settings").click()
        expect(clean.get_by_role("status")).to_contain_text("Added 1")
        expect(clean.locator("html")).to_have_attribute("data-theme","light")
        data["templates"][0]["steps"][1]["settings"]["start"]="27"
        self.import_data(data)
        clean.get_by_role("button",name="Restore settings").click()
        expect(clean.get_by_role("status")).to_contain_text("Kept 1")
        clean.reload()
        clean.get_by_text("Open workflows").click()
        clean.get_by_label("Saved templates").select_option("Review copy")
        clean.get_by_role("button",name="Load template").click()
        expect(clean.get_by_label("Starting number")).to_have_value("1")
        clean.goto(URL+"/dashboard")
        expect(clean.get_by_role("button",name="Favorites 1")).to_be_visible()

    def test_invalid_backup_cancel_and_quota_rollback(self):
        self.page.set_viewport_size({"width":320,"height":720})
        self.settings()
        data={"format":"pdf-master-settings-v1","theme":"light","favorites":["edit"],
              "templates":[{"name":"Bad","steps":[{"id":"protect","settings":{}}]}]}
        self.import_data(data)
        expect(self.page.get_by_role("alert")).to_contain_text("valid PDF MASTER")
        data["templates"]=[]
        self.import_data(data)
        self.page.get_by_role("button",name="Cancel").click()
        expect(self.page.locator("html")).to_have_attribute("data-theme","dark")
        self.page.evaluate("""() => {
          const original = Storage.prototype.setItem
          Storage.prototype.setItem = function(key,value) {
            if (key.includes('workflows')) throw new Error('quota')
            original.call(this,key,value)
          }
        }""")
        self.import_data(data)
        self.page.get_by_role("button",name="Restore settings").click()
        expect(self.page.get_by_role("alert")).to_contain_text("Restore failed")
        self.assertIsNone(self.page.evaluate("localStorage.getItem('pdf-master.theme.v1')"))
        self.assertIsNone(self.page.evaluate("localStorage.getItem('pdf-master.favorites.v1')"))
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
