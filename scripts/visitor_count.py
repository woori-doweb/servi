#!/usr/bin/python3
"""servi.im daily visitor count. Runs on the web server every 5 minutes; not served.

Reads the servi.im vhost access log (Apache "combined" format, both :80 and :443 write it) and writes how many
distinct visitors loaded a page today (Korea time) into the web root as /visitors.json:

    {"date": "2026-11-19", "today": 123, "updated": "2026-11-19T17:25:03+09:00"}

A visitor is one IP address + User-Agent pair that, on the same day, has at least one page view (a GET answered
200 or 304 for a directory or .html path) and also fetched at least one other file (CSS, JS, image, /visitors.json;
GET 200/304). Every response is `Cache-Control: no-cache`, so a real browser leaves a 200 or 304 line for its
subresources even on a repeat visit; scanners and link checkers that fake a browser User-Agent fetch the HTML only.
Requests whose User-Agent is empty or looks like a bot, link preview, monitor or script are skipped.
Only the number is written; addresses stay in memory for the run. Python 3.9 (EL9 system python).
A content deploy replaces the web root and drops the file; the next run (at most 5 minutes) writes it again,
and until then the footer simply hides the count.
"""
import argparse
import datetime
import glob
import json
import os
import re
import sys
import tempfile

KST = datetime.timezone(datetime.timedelta(hours=9))
MONTHS = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}
LINE = re.compile(r'^(\S+) \S+ \S+ \[(\d{2})/(\w{3})/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})\] '
                  r'"(\S+) (\S+)[^"]*" (\d{3}) \S+ "(?:[^"\\]|\\.)*" "((?:[^"\\]|\\.)*)"')
BOT = re.compile(r"bot|crawl|spider|slurp|scrap|preview|fetch|monitor|check|verify|curl|wget|python|httpx|"
                 r"go-http|java/|okhttp|axios|undici|headless|lighthouse|facebookexternalhit|yeti|daum/|daumoa", re.I)


def is_page(path):
    path = path.split("?", 1)[0]
    last = path.rsplit("/", 1)[-1]
    return path.startswith("/") and (last == "" or last.endswith(".html") or "." not in last)


def visitors(lines, day):
    """distinct IP + User-Agent pairs with a page view and a subresource fetch on `day` (a KST date)"""
    pages, files = set(), set()
    for line in lines:
        m = LINE.match(line)
        if not m:
            continue
        ip, dd, mon, yyyy, hh, mi, ss, sign, oh, om, method, path, status, ua = m.groups()
        if method != "GET" or status not in ("200", "304") or ua in ("", "-") or BOT.search(ua):
            continue
        offset = datetime.timedelta(hours=int(oh), minutes=int(om)) * (1 if sign == "+" else -1)
        at = datetime.datetime(int(yyyy), MONTHS.get(mon, 1), int(dd), int(hh), int(mi), int(ss),
                               tzinfo=datetime.timezone(offset))
        if at.astimezone(KST).date() == day:
            (pages if is_page(path) else files).add((ip, ua))
    return len(pages & files)


def log_lines(log, since):
    """the current log, plus the newest rotated one (`<log>-YYYYMMDD`) if it was still written after `since`"""
    files = [log]
    rotated = sorted(glob.glob(glob.escape(log) + "-[0-9]*[0-9]"))
    if rotated and os.path.getmtime(rotated[-1]) >= since.timestamp():
        files.insert(0, rotated[-1])
    for name in files:
        try:
            with open(name, encoding="utf-8", errors="replace") as f:
                yield from f
        except FileNotFoundError:
            continue


def write_json(out, data):
    """atomic replace. Runs as root in a folder another user can write: change the mode through the open fd, never
    by path (a path chmod follows a symlink swapped in after mkstemp); mkstemp, replace and unlink do not follow one"""
    folder = os.path.dirname(os.path.abspath(out))
    fd, tmp = tempfile.mkstemp(dir=folder, prefix=".visitors-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            os.fchmod(f.fileno(), 0o644)
            json.dump(data, f, ensure_ascii=False)
        os.replace(tmp, out)
    except BaseException:
        os.unlink(tmp)
        raise


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--log", default="/var/log/httpd/servi.im-access.log")
    ap.add_argument("--out", default="/home/servi/www/visitors.json")
    ap.add_argument("--now", help="ISO time to count for instead of the clock (tests)")
    args = ap.parse_args()
    now = datetime.datetime.fromisoformat(args.now) if args.now else datetime.datetime.now(KST)
    now = now.astimezone(KST)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    count = visitors(log_lines(args.log, start), now.date())
    write_json(args.out, {"date": now.date().isoformat(), "today": count,
                          "updated": now.replace(microsecond=0).isoformat()})
    print(f"{now.date()} {count}")


if __name__ == "__main__":
    sys.exit(main())
