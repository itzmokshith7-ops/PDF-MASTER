"""Run with the API and Vite already running. See README for setup."""
import os
import unittest

from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:5173"
HEALTH = "**/api/v1/health"


class BrowserCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runtime = sync_playwright().start()
        cls.addClassCleanup(cls.runtime.stop)
        cls.browser = cls.runtime.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_EXECUTABLE")
        )
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)
