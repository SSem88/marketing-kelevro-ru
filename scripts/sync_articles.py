"""Add verified public reading links to the relevant tool pages, using only public HTML."""
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://kelevro.ru"
BLOG = re.compile(r"/blog/[a-z0-9-]+")
TOOL = re.compile(r"/instrumenty/[a-z0-9-]+")
SECTION = "## Помощь специалиста"


def require(ok):
    if not ok:
        raise ValueError("Unexpected public page or inconsistent links")


def clean(text):
    return " ".join(text.split())


class Page(HTMLParser):
    def __init__(self, body, path):
        super().__init__()
        self.canonical = []
        self.noindex = False
        self.headings = []
        self.heading = False
        self.links = set()
        self.reading = set()
        self.description = ""
        self.articles = set()
        self.grid = 0
        self.feed(body)
        self.close()
        require(self.canonical == [SITE + path] and not self.noindex)
        require(len(self.headings) == 1 and clean(self.headings[0]))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get("class") or "").split()
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical.append(a.get("href"))
        if tag == "meta" and (a.get("name") or "").lower() == "robots":
            self.noindex |= bool(re.search(r"\b(noindex|none)\b", a.get("content", ""), re.I))
        if tag == "meta" and (a.get("name") or "").lower() == "description":
            self.description = clean(a.get("content") or "")
        if tag == "h1":
            self.headings.append("")
            self.heading = True
        if tag == "div" and (self.grid or "kt-articles" in classes):
            self.grid += 1
        if tag == "a":
            href = a.get("href") or ""
            if href.startswith(SITE + "/"):
                href = href[len(SITE):]
            if TOOL.fullmatch(href):
                self.links.add(href)
            if BLOG.fullmatch(href):
                if self.grid:
                    self.articles.add(href)
                if "kt-reading" in classes:
                    self.reading.add(href)

    def handle_endtag(self, tag):
        if tag == "h1":
            self.heading = False
        if tag == "div" and self.grid:
            self.grid -= 1

    def handle_data(self, data):
        if self.heading:
            self.headings[-1] += data


class DirectOnly(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fetch(path):
    require(path == "/instrumenty" or TOOL.fullmatch(path) or BLOG.fullmatch(path))
    req = Request(SITE + path, headers={"User-Agent": "KelevroTools/1.0", "Accept": "text/html"})
    with build_opener(DirectOnly).open(req, timeout=20) as response:
        require(response.status == 200 and response.url == SITE + path)
        require(response.headers.get_content_type() == "text/html")
        require(not re.search(r"\b(noindex|none)\b", response.headers.get("X-Robots-Tag", ""), re.I))
        data = response.read(2_000_001)
        require(len(data) <= 2_000_000)
    return Page(data.decode("utf-8"), path)


def article_block(post, title, number):
    label = clean(title)
    require(5 <= len(label) <= 220 and not re.search(r"[@<>\[\]\\*#|\x60]|://", label))
    target = SITE + post + "?utm_source=github&utm_medium=referral&utm_campaign=tools_launch"
    target += f"&utm_content={number:02}_readme_article"
    return f"## Статья по теме\n\n[{label}]({target})\n\n"


def add_references(root, changes, item, article, block):
    # The only source for this link is the verified pair of public pages.
    marker = "<!-- articles-start -->"
    home = root / "README.md"
    require(home.resolve() == home)
    text = changes[home] if home in changes else home.read_text("utf-8")
    require(text.count(marker) == 1 and text.count("<!-- articles-end -->") == 1)
    link = block.splitlines()[2]
    require(link not in text)
    intro = article.description
    if not 25 <= len(intro) <= 320 or re.search(r"[@<>\[\]\\*#|\x60]|://", intro):
        intro = "Проверьте расчёт на своём примере с помощью инструмента «" + item["name"] + "»."
    method = f'[{item["name"]}](tools/{item["slug"]}/README.md)'
    service = item["serviceUrl"].replace("_catalog_", "_readme_")
    entry = f'**{link}**\n\n{intro}\n\n{method} · [{item["service"]}]({service})\n\n---\n'
    changes[home] = text.replace(marker, marker + "\n" + entry)
    for path in sorted((root / "industries").glob("*/README.md")):
        require(path.resolve() == path and re.fullmatch("[a-z0-9-]+", path.parent.name))
        body = path.read_text("utf-8")
        if f'utm_content={item["n"]:02}_readme_tool&utm_term=' not in body:
            continue
        require(path not in changes and body.count(SECTION) == 1 and "## Статья по теме" not in body)
        local_link = link[:-1] + "&utm_term=" + path.parent.name + ")"
        changes[path] = body.replace(SECTION, block.replace(link, local_link) + SECTION)


def collect(root, get):
    tools = {}
    existing = set()
    for item in json.loads((root / "catalog.json").read_bytes()):
        route = urlsplit(item["plannedUrl"]).path
        require(TOOL.fullmatch(route) and route == "/instrumenty/" + item["slug"] and route not in tools)
        page = root / "tools" / item["slug"] / "README.md"
        require(page.resolve() == page)
        text = page.read_text("utf-8")
        require(text.count(SECTION) == 1)
        posts = re.findall(re.escape(SITE) + r"(/blog/[a-z0-9-]+)\?", text)
        require(len(posts) <= 1 and not existing.intersection(posts))
        existing.update(posts)
        tools[route] = (page, text, item, posts)
    index = get("/instrumenty")
    require(set(tools) <= index.links and existing <= index.articles)
    changes = {}
    for post in sorted(index.articles - existing):
        article = get(post)
        matches = [key for key in sorted(article.links & tools.keys()) if get(key).reading == {post}]
        require(len(matches) == 1)
        page, text, item, previous = tools[matches[0]]
        require(not previous and page not in changes)
        block = article_block(post, article.headings[0], item["n"])
        changes[page] = text.replace(SECTION, block + SECTION)
        add_references(root, changes, item, article, block)
    return changes


def main():
    try:
        updates = collect(ROOT, fetch)
        for page, text in updates.items():
            page.write_bytes(text.encode("utf-8"))
        print(f"Проверка завершена. Обновлено страниц — {len(updates)}.")
        return 0
    except Exception as error:
        print(f"Не удалось проверить публикации ({type(error).__name__}).", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
