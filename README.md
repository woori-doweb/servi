# servi.im

Static site for <https://servi.im> — a home for the programs, utilities, services and solutions we build.
No build step: the repository root is the web root.

```
index.html            product list (cards filtered by category)
ohmyzip/index.html    ohmyZip page
ohmypic/index.html    ohMypic page
wstidy/index.html     wstidy page (source in apps/wstidy, releases tagged wstidy-v* in this repository)
apps/                 program sources (not served)
dojang/index.html     ohMySign page (web service; source is private, so no repository links)
studio/index.html     ohMyPPT page (login-gated web service at https://studio.servi.im/; no repository links)
uiux/                 UI/UX 팁: index.html, uiux.css, uiux.js (page), hero.js (motion player), decks/ (generated), vendor/gsap.min.js
privacy/index.html    privacy policy (operator servi, woorimro@gmail.com) with the cookie settings button
404.html              not-found page (wire it as the server's 404 document)
assets/               style.css, site.js, analytics.js, consent.js, visitors.js, favicon.svg, icons/
assets/og/            1200x630 social preview images, assets/logo-512.png (Organization logo)
robots.txt, sitemap.xml, llms.txt
scripts/check_site.py site check (not served)
scripts/visitor_count.py daily visitor count, runs on the server from cron (not served)
scripts/make_images.py regenerates assets/og/*.png and the logo (not served)
scripts/build_uiux.py  regenerates uiux/decks/ and uiux/vendor/ from the motion deck exports (not served)
```

## Downloads

Download buttons link to the GitHub release page in plain HTML, so they work without JavaScript.
`assets/site.js` asks the GitHub API for the newest release whose tag matches the app (`APPS` table) and
rewrites the buttons to the direct zip asset (`win-x64.zip`; `win.zip` for wstidy), filling in version, size, date and the SHA-256 link.
New releases appear on the site without a redeploy.

## Analytics and consent

Google Analytics 4 (`G-L2JC38M4HL`) loads only on `servi.im` and only after the visitor clicks "동의" in the
cookie banner (`assets/consent.js`). Before that no Google tag is requested. The choice is stored in localStorage
(`servi:consent`); the footer "쿠키 설정" button reopens the banner. Withdrawal stops sending immediately
(`ga-disable-<ID>`, `analytics_storage: denied`) and deletes the `_ga` cookies. Consent Mode v2 ad signals stay denied.
Events (`download_click`, `service_open` for web-service 「바로 쓰기」 links with `data-service`, `release_notes_click`, `git_clone_copy`, `category_filter`, `faq_open`, `uiux_copy` for the UI/UX 팁 copy buttons) go through `track()`.
If what analytics collects changes, update `privacy/index.html` and bump `VERSION` in `assets/analytics.js` so
visitors are asked again. Every page must load `/assets/consent.js` and link `/privacy/`.

The server CSP must allow `https://www.googletagmanager.com` in `script-src`, and
`https://www.googletagmanager.com https://*.google-analytics.com https://*.google.com https://*.g.doubleclick.net`
in `img-src` and `connect-src`.

## Daily visitor count

Every footer shows 「오늘 방문자 N명」 next to the copyright: `<span data-visitors hidden></span>` filled by
`assets/visitors.js` from `/visitors.json`. The server writes that file every 5 minutes with
`scripts/visitor_count.py`, which reads the servi.im access log and counts distinct IP + User-Agent pairs that
since 00:00 Korea time loaded a page (GET 200/304 of a directory or `.html`) and also fetched at least one other file
(GET 200/304; every response is `no-cache`, so real browsers always leave such a line, HTML-only scanners do not),
skipping bots, previews, monitors and scripts. It runs as root in a folder `servi` can write, so it sets the file
mode through the open fd, never by path. It covers every request the servi.im vhost logs, `/image-prompt/` included. No cookie or storage, consent-free;
the privacy policy lists the count as a use of the server access log. The count stays hidden when the file is
missing, is not for today (KST) or cannot be read, so local previews show nothing.

Server setup (root, the access log is root-only):

```
install -m 755 scripts/visitor_count.py /usr/local/bin/servi-visitor-count
echo '*/5 * * * * root /usr/local/bin/servi-visitor-count >/dev/null' > /etc/cron.d/servi-visitors
```

The CSP `connect-src` must include `'self'` for the fetch. A content deploy replaces the web root and drops
`visitors.json`; the next cron run writes it again.

## UI/UX 팁 (/uiux/)

The hero plays two motion decks exported as standalone slide shows (fixed 1920x1080 canvas, GSAP 3).
The site CSP allows styles only from files, so the decks cannot be iframed or shipped as exported:
`python -X utf8 scripts/build_uiux.py <decks-dir>` moves every inline `style=""` into generated classes
(`uiux/decks/<deck>.css`), rewrites `design.css` for a shadow root (`uiux/decks/deck.css`) and writes the
slides as ES modules (`uiux/decks/<deck>.js`). `uiux/hero.js` renders them in a shadow root, scales them to the
page, and keeps the decks' entrance and transition motion; speaker notes become the readable caption. Autoplay
stops while the player is off screen, hovered or focused, and `prefers-reduced-motion` shows still slides.
Do not edit `uiux/decks/` by hand; re-run the script. GSAP is under its Standard License
(`uiux/vendor/licenses/`, header kept). Glossary content, FAQ and the `DefinedTermSet` JSON-LD are in
`uiux/index.html`; every `data-term` element must have an `id` (check_site verifies the anchors).

## 이미지프롬프트 (/image-prompt/)

`/image-prompt/` is not in this repository. It is a separate login-gated service (course students sign in with
name and the last 4 phone digits) that the server proxies under the same host; its content must never be committed here.
The pages only link to it from the nav (`이미지프롬프트`) and `robots.txt` disallows it. Do not add it to `sitemap.xml`
or `llms.txt`; `scripts/check_site.py` skips it in the local link check and asserts every nav links it.

## ohMyPPT (studio.servi.im)

A separate login-gated web service on its own host (course students sign in with name and the last 4 phone digits,
the same roster as 이미지프롬프트). This site only introduces it: a `solution` card on the home page, `/studio/`, and a
nav link `ohMyPPT` on every page that opens `https://studio.servi.im/` in a new tab. The nav link is `hide-mobile`
(at 390 px it wraps the nav onto two lines, even with the short name); on phones the home card and `/studio/` link it. The service has no
JSON-LD of its own, so `WebApplication` here carries only the facts the service owner gave (no price, no engine
details, no numbers). `scripts/check_site.py` asserts the nav link on every page. The icon is the ohMy
family character (body and face from ohMySign's `logo.svg`) with a presentation screen, drawn by
`scripts/make_images.py` (the service ships none). `/studio/` kept its address when the product was renamed to ohMyPPT (2026-12-02).

## Adding a product

1. Copy an `<article class="card">` in `index.html`; set `data-cat` to `utility`, `program`, `service` or `solution`.
2. Add `<name>/index.html` (copy an existing product page) and an icon in `assets/icons/`.
   Update its title, description, canonical/og:url, the `SoftwareApplication`/`BreadcrumbList` JSON-LD and the FAQ.
   A web service uses `WebApplication` (url = the service address, `operatingSystem` 웹 브라우저) and a
   「바로 쓰기」 button to the service instead of download/release buttons (see `dojang/index.html`).
   A product whose source is private gets no GitHub or `git clone` links; list it in `PRIVATE` in `scripts/check_site.py`.
   The `FAQPage` questions must be the same, in the same order, as the visible `<summary>` items.
3. Add the product to `CARDS` in `scripts/make_images.py`, run it, and point `og:image` at `assets/og/<name>.png`.
4. If it ships GitHub releases, add an entry to `APPS` in `assets/site.js` and use `data-download="<id>"`.
5. Add the page to `sitemap.xml` (with `lastmod`), to the home `ItemList` JSON-LD, and a line to `llms.txt`.
6. `python -X utf8 scripts/check_site.py` must end with `0 failure(s)`.

## Check

```
python -X utf8 scripts/check_site.py                         # local links, sitemap, release lookup
python -X utf8 scripts/check_site.py --base https://servi.im  # plus the deployed site (bytes match, 404)
```

## Deploy

Serve the repository root as static files (exclude `.git/`, `scripts/`, `apps/`, `README.md`).
`404.html` is the error document for unknown paths. Update by `git pull` in the web root or by copying the tree.
