#!/usr/bin/env python3
"""SEO, AEO, Accessibility, Performance, Pricing Integrity & Security audit tests."""

from __future__ import annotations

import json
import math
from pathlib import Path
import re
import subprocess
import sys
import unittest
import xml.etree.ElementTree as ET

TESTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TESTS_DIR.parent
PUBLIC_DIR = REPO_ROOT / "public"
FUNCTIONS_DIR = REPO_ROOT / "functions"
WORKERS_DIR = REPO_ROOT / "workers"
LAUNCH_DIR = REPO_ROOT / "launch-assets"

if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))

from local_dev_server import PeaksLocalServer
from test_site_rendering import ChromeCDP, PAGES

DISCLAIMER = "Starting prices shown. Final quote may vary by size, slope, snow depth, or condition."
PRICING_PAGES = ["index.html", "pricing.html", "booking.html", "terms.html", "llms.txt"]

SECRET_PATTERNS = [
    re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"ghp_[0-9A-Za-z]{20,}"),
    re.compile(r"sk-[0-9A-Za-z]{20,}"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
]

PHONE_PATTERN = re.compile(r"(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b")
AUTHORIZED_PHONE_DIGITS = "7196198309"
FAKE_ADDR_PATTERN = re.compile(r"\b123\s+(?:Main|Elm|Oak|Maple)\s+(?:St|Street|Ave|Rd)\b", re.IGNORECASE)
PLACEHOLDER_PATTERNS = [
    re.compile(r"\[Your Text", re.IGNORECASE),
    re.compile(r"\[Email Placeholder\]", re.IGNORECASE),
    re.compile(r"Drop your favorite project photo", re.IGNORECASE),
]


def parse_rgb(css_color: str) -> tuple[int, int, int, float]:
    m = re.match(r"rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)", css_color or "")
    if not m:
        return (0, 0, 0, 1.0)
    return int(m.group(1)), int(m.group(2)), int(m.group(3)), float(m.group(4) or 1.0)


def relative_luminance(rgb: tuple[int, int, int]) -> float:
    def chan(c: int) -> float:
        v = c / 255.0
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = rgb
    return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b)


def contrast_ratio(c1: tuple[int, int, int], c2: tuple[int, int, int]) -> float:
    l1 = relative_luminance(c1)
    l2 = relative_luminance(c2)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


def extract_jsonld_blocks(html_text: str) -> list[dict]:
    blocks = []
    for m in re.finditer(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>([\s\S]*?)</script>', html_text, re.IGNORECASE):
        raw = m.group(1).strip()
        if raw:
            blocks.append(json.loads(raw))
    return blocks


class TestSeoAeoAndSecurity(unittest.TestCase):
    def test_crawlability_metadata_and_jsonld(self) -> None:
        robots = PUBLIC_DIR / "robots.txt"
        sitemap = PUBLIC_DIR / "sitemap.xml"
        llms = PUBLIC_DIR / "llms.txt"
        self.assertTrue(robots.is_file(), "Missing public/robots.txt")
        self.assertTrue(sitemap.is_file(), "Missing public/sitemap.xml")
        self.assertTrue(llms.is_file(), "Missing public/llms.txt")

        robots_txt = robots.read_text(encoding="utf-8")
        self.assertIn("User-agent: *", robots_txt)
        self.assertIn("https://peakssolutions.company/sitemap.xml", robots_txt)
        self.assertNotRegex(robots_txt, r"(?im)^Disallow:\s*/\s*$")

        sm_root = ET.fromstring(sitemap.read_text(encoding="utf-8"))
        locs = [el.text.strip() for el in sm_root.iter() if el.tag.endswith("loc") and el.text]
        for expected_url in (
            "https://peakssolutions.company/",
            "https://peakssolutions.company/pricing.html",
            "https://peakssolutions.company/booking.html",
            "https://peakssolutions.company/hiring.html",
            "https://peakssolutions.company/terms.html",
            "https://peakssolutions.company/privacy.html",
            "https://peakssolutions.company/cookies.html",
        ):
            self.assertIn(expected_url, locs, f"Sitemap missing {expected_url}")

        llms_txt = llms.read_text(encoding="utf-8")
        for token in ("Peaks Exterior Solutions", "Wolf Ranch", "80924", "Starting at", DISCLAIMER, "peakssolutions.company"):
            self.assertIn(token, llms_txt)

        titles: set[str] = set()
        for html_name in ("index.html", "pricing.html", "booking.html", "hiring.html", "terms.html", "privacy.html", "cookies.html"):
            p = PUBLIC_DIR / html_name
            self.assertTrue(p.is_file(), f"Missing public/{html_name}")
            txt = p.read_text(encoding="utf-8")

            t_m = re.search(r"<title>([^<]+)</title>", txt, re.IGNORECASE)
            self.assertIsNotNone(t_m, f"Missing <title> in {html_name}")
            title = t_m.group(1).strip()
            self.assertNotIn(title, titles, f"Duplicate <title> across pages: {title}")
            titles.add(title)

            self.assertRegex(txt, r'<meta[^>]+name=["\']description["\'][^>]+content=["\'][^"\']{20,}["\']', f"Missing meta description in {html_name}")
            self.assertRegex(txt, r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']https://peakssolutions\.company/[^"\']*["\']', f"Missing canonical link in {html_name}")
            for og in ("og:title", "og:description", "og:url", "og:image", "og:type"):
                self.assertIn(og, txt, f"Missing {og} in {html_name}")

        # Validate JSON-LD @graph on index.html and pricing.html
        for ld_page in ("index.html", "pricing.html"):
            blocks = extract_jsonld_blocks((PUBLIC_DIR / ld_page).read_text(encoding="utf-8"))
            self.assertGreaterEqual(len(blocks), 1, f"Missing JSON-LD on {ld_page}")
            graph_nodes: list[dict] = []
            for b in blocks:
                if "@graph" in b and isinstance(b["@graph"], list):
                    graph_nodes.extend(b["@graph"])
                else:
                    graph_nodes.append(b)
            types: set[str] = set()
            for node in graph_nodes:
                t = node.get("@type")
                if isinstance(t, list):
                    types.update(t)
                elif isinstance(t, str):
                    types.add(t)
                # Ensure zero fake phone/streetAddress (only authorized real phone allowed)
                if "telephone" in node:
                    tel_digits = re.sub(r"\D", "", str(node["telephone"]))
                    if tel_digits.startswith("1") and len(tel_digits) == 11:
                        tel_digits = tel_digits[1:]
                    self.assertEqual(
                        tel_digits,
                        AUTHORIZED_PHONE_DIGITS,
                        f"Unauthorized telephone in JSON-LD on {ld_page}: {node['telephone']}",
                    )
                addr = node.get("address")
                if isinstance(addr, dict):
                    self.assertNotIn("streetAddress", addr, f"Unexpected streetAddress in JSON-LD on {ld_page}")

            self.assertTrue(
                "HomeAndConstructionBusiness" in types or "LocalBusiness" in types,
                f"{ld_page} JSON-LD missing LocalBusiness/HomeAndConstructionBusiness: {types}",
            )
            self.assertIn("OfferCatalog", types, f"{ld_page} JSON-LD missing OfferCatalog")
            self.assertIn("FAQPage", types, f"{ld_page} JSON-LD missing FAQPage")

    def test_deterministic_seo_a11y_and_performance_scores(self) -> None:
        # Check self-hosted WOFF2 fonts exist
        fonts_dir = PUBLIC_DIR / "assets" / "fonts"
        woff2_files = list(fonts_dir.glob("*.woff2")) if fonts_dir.is_dir() else []
        self.assertGreaterEqual(len(woff2_files), 2, "Expected self-hosted WOFF2 fonts in public/assets/fonts/")
        styles_txt = (PUBLIC_DIR / "styles.css").read_text(encoding="utf-8")
        self.assertIn("font-display: swap", styles_txt)

        # Total asset budget check
        js_css_bytes = sum(p.stat().st_size for p in list(PUBLIC_DIR.glob("*.css")) + list((PUBLIC_DIR / "js").glob("*.js")))
        self.assertLess(js_css_bytes, 300 * 1024, f"JS+CSS bundle too large: {js_css_bytes} bytes")

        with PeaksLocalServer(unconfigured=False) as srv, ChromeCDP() as cdp:
            cdp.set_viewport(1440, 900, mobile=False)
            for route in PAGES:
                cdp.navigate(f"{srv.base_url}{route}")
                audit = cdp.eval_js(
                    """(() => {
                      const htmlLang = document.documentElement.getAttribute('lang') || '';
                      const title = document.title || '';
                      const metaDesc = (document.querySelector('meta[name="description"]') || {}).content || '';
                      const canonical = (document.querySelector('link[rel="canonical"]') || {}).href || '';
                      const noindex = Array.from(document.querySelectorAll('meta[name="robots"]')).some(m => /noindex/i.test(m.content || ''));
                      const h1Count = document.querySelectorAll('h1').length;
                      const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).map(h => Number(h.tagName.slice(1)));
                      let skippedHeading = false;
                      for (let i = 1; i < headings.length; i++) {
                        if (headings[i] - headings[i - 1] > 1) skippedHeading = true;
                      }
                      const hasMain = Boolean(document.querySelector('main'));
                      const hasHeader = Boolean(document.querySelector('header'));
                      const hasNav = Boolean(document.querySelector('nav'));
                      const hasFooter = Boolean(document.querySelector('footer'));
                      const imgsMissingAlt = Array.from(document.querySelectorAll('img')).filter(img => !img.hasAttribute('alt')).length;
                      const unlabeledControls = Array.from(document.querySelectorAll('input, select, textarea')).filter(el => {
                        if (el.type === 'hidden') return false;
                        if (el.getAttribute('aria-hidden') === 'true' || el.tabIndex === -1) return false;
                        if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return false;
                        if (el.id && document.querySelector(`label[for="${el.id}"]`)) return false;
                        if (el.closest('label')) return false;
                        return true;
                      }).length;
                      const unnamedButtons = Array.from(document.querySelectorAll('button')).filter(b => {
                        return !(b.textContent || '').trim() && !b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby');
                      }).length;
                      const viewport = (document.querySelector('meta[name="viewport"]') || {}).content || '';
                      const blockingHeadScripts = Array.from(document.head.querySelectorAll('script[src]')).filter(s => !s.defer && !s.async && s.type !== 'module').length;
                      const bodyCs = getComputedStyle(document.body);
                      const h1 = document.querySelector('h1');
                      const h1Cs = h1 ? getComputedStyle(h1) : null;
                      const navEntry = performance.getEntriesByType('navigation')[0];
                      const loadMs = navEntry ? navEntry.loadEventEnd - navEntry.startTime : 0;
                      const extFonts = performance.getEntriesByType('resource').filter(r => /fonts\\.googleapis\\.com|fonts\\.gstatic\\.com/.test(r.name)).length;
                      return {
                        htmlLang, title, metaDesc, canonical, noindex, h1Count, skippedHeading,
                        hasMain, hasHeader, hasNav, hasFooter, imgsMissingAlt, unlabeledControls, unnamedButtons,
                        viewport, blockingHeadScripts,
                        bodyColor: bodyCs.color, bodyBg: bodyCs.backgroundColor,
                        h1Color: h1Cs ? h1Cs.color : '',
                        loadMs, extFonts,
                      };
                    })()"""
                )

                # Compute deterministic SEO score (0..100)
                seo_score = 100
                if not audit["htmlLang"]:
                    seo_score -= 10
                if not audit["title"]:
                    seo_score -= 20
                if len(audit["metaDesc"]) < 20:
                    seo_score -= 15
                if not audit["canonical"]:
                    seo_score -= 15
                if audit["noindex"]:
                    seo_score -= 40
                if audit["h1Count"] != 1:
                    seo_score -= 15
                if "width=device-width" not in audit["viewport"]:
                    seo_score -= 10
                self.assertGreaterEqual(seo_score, 90, f"[{route}] SEO score {seo_score} < 90: {audit}")

                # Compute deterministic Accessibility score (0..100)
                a11y_score = 100
                if not (audit["hasMain"] and audit["hasHeader"] and audit["hasNav"] and audit["hasFooter"]):
                    a11y_score -= 10
                if audit["h1Count"] != 1:
                    a11y_score -= 10
                if audit["imgsMissingAlt"] > 0:
                    a11y_score -= 15
                if audit["unlabeledControls"] > 0:
                    a11y_score -= 20
                if audit["unnamedButtons"] > 0:
                    a11y_score -= 15
                if re.search(r"user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?", audit["viewport"], re.I):
                    a11y_score -= 15
                body_fg = parse_rgb(audit["bodyColor"])[:3]
                body_bg = parse_rgb(audit["bodyBg"])[:3]
                if contrast_ratio(body_fg, body_bg) < 4.5:
                    a11y_score -= 20
                self.assertGreaterEqual(a11y_score, 90, f"[{route}] Accessibility score {a11y_score} < 90: {audit}")

                # Compute deterministic Performance score (0..100)
                perf_score = 100
                if audit["extFonts"] > 0:
                    perf_score -= 25
                if audit["blockingHeadScripts"] > 0:
                    perf_score -= 20
                if audit["loadMs"] > 2000:
                    perf_score -= 15
                self.assertGreaterEqual(perf_score, 85, f"[{route}] Performance score {perf_score} < 85: {audit}")

    def test_pricing_integrity_prohibited_content_and_secrets_hygiene(self) -> None:
        # 1. Verbatim disclaimer on required pages and pricing engine
        for rel in PRICING_PAGES:
            p = PUBLIC_DIR / rel
            self.assertTrue(p.is_file(), f"Missing {p}")
            self.assertIn(DISCLAIMER, p.read_text(encoding="utf-8"), f"Verbatim disclaimer missing in public/{rel}")

        pricing_js = FUNCTIONS_DIR / "lib" / "pricing.js"
        self.assertTrue(pricing_js.is_file(), "Missing functions/lib/pricing.js")
        self.assertIn(DISCLAIMER, pricing_js.read_text(encoding="utf-8"))

        # 2. Every advertised Peaks price figure in public HTML/llms.txt must say "Starting at"
        # Exceptions: "$15" Neighbor Referral Credit ("$15 off for both neighbors") and explicit competitor comparison citations.
        competitor_markers = ("augusta", "kaleo", "competitor", "retainer", "other local", "typical", "single-bin", "vs.", "vs ")
        for rel in ("index.html", "pricing.html", "llms.txt"):
            lines = (PUBLIC_DIR / rel).read_text(encoding="utf-8").splitlines()
            for idx, line in enumerate(lines, start=1):
                if "$" not in line:
                    continue
                # Strip HTML tags and check visible price tokens like $35, $99/mo, $179/mo
                stripped = re.sub(r"<[^>]+>", " ", line)
                # Skip JSON-LD lines where description already states Starting at or priceCurrency/price
                if '"price":' in line or '"priceRange"' in line:
                    continue
                if not re.search(r"\$\d", stripped):
                    continue
                low = stripped.lower()
                # Allow referral credit line
                if "15" in stripped and ("neighbor" in low or "referral" in low or "both" in low):
                    continue
                # Allow explicit competitor citations
                if any(marker in low for marker in competitor_markers):
                    continue
                # Look at current line + 1 line before/after in case HTML spans lines
                window = " ".join(lines[max(0, idx - 2) : min(len(lines), idx + 1)])
                window_clean = re.sub(r"<[^>]+>", " ", window)
                self.assertIn(
                    "Starting at",
                    window_clean,
                    f"Price figure without 'Starting at' in public/{rel}:{idx}: {stripped.strip()}",
                )

        # 3. Scan public/, functions/, workers/, launch-assets/, README.md for prohibited strings & secrets
        scan_roots = [PUBLIC_DIR, FUNCTIONS_DIR, WORKERS_DIR, LAUNCH_DIR]
        text_exts = {".html", ".css", ".js", ".mjs", ".ts", ".json", ".jsonc", ".md", ".txt", ".xml", ".svg", ".sql"}
        files_to_scan: list[Path] = []
        for root in scan_roots:
            if root.is_dir():
                for p in root.rglob("*"):
                    if p.is_file() and p.suffix.lower() in text_exts:
                        files_to_scan.append(p)
        readme = REPO_ROOT / "README.md"
        if readme.is_file():
            files_to_scan.append(readme)

        for p in files_to_scan:
            content = p.read_text(encoding="utf-8", errors="replace")
            rel_str = str(p.relative_to(REPO_ROOT))

            # No Wix, Playwright, Selenium
            low = content.lower()
            self.assertNotIn("wixsite", low, f"Prohibited Wix reference in {rel_str}")
            self.assertNotRegex(low, r"\bwix\b", f"Prohibited Wix reference in {rel_str}")
            self.assertNotIn("playwright", low, f"Prohibited Playwright reference in {rel_str}")
            self.assertNotIn("selenium", low, f"Prohibited Selenium reference in {rel_str}")

            # No fake phone numbers or fake addresses or leftover placeholders
            for m in PHONE_PATTERN.finditer(content):
                digits = re.sub(r"\D", "", m.group(0))
                if digits.startswith("1") and len(digits) == 11:
                    digits = digits[1:]
                self.assertEqual(
                    digits,
                    AUTHORIZED_PHONE_DIGITS,
                    f"Unauthorized/fabricated phone number {m.group(0)!r} in {rel_str}",
                )
            self.assertNotRegex(content, r"\b(?:\d{3}[-.\s])?555[-.\s]\d{4}\b", f"Fake 555 phone in {rel_str}")
            self.assertIsNone(FAKE_ADDR_PATTERN.search(content), f"Fabricated street address in {rel_str}")
            for pat in PLACEHOLDER_PATTERNS:
                self.assertIsNone(pat.search(content), f"Leftover placeholder ({pat.pattern}) in {rel_str}")

            # No raw secrets
            for sec_pat in SECRET_PATTERNS:
                self.assertIsNone(sec_pat.search(content), f"Possible committed secret matching {sec_pat.pattern} in {rel_str}")

        # 4. Guard unsupported Cloudflare-only globals in functions/
        if FUNCTIONS_DIR.is_dir():
            for js_file in FUNCTIONS_DIR.rglob("*.js"):
                txt = js_file.read_text(encoding="utf-8")
                for bad_global in ("HTMLRewriter", "caches.default", "crypto.subtle"):
                    if bad_global in txt:
                        self.assertIn(
                            "typeof",
                            txt,
                            f"Unguarded Cloudflare-only global {bad_global} in {js_file.relative_to(REPO_ROOT)}",
                        )

        # 5. Git ls-files: confirm .env is NOT tracked (never read/print .env)
        tracked = subprocess.check_output(["git", "ls-files"], cwd=str(REPO_ROOT), text=True).splitlines()
        self.assertNotIn(".env", tracked, ".env must NEVER be tracked by git")


if __name__ == "__main__":
    unittest.main(verbosity=2)
