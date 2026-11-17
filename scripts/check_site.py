"""servi.im site check. Exit 0 = all checks pass.

  python -X utf8 scripts/check_site.py                  # local files + GitHub release lookup
  python -X utf8 scripts/check_site.py --base https://servi.im   # also check the deployed site

Local: every root-relative href/src exists (except /image-prompt/, a gated service outside this repo), every page
nav links /image-prompt/, every sitemap URL maps to a page, every
data-download id is defined in assets/site.js, no banned third-party product names, every page
loads the consent banner and links the privacy policy, GA loads only after consent.
Metadata: each indexable page has title, description, canonical = its sitemap URL, an og:image
that exists in the repo, JSON-LD that parses, and FAQPage questions equal to the visible FAQ.
Private source: pages in PRIVATE have no GitHub or git clone links.
Services: every link to a *.servi.im service opens in a new tab and answers 200 (200 check skipped with --offline).
Release: for each app in site.js, the newest matching GitHub release has a win-x64.zip
asset whose download URL answers 200 (after redirects).
Deployed (--base): pages 200 with the same bytes as the repo, unknown path 404.
"""
import argparse
import json
import pathlib
import re
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = ["index.html", "ohmyzip/index.html", "ohmypic/index.html", "dojang/index.html", "uiux/index.html", "privacy/index.html", "404.html"]
INDEXABLE = [p for p in PAGES if p != "404.html"]  # deployed byte compare
META = [p for p in INDEXABLE if p != "privacy/index.html"]  # title/description/og/JSON-LD checks
PRIVATE = ["dojang/index.html"]  # products whose source is not public
GATED = "/image-prompt/"  # login-gated service on the same host, proxied by the server; not in this repo
SERVICE_LINK = re.compile(r'href="(https://[a-z0-9-]+\.servi\.im/[^"]*)"')
BANNED = re.compile(r"alsee|알씨|estsoft|altools|bandi|반디|winrar|winzip|7-zip|7zip|honeyview", re.I)

failures = []


def check(ok, msg):
    print(("PASS " if ok else "FAIL ") + msg)
    if not ok:
        failures.append(msg)


def request(url, method="GET"):
    req = urllib.request.Request(url, method=method, headers={"User-Agent": "servi-check"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read() if method == "GET" else b""
    except urllib.error.HTTPError as e:
        return e.code, b""


def apps_from_js():
    js = (ROOT / "assets/site.js").read_text(encoding="utf-8")
    apps = {}
    for m in re.finditer(r"(\w+): \{ repo: '([^']+)', tag: /(.+?)/, asset: /(.+?)/ \}", js):
        apps[m[1]] = (m[2], re.compile(m[3]), re.compile(m[4]))
    return apps


def meta(html, name):
    m = re.search(rf'<meta (?:name|property)="{re.escape(name)}" content="([^"]*)"', html)
    return m[1] if m else None


def metadata():
    for page in META:
        html = (ROOT / page).read_text(encoding="utf-8")
        url = "https://servi.im/" + page.removesuffix("index.html")
        title = re.search(r"<title>(.+?)</title>", html)
        check(bool(title) and len(title[1]) <= 60, f"{page}: title ({title and len(title[1])} chars, <= 60)")
        desc = meta(html, "description")
        check(bool(desc) and 50 <= len(desc) <= 160, f"{page}: description ({desc and len(desc)} chars, 50-160)")
        canon = re.search(r'<link rel="canonical" href="([^"]+)"', html)
        check(bool(canon) and canon[1] == url and meta(html, "og:url") == url, f"{page}: canonical and og:url = {url}")
        img = meta(html, "og:image") or ""
        check(img.startswith("https://servi.im/") and (ROOT / img.removeprefix("https://servi.im/")).is_file(),
              f"{page}: og:image {img} exists")
        graph = []
        for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
            try:
                graph += json.loads(block)["@graph"]
            except (ValueError, KeyError) as e:
                check(False, f"{page}: JSON-LD parses ({e})")
        check(bool(graph), f"{page}: JSON-LD types {[g['@type'] for g in graph]}")
        faq = [g for g in graph if g["@type"] == "FAQPage"]
        faq_html = re.search(r'<section [^>]*id="faq".*?</section>', html, re.S)  # other <details> (cards) are not FAQ
        visible = re.findall(r"<summary>(.+?)</summary>", faq_html[0] if faq_html else html)
        schema_q = [q["name"] for f in faq for q in f["mainEntity"]]
        check(visible == schema_q, f"{page}: FAQPage questions match visible FAQ ({len(schema_q)})")
        for g in graph:
            if g["@type"] == "SoftwareApplication":
                check(g.get("url") == url, f"{page}: SoftwareApplication url = canonical")
            if g["@type"] == "WebApplication":
                live = g.get("url", "")
                check(bool(SERVICE_LINK.fullmatch(f'href="{live}"')) and f'href="{live}"' in html
                      and g.get("@id") == url + "#app" and "downloadUrl" not in g,
                      f"{page}: WebApplication url {live} is a linked service, @id on this page, no downloadUrl")


def local(apps):
    for page in PAGES:
        html = (ROOT / page).read_text(encoding="utf-8")
        for ref in re.findall(r'(?:href|src)="(/[^"#?]*)', html):
            if ref == GATED:
                continue
            path = ROOT / ref.lstrip("/")
            if ref.endswith("/"):
                path = path / "index.html"
            check(path.is_file(), f"{page}: {ref} exists")
        for app in set(re.findall(r'data-download="(\w+)"', html)):
            check(app in apps, f"{page}: data-download={app} defined in site.js")
        scripts = re.findall(r'<script src="(/assets/[^"]+\.js)"', html)
        check("/assets/consent.js" in scripts and "googletagmanager" not in html,
              f"{page}: loads consent.js, no direct Google tag ({scripts})")
        check('href="/privacy/"' in html and "data-consent-open" in html, f"{page}: privacy link and cookie settings button")
        nav = re.search(r'<div class="nav-links">(.*?)</div>', html, re.S)
        if nav:
            check(f'<a href="{GATED}">이미지프롬프트</a>' in nav[1], f"{page}: nav links {GATED} (이미지프롬프트, not hidden on mobile)")
    for js in [*(ROOT / "assets").glob("*.js"), *(ROOT / "uiux").glob("*.js"), *(ROOT / "uiux/guide").glob("*.js")]:
        for imp in re.findall(r"(?:from |import\()'((?:\./|/)[^']+)'", js.read_text(encoding="utf-8")):
            target = ROOT / imp.lstrip("/") if imp.startswith("/") else js.parent / imp
            check(target.is_file(), f"{js.relative_to(ROOT).as_posix()}: import {imp} exists")
    uiux()
    ga = (ROOT / "assets/analytics.js").read_text(encoding="utf-8")
    check(bool(re.search(r"MEASUREMENT_ID = 'G-[A-Z0-9]{10}'", ga)) and "location.hostname === 'servi.im'" in ga,
          "analytics.js: GA4 measurement ID set, sends only on servi.im")
    defaults = re.search(r"gtag\('consent', 'default', \{(.*?)\}\)", ga, re.S)
    check(bool(defaults) and all(f"{k}: 'denied'" in defaults[1] for k in
                                 ("ad_storage", "ad_user_data", "ad_personalization", "analytics_storage")),
          "analytics.js: Consent Mode v2 defaults all denied")
    check("if (enabled && current === 'granted') load();" in ga, "analytics.js: GA loads only after stored consent")
    sitemap = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
    for loc in re.findall(r"<loc>https://servi\.im/([^<]*)</loc>", sitemap):
        check((ROOT / loc / "index.html").is_file(), f"sitemap: /{loc} has a page")
    hits = [str(p.relative_to(ROOT)) for p in ROOT.rglob("*")
            if p.is_file() and ".git" not in p.parts and p.suffix in {".html", ".css", ".js", ".xml", ".txt", ".md", ".svg"}
            and p.name != "check_site.py" and BANNED.search(p.read_text(encoding="utf-8"))]
    check(not hits, f"no banned names ({', '.join(hits) or 'none'})")
    for page in PRIVATE:
        html = (ROOT / page).read_text(encoding="utf-8").lower()
        check("github" not in html and "git clone" not in html, f"{page}: private source, no GitHub or git clone link")
    for page in PAGES:
        tags = re.findall(r'<a [^>]*href="https://[a-z0-9-]+\.servi\.im/[^>]*>', (ROOT / page).read_text(encoding="utf-8"))
        bad = [t for t in tags if 'target="_blank"' not in t or 'rel="noopener"' not in t]
        check(not bad, f"{page}: {len(tags)} service link(s) open in a new tab (target=_blank rel=noopener)")


def uiux():
    """/uiux/: the CSP allows style files only, so nothing may carry an inline style; every term anchor must exist."""
    html = (ROOT / "uiux/index.html").read_text(encoding="utf-8")
    decks = {p.name: p.read_text(encoding="utf-8") for p in (ROOT / "uiux/decks").glob("*.js")}
    inline = [n for n, t in {"uiux/index.html": html, **decks}.items() if re.search(r'\sstyle=\\?"|<style|<script(?! (?:src|type="application/ld))', t)]
    check(not inline, f"uiux: no inline style/script ({', '.join(inline) or 'none'})")
    for js in ("hero.js",):
        src = (ROOT / "uiux" / js).read_text(encoding="utf-8")
        for href in re.findall(r'href="(/uiux/[^"$]+)"', src):
            check((ROOT / href.lstrip("/")).is_file(), f"uiux/{js}: {href} exists")
        for name in re.findall(r"(\w+): \(\) => import\('\./decks/(\w+)\.js'\)", src):
            check((ROOT / f"uiux/decks/{name[1]}.css").is_file(), f"uiux/{js}: deck {name[1]} has its stylesheet")
    counts = {n: len(re.findall(r'"label":', t)) for n, t in decks.items()}
    check(counts == {"states.js": 14, "heuristics.js": 49}, f"uiux: deck slides {counts}")
    graph = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)[1])["@graph"]
    terms = next(g for g in graph if g["@type"] == "DefinedTermSet")["hasDefinedTerm"]
    ids = set(re.findall(r'\sid="([\w-]+)"', html))
    missing = [t["name"] for t in terms if t["url"].split("#")[1] not in ids]
    check(len(terms) == html.count("data-term=") and not missing, f"uiux: {len(terms)} DefinedTerms, all anchors exist ({missing})")
    guide(html, ids)


def generated(path):
    """the JSON value of a generated `export default …;` module"""
    src = (ROOT / path).read_text(encoding="utf-8")
    return json.loads(src[src.index("export default ") + 15:].rstrip().removesuffix(";"))


def guide(html, ids):
    """/uiux/ UI 부품 사전: every item of the vendored Giting UI menu has a card, a live demo with its own motion,
    and search entries whose links land on the page; the demos carry no inline code (CSP)."""
    menu = json.loads((ROOT / "scripts/guide/giting/menu.json").read_text(encoding="utf-8"))
    want = {f"ui-{i['id']}" for i in menu["items"]} | {f"ui-{r['id']}" for r in menu["recipes"]}
    cards = re.findall(r'<article class="ui-card" id="(ui-[\w-]+)"', html)
    per_cat = {}
    for i in menu["items"]:
        per_cat[i["category"]] = per_cat.get(i["category"], 0) + 1
    check(len(menu["items"]) == 132 and len(menu["recipes"]) == 8 and len(per_cat) == 11,
          f"uiux guide: menu.json has 132 items in 11 categories + 8 recipes ({len(menu['items'])}, {len(per_cat)}, {len(menu['recipes'])})")
    check(set(cards) == want and len(cards) == len(want), f"uiux guide: {len(cards)} cards = menu items + recipes ({sorted(want ^ set(cards))[:5]})")
    demos = generated("uiux/guide/demos.js")
    hosts = re.findall(r'class="demo-host" data-c="([\w-]+)"', html)
    check(sorted(hosts) == sorted(demos) and len(hosts) == len(want), f"uiux guide: {len(hosts)} demo hosts, each with a demo")
    moving = [k for k, d in demos.items() if any(s[0] != "wait" for s in d["s"])]
    check(len(moving) == len(demos), f"uiux guide: every demo moves ({len(demos) - len(moving)} wait-only)")
    seen = {}
    for k, d in demos.items():
        seen.setdefault(json.dumps([d["s"], d["h"]], ensure_ascii=False), []).append(k)
    dup = [v for v in seen.values() if len(v) > 1]
    check(not dup, f"uiux guide: no two items share the same demo ({dup[:3]})")
    inline = [k for k, d in demos.items() if re.search(r'\sstyle=|<script|<style|\son[a-z]+=|<iframe|javascript:', d["h"], re.I)]
    check(not inline, f"uiux guide: demo markup has no inline style/script/handler ({inline[:5]})")
    entries = generated("uiux/guide/index.js")
    dead = [e["href"] for e in entries for h in [e["href"], e.get("more")] if h and h.split("#")[1] not in ids]
    dead += [r for e in entries for r in e.get("related", []) if r not in ids]
    check(not dead, f"uiux guide: {len(entries)} search entries, every link and related id exists ({dead[:5]})")
    lic = (ROOT / "uiux/guide/LICENSE-giting-ui-menu.txt").read_text(encoding="utf-8")
    check("MIT License" in lic and "Copyright (c) 2026 Giting (hanmariyang)" in lic and 'href="/uiux/guide/LICENSE-giting-ui-menu.txt"' in html,
          "uiux guide: Giting MIT license text shipped and linked")


def services():
    links = sorted({u for page in PAGES for u in SERVICE_LINK.findall((ROOT / page).read_text(encoding="utf-8"))})
    for url in links:
        status, _ = request(url)
        check(status == 200, f"service {url} -> {status}")


def releases(apps):
    cache = {}
    for app, (repo, tag, asset) in apps.items():
        if repo not in cache:
            status, body = request(f"https://api.github.com/repos/{repo}/releases?per_page=30")
            check(status == 200, f"GitHub API {repo} -> {status}")
            cache[repo] = json.loads(body) if status == 200 else []
        rel = next((r for r in cache[repo] if not r["draft"] and tag.search(r["tag_name"])
                    and any(asset.search(a["name"]) for a in r["assets"])), None)
        check(rel is not None, f"{app}: release found ({rel and rel['tag_name']})")
        if rel:
            zip_asset = next(a for a in rel["assets"] if asset.search(a["name"]))
            status, _ = request(zip_asset["browser_download_url"], "HEAD")
            check(status == 200, f"{app}: {zip_asset['name']} download -> {status}")


def deployed(base):
    for page in INDEXABLE:
        url = base.rstrip("/") + "/" + page.removesuffix("index.html")
        status, body = request(url)
        check(status == 200 and body == (ROOT / page).read_bytes(), f"{url} -> {status}, bytes match repo")
    for ref in ["/assets/style.css", "/assets/site.js", "/assets/analytics.js", "/assets/consent.js", "/assets/icons/ohmyzip.png",
                "/assets/og/home.png", "/robots.txt", "/sitemap.xml", "/llms.txt",
                "/uiux/uiux.css", "/uiux/uiux.js", "/uiux/hero.js", "/uiux/decks/deck.css", "/uiux/decks/states.js",
                "/uiux/decks/heuristics.js", "/uiux/vendor/gsap.min.js",
                *("/" + p.relative_to(ROOT).as_posix() for p in sorted((ROOT / "uiux/guide").iterdir()))]:
        status, body = request(base.rstrip("/") + ref)
        check(status == 200 and body == (ROOT / ref.lstrip("/")).read_bytes(), f"{ref} -> {status}, bytes match repo")
    status, _ = request(base.rstrip("/") + "/no-such-page-check")
    check(status == 404, f"unknown path -> {status} (want 404)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", help="deployed site URL, e.g. https://servi.im")
    ap.add_argument("--offline", action="store_true", help="skip the GitHub release lookup")
    a = ap.parse_args()
    apps = apps_from_js()
    check(len(apps) > 0, f"site.js defines apps: {', '.join(apps)}")
    local(apps)
    metadata()
    if not a.offline:
        releases(apps)
        services()
    if a.base:
        deployed(a.base)
    print(f"\n{len(failures)} failure(s)")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
