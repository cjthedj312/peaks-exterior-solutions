#!/usr/bin/env python3
"""Gate 2 regression tests covering API security/boundaries, links, QR structure, and discovered defects."""

from __future__ import annotations

import base64
import html.parser
import json
import os
from pathlib import Path
import re
import sys
import unittest
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

os.environ["NO_PROXY"] = "localhost,127.0.0.1"
os.environ["no_proxy"] = "localhost,127.0.0.1"

TESTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TESTS_DIR.parent
PUBLIC_DIR = REPO_ROOT / "public"
LAUNCH_DIR = REPO_ROOT / "launch-assets"

if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))

from local_dev_server import PeaksLocalServer
from test_site_rendering import ChromeCDP

_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
TINY_JPG_B64 = base64.b64encode(
    b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
).decode("ascii")


def http_req(
    url: str,
    method: str = "GET",
    json_body: object = None,
    raw_body: bytes | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, str], bytes]:
    hdrs = dict(headers or {})
    data = raw_body
    if json_body is not None:
        data = json.dumps(json_body).encode("utf-8")
        hdrs.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with _OPENER.open(req, timeout=15) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, {k.lower(): v for k, v in err.headers.items()}, err.read()


class _AttrCollector(html.parser.HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.refs: list[tuple[str, str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for k, v in attrs:
            if k in ("href", "src") and v is not None:
                self.refs.append((tag, k, v))


class TestGate2Regressions(unittest.TestCase):
    def test_api_oversize_malformed_referer_and_booking_photo_bounds(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv:
            hdrs = {"Origin": srv.base_url}

            # Oversize > 1.6 MB on /api/chat and /api/booking -> 413
            big_chat = json.dumps({"message": "A" * 1700000}).encode("utf-8")
            st_c, _, _ = http_req(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers={**hdrs, "Content-Type": "application/json"},
                raw_body=big_chat,
            )
            self.assertEqual(st_c, 413)

            big_book = json.dumps({
                "name": "Jordan",
                "address": "9200 Wolf Ranch Pkwy, CO 80924",
                "service": "Snow",
                "email": "j@example.com",
                "notes": "B" * 1700000,
            }).encode("utf-8")
            st_b, _, _ = http_req(
                f"{srv.base_url}/api/booking",
                method="POST",
                headers={**hdrs, "Content-Type": "application/json"},
                raw_body=big_book,
            )
            self.assertEqual(st_b, 413)

            # Oversize > 32 KB on /api/hiring -> 413
            big_hire = json.dumps({
                "name": "Sam",
                "email": "sam@example.com",
                "availability": "Weekends",
                "parentApproved": True,
                "notes": "C" * 34000,
            }).encode("utf-8")
            st_h, _, _ = http_req(
                f"{srv.base_url}/api/hiring",
                method="POST",
                headers={**hdrs, "Content-Type": "application/json"},
                raw_body=big_hire,
            )
            self.assertEqual(st_h, 413)

            # /api/booking 4 photos & invalid image/svg+xml MIME -> 400
            photos_4 = [
                {"name": f"p{i}.jpg", "mimeType": "image/jpeg", "dataUrl": f"data:image/jpeg;base64,{TINY_JPG_B64}"}
                for i in range(4)
            ]
            st_4, _, _ = http_req(
                f"{srv.base_url}/api/booking",
                method="POST",
                headers=hdrs,
                json_body={
                    "name": "Jordan",
                    "address": "9200 Wolf Ranch Pkwy, CO 80924",
                    "service": "Snow",
                    "email": "j@example.com",
                    "photos": photos_4,
                },
            )
            self.assertEqual(st_4, 400)

            st_svg, _, _ = http_req(
                f"{srv.base_url}/api/booking",
                method="POST",
                headers=hdrs,
                json_body={
                    "name": "Jordan",
                    "address": "9200 Wolf Ranch Pkwy, CO 80924",
                    "service": "Snow",
                    "email": "j@example.com",
                    "photos": [
                        {"name": "x.svg", "mimeType": "image/svg+xml", "dataUrl": "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="}
                    ],
                },
            )
            self.assertEqual(st_svg, 400)

            # Malformed / empty / non-object JSON -> 400; Referer-only & Sec-Fetch-Site cross-site -> 403
            for ep in ("/api/chat", "/api/booking", "/api/hiring"):
                for raw in (b"{bad", b"", b"[]", b"null"):
                    st, _, _ = http_req(
                        f"{srv.base_url}{ep}",
                        method="POST",
                        headers={**hdrs, "Content-Type": "application/json"},
                        raw_body=raw,
                    )
                    self.assertEqual(st, 400, f"{ep} raw={raw!r} -> {st}")

                st_ref, _, _ = http_req(
                    f"{srv.base_url}{ep}",
                    method="POST",
                    headers={"Referer": "https://evil.example/x"},
                    json_body={"message": "hi"},
                )
                self.assertEqual(st_ref, 403)

                st_sfs, _, _ = http_req(
                    f"{srv.base_url}{ep}",
                    method="POST",
                    headers={"Sec-Fetch-Site": "cross-site"},
                    json_body={"message": "hi"},
                )
                self.assertEqual(st_sfs, 403)

            # /api/streetview missing / short / >200 char address -> 400
            for qs in ("", "?address=abc", "?address=" + ("A" * 205)):
                st_sv, _, _ = http_req(f"{srv.base_url}/api/streetview{qs}", headers=hdrs)
                self.assertEqual(st_sv, 400)

    def test_dom_xss_escape_across_chatbot_booking_and_hiring(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv, ChromeCDP() as cdp:
            cdp.set_viewport(1440, 900, mobile=False)

            cdp.navigate(f"{srv.base_url}/index.html")
            cdp.eval_js(
                """(() => {
                  window.__xss = false;
                  window.alert = () => { window.__xss = true; };
                  document.getElementById('chatbot-launcher').click();
                  document.getElementById('chatbot-address').value = '"><img src=x onerror="window.__xss=true">';
                  document.getElementById('chatbot-input').value = 'Snow <script>window.__xss=true<\\/script><img src=x onerror="window.__xss=true">';
                  document.getElementById('chatbot-form').dispatchEvent(new Event('submit', {cancelable:true, bubbles:true}));
                })()"""
            )
            cdp.wait_until("document.querySelectorAll('#chatbot-messages .chat-quote-card').length >= 1", timeout=8.0)
            res = cdp.eval_js("({xss: window.__xss, imgs: document.querySelectorAll('#chatbot-messages img').length})")
            self.assertFalse(res["xss"])
            self.assertEqual(res["imgs"], 0)

            qs = urllib.parse.urlencode({
                "service": 'Snow"><img src=x onerror="window.__xss=true">',
                "address": '9200 Wolf Ranch <img src=x onerror="window.__xss=true">',
            })
            cdp.navigate(f"{srv.base_url}/booking.html?{qs}")
            cdp.eval_js(
                """(() => {
                  window.__xss = false;
                  window.alert = () => { window.__xss = true; };
                  document.getElementById('book-name').value = 'Alex <img src=x onerror="window.__xss=true">';
                  document.getElementById('book-email').value = 'alex@example.com';
                  document.getElementById('book-notes').value = '<script>window.__xss=true<\\/script>';
                  document.getElementById('booking-form').dispatchEvent(new Event('submit', {cancelable:true, bubbles:true}));
                })()"""
            )
            cdp.wait_until("!document.getElementById('booking-status').hidden", timeout=8.0)
            res_b = cdp.eval_js("({xss: window.__xss, imgs: document.querySelectorAll('#booking-status img, #book-prefill-banner img').length})")
            self.assertFalse(res_b["xss"])
            self.assertEqual(res_b["imgs"], 0)

            cdp.navigate(f"{srv.base_url}/hiring.html")
            cdp.eval_js(
                """(() => {
                  window.__xss = false;
                  window.alert = () => { window.__xss = true; };
                  document.getElementById('hire-name').value = 'Sam <img src=x onerror="window.__xss=true">';
                  document.getElementById('hire-email').value = 'sam@example.com';
                  document.getElementById('hire-availability').value = 'Weekends';
                  document.getElementById('hire-notes').value = '<img src=x onerror="window.__xss=true">';
                  document.getElementById('hire-parent-approved').checked = true;
                  document.getElementById('hiring-form').dispatchEvent(new Event('submit', {cancelable:true, bubbles:true}));
                })()"""
            )
            cdp.wait_until("!document.getElementById('hiring-status').hidden", timeout=8.0)
            res_h = cdp.eval_js("({xss: window.__xss, imgs: document.querySelectorAll('#hiring-status img').length})")
            self.assertFalse(res_h["xss"])
            self.assertEqual(res_h["imgs"], 0)

    def test_all_local_links_assets_and_qr_finders(self) -> None:
        sm_root = ET.fromstring((PUBLIC_DIR / "sitemap.xml").read_text(encoding="utf-8"))
        sitemap_locs = {el.text.strip() for el in sm_root.iter() if el.tag.endswith("loc") and el.text}

        with PeaksLocalServer(unconfigured=False) as srv:
            for html_path in sorted(PUBLIC_DIR.glob("*.html")):
                expected_loc = (
                    "https://peakssolutions.company/"
                    if html_path.name == "index.html"
                    else f"https://peakssolutions.company/{html_path.name}"
                )
                self.assertIn(expected_loc, sitemap_locs)

                collector = _AttrCollector()
                collector.feed(html_path.read_text(encoding="utf-8"))
                for _, _, raw_ref in collector.refs:
                    ref = raw_ref.strip()
                    if not ref or ref.startswith(("#", "mailto:", "tel:", "data:", "http://", "https://")):
                        continue
                    path_part = urllib.parse.urlsplit(ref).path
                    disk_target = PUBLIC_DIR / "index.html" if path_part == "/" else PUBLIC_DIR / path_part.lstrip("/")
                    self.assertTrue(disk_target.is_file(), f"{html_path.name}: missing asset {ref}")
                    st, _, _ = http_req(f"{srv.base_url}/{path_part.lstrip('/')}")
                    self.assertEqual(st, 200, f"{html_path.name}: HTTP {st} for {ref}")

        for svg_name in ("Peaks_Flyer_Editorial_8.5x11.svg", "Peaks_Door_Hanger_3.5x8.5.svg"):
            root = ET.fromstring((LAUNCH_DIR / "flyers" / svg_name).read_text(encoding="utf-8"))
            rects = []
            for elem in root.iter():
                if elem.tag.endswith("rect") and elem.attrib.get("fill", "").upper() == "#0F2A4A":
                    w = float(elem.attrib.get("width", 0))
                    h = float(elem.attrib.get("height", 0))
                    if 1.5 <= w <= 3.0 and abs(w - h) < 0.05:
                        rects.append((float(elem.attrib["x"]), float(elem.attrib["y"]), w))
            self.assertGreater(len(rects), 100, f"Missing QR modules in {svg_name}")
            min_x, min_y = min(r[0] for r in rects), min(r[1] for r in rects)
            xs = sorted({round(r[0], 2) for r in rects})
            pitch = min(round(xs[i + 1] - xs[i], 3) for i in range(len(xs) - 1) if xs[i + 1] - xs[i] > 0.5)
            cols = round((max(r[0] + r[2] for r in rects) - min_x) / pitch)
            grid = [[0] * cols for _ in range(cols)]
            for x, y, _ in rects:
                grid[round((y - min_y) / pitch)][round((x - min_x) / pitch)] = 1
            for r0, c0 in ((0, 0), (0, cols - 7), (cols - 7, 0)):
                for dr in range(7):
                    for dc in range(7):
                        expected = 1 if (dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4)) else 0
                        self.assertEqual(grid[r0 + dr][c0 + dc], expected, f"Bad QR finder in {svg_name}")

    # --- Reproducible Defects Discovered in Gate 2 ---

    def test_regression_denver_out_of_area_address_handling(self) -> None:
        """Denver 80202 must not be rewritten to 'Colorado Springs, CO 80202' and must disclose out-of-area status."""
        with PeaksLocalServer(unconfigured=False) as srv:
            st, _, body = http_req(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers={"Origin": srv.base_url},
                json_body={"message": "Need snow shoveling at 1600 Broadway, Denver, CO 80202"},
            )
            self.assertEqual(st, 200)
            data = json.loads(body.decode("utf-8"))
            self.assertFalse(data["mapContext"]["inTargetTerritory"])
            self.assertNotIn("Colorado Springs, CO 80202", data["mapContext"]["formattedAddress"] or "")
            self.assertRegex(data["reply"].lower(), r"outside|wolf ranch|colorado springs.*service area|primary")

    def test_regression_mid_conversation_direct_contact_question(self) -> None:
        """Asking how to call/text/email mid-conversation must include real phone & email in reply."""
        with PeaksLocalServer(unconfigured=False) as srv:
            st, _, body = http_req(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers={"Origin": srv.base_url},
                json_body={
                    "message": "How do I call or text you?",
                    "context": {"address": "9200 Wolf Ranch Pkwy, 80924", "service": "wash"},
                },
            )
            self.assertEqual(st, 200)
            data = json.loads(body.decode("utf-8"))
            self.assertIn("719", data["reply"])
            self.assertIn("cj.the.dj3569@gmail.com", data["reply"])

    def test_regression_flyer_prices_strict_starting_at_framing(self) -> None:
        """Every advertised $ price on flyers (outside $15/$15 referral) must have 'Starting at' framing."""
        for svg_name in ("Peaks_Flyer_Editorial_8.5x11.svg", "Peaks_Door_Hanger_3.5x8.5.svg"):
            svg_path = LAUNCH_DIR / "flyers" / svg_name
            lines = svg_path.read_text(encoding="utf-8").splitlines()
            for lineno, line in enumerate(lines, start=1):
                if "$" not in line:
                    continue
                for m in re.finditer(r"\$\d[\d.,]*", line):
                    tok = m.group(0)
                    start = m.start()
                    before = re.sub(r"<[^>]+>", " ", line[max(0, start - 32):start])
                    prev = re.sub(r"<[^>]+>", " ", lines[lineno - 2][-40:]) if lineno >= 2 else ""
                    win = (prev + " " + before) if start < 25 else before
                    if re.search(r"starting\s+at\s*(?:\+\s*)?$", win, re.IGNORECASE):
                        continue
                    if re.search(r"\$\d[\d.,]*\s*[–-]\s*$", line[:start]):
                        continue
                    if tok == "$15" and "neighbor" in line.lower():
                        continue
                    self.fail(f"{svg_name}:{lineno} has {tok!r} without immediate 'Starting at' prefix: {line.strip()}")

    def test_regression_og_image_bundle_pill_no_text_overflow(self) -> None:
        """Bundle pill rect in og-image.svg must be wide enough to contain 'Bundle Starting at $179/mo'."""
        og_svg = (PUBLIC_DIR / "assets" / "og-image.svg").read_text(encoding="utf-8")
        m = re.search(r'<rect x="810" width="(\d+)"[^>]*/>\s*<text x="828"[^>]*>Bundle Starting at \$179/mo</text>', og_svg)
        self.assertIsNotNone(m, "Could not locate Bundle pill in og-image.svg")
        pill_width = int(m.group(1))
        # At 20px bold sans-serif, 'Bundle Starting at $179/mo' is ~270px + 18px left padding -> needs >= 295px
        self.assertGreaterEqual(
            pill_width,
            295,
            f"og-image.svg Bundle pill width={pill_width}px causes '/mo' text overflow outside the pill",
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
