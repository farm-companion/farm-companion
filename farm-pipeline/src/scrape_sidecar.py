#!/usr/bin/env python3
"""Farm website scrape sidecar (Slice 1 of the content-backfill plan).

Produces a CLEAN MARKDOWN corpus per farm for the TypeScript enrichment stage
to ground descriptions against. This script does ONE thing: fetch the farm's
own site and emit observed text. It NEVER invents, summarises, or calls an LLM.
All structuring + validation + DB writes happen downstream in TS.

Reads  : farm-frontend/.enrichment/_targets.json  (from export-targets.ts)
Writes : farm-frontend/.enrichment/<slug>.json     (one corpus artifact per farm)

Usage:
    .venv/bin/python src/scrape_sidecar.py [--limit=N] [--max-age-days=14] \
        [--input=PATH] [--out-dir=PATH] [--min-delay=2.0]
"""
import argparse
import asyncio
import json
import os
import re
import subprocess
import tempfile
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

USER_AGENT = os.environ.get(
    "PIPELINE_USER_AGENT",
    # No personal contact in code; set PIPELINE_USER_AGENT in .env to add one.
    "FarmCompanion-Pipeline/1.0 (+https://www.farmcompanion.co.uk)",
)

# Internal pages worth pulling in for more grounded facts (about/produce/hours).
LINK_KEYWORDS = re.compile(r"(about|our-?story|produce|product|shop|visit|hours|opening|stock|farm)", re.I)


# --- pure helpers (unit-tested in scrape_sidecar_test.py) ---

def _host(url: str) -> str:
    return urlparse(url).netloc.lower().removeprefix("www.")


def same_domain(base: str, url: str) -> bool:
    return _host(base) == _host(url)


def pick_internal_links(base_url: str, hrefs, cap: int = 4):
    base_norm = base_url.rstrip("/")
    out, seen = [], set()
    for href in hrefs:
        if not href or not isinstance(href, str):
            continue
        absolute = urljoin(base_url, href)
        norm = absolute.rstrip("/")
        if norm == base_norm or norm in seen:
            continue
        if not same_domain(base_url, absolute):
            continue
        if not LINK_KEYWORDS.search(urlparse(absolute).path):
            continue
        seen.add(norm)
        out.append(absolute)
        if len(out) >= cap:
            break
    return out


def clean_markdown(md: str) -> str:
    lines = [ln.rstrip() for ln in (md or "").splitlines()]
    text = "\n".join(lines)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def build_artifact(slug, website, status, markdown, http_status, final_url, pages, error, html=None):
    return {
        "html": html,
        "schemaVersion": 1,
        "slug": slug,
        "website": website,
        "fetchedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "status": status,
        "httpStatus": http_status,
        "finalUrl": final_url,
        "markdown": markdown,
        "markdownChars": len(markdown or ""),
        "pagesCrawled": pages,
        "error": error,
    }


_DROP_BLOCKS = re.compile(r"<(script|style|noscript|svg|nav|footer|header|template)\b.*?</\1\s*>", re.I | re.S)
_ENTITIES = {"&amp;": "&", "&nbsp;": " ", "&quot;": '"', "&#39;": "'", "&rsquo;": "\u2019", "&lt;": "<", "&gt;": ">"}


def html_to_text(html: str) -> str:
    """Visible page text: chrome (nav/header/footer) and code removed, so keyword
    rules downstream only ever see what the farm wrote as content."""
    text = _DROP_BLOCKS.sub(" ", html or "")
    text = re.sub(r"<!--.*?-->", " ", text, flags=re.S)
    text = re.sub(r"<(br|/p|/div|/li|/h[1-6])\b[^>]*>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    for k, v in _ENTITIES.items():
        text = text.replace(k, v)
    text = re.sub(r"[ \t]+", " ", text)
    return clean_markdown("\n".join(ln.strip() for ln in text.splitlines()))


def extract_hrefs(html: str):
    return re.findall(r"""<a\b[^>]*?href=["']([^"']+)["']""", html or "", re.I)


class _Page:
    def __init__(self, url, html, error=None):
        self.url, self.html, self.error_message = url, html, error
        self.success = bool(html) and error is None
        self.status_code = 200 if self.success else None
        self.markdown = html_to_text(html) if html else ""
        self.links = {"internal": [{"href": h} for h in extract_hrefs(html)]}


class ScraplingCrawler:
    """Same arun() shape scrape_one() expects from crawl4ai, backed by the
    Scrapling CLI (uv tool). One plain HTTP GET per page; no JS engine."""
    def __init__(self, bin_path="scrapling", timeout=30):
        self.bin, self.timeout = bin_path, timeout

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def arun(self, url, config=None):
        return await asyncio.to_thread(self._get, url)

    def _get(self, url):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "page.html"
            try:
                proc = subprocess.run(
                    [self.bin, "extract", "get", url, str(out), "--impersonate", "chrome", "--timeout", str(self.timeout)],
                    capture_output=True, text=True, timeout=self.timeout + 15,
                )
            except subprocess.TimeoutExpired:
                return _Page(url, "", "timeout")
            if proc.returncode != 0 or not out.exists():
                tail = (proc.stderr or "").strip().splitlines()[-1:] or ["fetch failed"]
                return _Page(url, "", tail[0][:200])
            return _Page(url, out.read_text(encoding="utf-8", errors="replace"))


# --- crawl orchestration ---

def _md_text(result) -> str:
    md = getattr(result, "markdown", "") or ""
    if isinstance(md, str):
        return md
    return getattr(md, "raw_markdown", "") or getattr(md, "fit_markdown", "") or ""


def _hrefs(result):
    links = getattr(result, "links", None) or {}
    if isinstance(links, dict):
        return [l.get("href") for l in links.get("internal", []) if isinstance(l, dict)]
    return []


ROBOTS_TIMEOUT = 15


def _fetch_robots(url: str, timeout: float) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read(512_000).decode("utf-8", errors="replace")


def robots_allows(url: str, fetch=_fetch_robots) -> bool:
    # RobotFileParser.read() has no timeout: one server that accepted the
    # connection and never answered stalled a 1,146-farm run for over an hour
    # (29 Nov 2026). Fetch with a timeout, then parse.
    rp = RobotFileParser()
    try:
        rp.parse(fetch(urljoin(url, "/robots.txt"), ROBOTS_TIMEOUT).splitlines())
    except urllib.error.HTTPError as e:
        return e.code not in (401, 403)  # stdlib rule: auth-walled robots means disallow all
    except Exception:
        return True  # robots unreachable: proceed (we stay polite via delay)
    return rp.can_fetch(USER_AGENT, url)


def is_fresh(path: Path, max_age_days: float) -> bool:
    if not path.exists():
        return False
    age_days = (datetime.now().timestamp() - path.stat().st_mtime) / 86400
    return age_days < max_age_days


def _write(path: Path, artifact: dict):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(artifact, ensure_ascii=False, indent=2), encoding="utf-8")


async def scrape_one(crawler, run_config, target, out_dir: Path, max_age_days: float):
    slug = target["slug"]
    website = target.get("website")
    artifact_path = out_dir / f"{slug}.json"

    if is_fresh(artifact_path, max_age_days):
        return "cached"
    if not website:
        _write(artifact_path, build_artifact(slug, website, "no_website", "", None, None, 0, None))
        return "no_website"
    if not robots_allows(website):
        _write(artifact_path, build_artifact(slug, website, "robots_blocked", "", None, website, 0, None))
        return "robots_blocked"

    try:
        home = await crawler.arun(url=website, config=run_config)
        if not getattr(home, "success", False):
            _write(artifact_path, build_artifact(slug, website, "fetch_error", "", getattr(home, "status_code", None), website, 0, getattr(home, "error_message", "fetch failed")))
            return "fetch_error"

        parts = [_md_text(home)]
        pages = 1
        for link in pick_internal_links(website, _hrefs(home), cap=4):
            try:
                sub = await crawler.arun(url=link, config=run_config)
                if getattr(sub, "success", False):
                    parts.append(_md_text(sub))
                    pages += 1
            except Exception:
                pass  # one bad sub-page must not sink the whole farm

        markdown = clean_markdown("\n\n".join(p for p in parts if p))
        status = "ok" if len(markdown) >= 200 else "empty"
        _write(artifact_path, build_artifact(slug, website, status, markdown, getattr(home, "status_code", 200), getattr(home, "url", website), pages, None, getattr(home, "html", None)))
        return status
    except Exception as e:  # noqa: BLE001 - record, never crash the batch
        _write(artifact_path, build_artifact(slug, website, "fetch_error", "", None, website, 0, str(e)))
        return "fetch_error"


async def run(args):

    targets = json.loads(Path(args.input).read_text(encoding="utf-8"))
    scrapeable = [t for t in targets if t.get("scrape")]
    if args.limit:
        scrapeable = scrapeable[: args.limit]
    out_dir = Path(args.out_dir)

    print(f"sidecar: {len(scrapeable)} scrapeable targets (of {len(targets)}); out={out_dir}")
    counts = {}
    if args.engine == "crawl4ai":
        from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig
        crawler_cm = AsyncWebCrawler(config=BrowserConfig(headless=True, user_agent=USER_AGENT))
        run_config = CrawlerRunConfig(page_timeout=30000)
    else:
        crawler_cm, run_config = ScraplingCrawler(), None
    async with crawler_cm as crawler:
        for i, t in enumerate(scrapeable, 1):
            status = await scrape_one(crawler, run_config, t, out_dir, args.max_age_days)
            counts[status] = counts.get(status, 0) + 1
            print(f"  [{i}/{len(scrapeable)}] {t['slug']}: {status}")
            if status not in ("cached", "no_website") and i < len(scrapeable):
                await asyncio.sleep(args.min_delay)
    print(f"sidecar done: {counts}")


def main():
    here = Path(__file__).resolve().parent
    default_enrich = here.parent.parent / "farm-frontend" / ".enrichment"
    p = argparse.ArgumentParser(description="Farm website scrape sidecar")
    p.add_argument("--limit", type=int, default=None)
    p.add_argument("--engine", choices=["scrapling", "crawl4ai"], default="scrapling")
    p.add_argument("--max-age-days", type=float, default=14.0)
    p.add_argument("--min-delay", type=float, default=2.0)
    p.add_argument("--input", default=str(default_enrich / "_targets.json"))
    p.add_argument("--out-dir", default=str(default_enrich))
    asyncio.run(run(p.parse_args()))


if __name__ == "__main__":
    main()
