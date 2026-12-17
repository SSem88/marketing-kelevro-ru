import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from sync_articles import Page, SITE, SECTION, collect

ROUTE = "/instrumenty/demo"
POST = "/blog/example"


def page(path, body, title="Пример с utm_source"):
    return Page(f'<link rel="canonical" href="{SITE}{path}"><h1>{title}</h1>{body}', path)


class PublicLinks(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        item = {"plannedUrl": SITE + ROUTE, "slug": "demo", "n": 2, "name": "Пример",
                "service": "Услуга", "serviceUrl": SITE + "/uslugi/demo"}
        self.home = self.root / "README.md"
        self.home.write_text("<!-- articles-start -->\n<!-- articles-end -->", encoding="utf-8")
        self.industry = self.root / "industries" / "sample" / "README.md"
        self.industry.parent.mkdir(parents=True)
        self.industry.write_text("utm_content=02_readme_tool&utm_term=sample\n" + SECTION, encoding="utf-8")
        (self.root / "catalog.json").write_text(json.dumps([item]), encoding="utf-8")
        self.file = self.root / "tools" / "demo" / "README.md"
        self.file.parent.mkdir(parents=True)
        self.file.write_text(SECTION, encoding="utf-8")
        self.entry = f'<a href="{ROUTE}">К инструменту</a>'
        self.pages = {
            "/instrumenty": page("/instrumenty", self.entry + f'<div class="kt-articles"><a href="{POST}">Пример</a></div>'),
            POST: page(POST, self.entry),
            ROUTE: page(ROUTE, f'<a class="kt-reading" href="{POST}">Пример</a>'),
        }

    def changes(self):
        return collect(self.root, self.pages.__getitem__)

    def test_one_verified_link_and_no_repeat(self):
        updates = self.changes()
        self.assertEqual(set(updates), {self.file, self.home, self.industry})
        self.assertIn(SITE + POST, updates[self.home])
        self.assertIn("_article&utm_term=sample)", updates[self.industry])
        body = updates[self.file]
        self.assertEqual(body.count(SITE + POST), 1)
        self.assertIn("[Пример с utm_source]", body)
        for path, text in updates.items():
            path.write_text(text, encoding="utf-8")
        self.assertEqual(self.changes(), {})

    def test_broken_home_marker_prevents_partial_update(self):
        self.home.write_text("", encoding="utf-8")
        with self.assertRaises(ValueError):
            self.changes()
        self.assertEqual(self.file.read_text("utf-8"), SECTION)

    def test_unrelated_industry_is_not_modified(self):
        self.industry.write_text("utm_content=03_readme_tool&utm_term=sample\n" + SECTION, encoding="utf-8")
        self.assertNotIn(self.industry, self.changes())

    def test_no_public_listing(self):
        self.pages["/instrumenty"] = page("/instrumenty", self.entry)
        self.assertEqual(self.changes(), {})

    def test_missing_backlink_or_unrelated_post(self):
        self.pages[ROUTE] = page(ROUTE, '<a href="/blog/other" class="kt-reading">Статья</a>')
        with self.assertRaises(ValueError):
            self.changes()
        self.pages[POST] = page(POST, "")
        with self.assertRaises(ValueError):
            self.changes()

    def test_missing_or_private_document(self):
        with self.assertRaises(ValueError):
            page(POST, '<meta name="robots" content="noindex">')
        with self.assertRaises(ValueError):
            Page("<h1>Без адреса</h1>", POST)
        del self.pages[POST]
        with self.assertRaises(KeyError):
            self.changes()
        self.assertEqual(self.file.read_text("utf-8"), SECTION)

    def test_invalid_heading(self):
        self.pages[POST] = page(POST, self.entry, "Текст](посторонняя ссылка)")
        with self.assertRaises(ValueError):
            self.changes()
