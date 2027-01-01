#!/usr/bin/env python3
"""API, Chatbot, Google Maps Proxy, Forms, Workers QuoteAgent & D1 Schema tests."""

from __future__ import annotations

import base64
import json
from pathlib import Path
import re
import sqlite3
import sys
import unittest
import urllib.error
import urllib.parse
import urllib.request

TESTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TESTS_DIR.parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))

from local_dev_server import PeaksLocalServer

DISCLAIMER = "Starting prices shown. Final quote may vary by size, slope, snow depth, or condition."
TINY_JPEG_B64 = base64.b64encode(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9").decode("ascii")
TINY_PNG_B64 = base64.b64encode(
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc`\x00\x00\x00\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
).decode("ascii")

_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def http_request(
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


def strip_jsonc_comments(text: str) -> str:
    # Remove /* ... */ and // ... comments outside JSON strings
    out: list[str] = []
    i = 0
    n = len(text)
    in_str = False
    while i < n:
        ch = text[i]
        if in_str:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 2
                continue
            if ch == '"':
                in_str = False
            i += 1
        else:
            if ch == '"':
                in_str = True
                out.append(ch)
                i += 1
            elif ch == "/" and i + 1 < n and text[i + 1] == "/":
                while i < n and text[i] != "\n":
                    i += 1
            elif ch == "/" and i + 1 < n and text[i + 1] == "*":
                i += 2
                while i + 1 < n and not (text[i] == "*" and text[i + 1] == "/"):
                    i += 1
                i += 2
            else:
                out.append(ch)
                i += 1
    cleaned = "".join(out)
    # Remove trailing commas before } or ]
    return re.sub(r",(\s*[}\]])", r"\1", cleaned)


class TestApiAndChatbot(unittest.TestCase):
    def test_health_unconfigured_and_configured(self) -> None:
        with PeaksLocalServer(unconfigured=True) as srv:
            status, _, body = http_request(f"{srv.base_url}/api/health")
            self.assertEqual(status, 200)
            data = json.loads(body.decode("utf-8"))
            self.assertTrue(data.get("ok"))
            self.assertEqual(data.get("service"), "peaks-exterior-solutions")
            caps = data.get("capabilities", {})
            for key in (
                "geminiConfigured",
                "mapsConfigured",
                "workersAiBound",
                "d1Bound",
                "kvBound",
                "webhookConfigured",
                "quoteAgentBound",
            ):
                self.assertIn(key, caps)
                self.assertIs(caps[key], False)

        with PeaksLocalServer(
            unconfigured=False,
            env_overrides={
                "GEMINI_API_KEY": "SECRET_GEMINI_HEALTH_TOKEN",
                "GOOGLE_MAPS_API_KEY": "SECRET_MAPS_HEALTH_TOKEN",
            },
        ) as srv:
            status, _, body = http_request(f"{srv.base_url}/api/health")
            self.assertEqual(status, 200)
            raw_text = body.decode("utf-8")
            self.assertNotIn("SECRET_GEMINI_HEALTH_TOKEN", raw_text)
            self.assertNotIn("SECRET_MAPS_HEALTH_TOKEN", raw_text)
            data = json.loads(raw_text)
            caps = data["capabilities"]
            self.assertIs(caps["geminiConfigured"], True)
            self.assertIs(caps["mapsConfigured"], True)
            self.assertIs(caps["d1Bound"], True)
            self.assertIs(caps["kvBound"], True)

    def test_chat_multiturn_qualification_and_wolf_ranch_fallback(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv:
            origin_hdr = {"Origin": srv.base_url}
            history: list[dict[str, str]] = []

            # Turn 1: Greeting
            s1, _, b1 = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers=origin_hdr,
                json_body={"message": "Hi, can I get help with exterior work?", "history": history},
            )
            self.assertEqual(s1, 200, b1.decode("utf-8", "replace"))
            r1 = json.loads(b1.decode("utf-8"))
            session_id = r1["sessionId"]
            self.assertTrue(session_id)
            self.assertEqual(r1["mode"], "fallback")
            self.assertEqual(r1["disclaimer"], DISCLAIMER)
            self.assertIn(r1["qualificationState"]["stage"], ("greeting", "qualifying"))
            history.extend([
                {"role": "user", "content": "Hi, can I get help with exterior work?"},
                {"role": "assistant", "content": r1["reply"]},
            ])

            # Turn 2: Wolf Ranch 80924 address + snow shoveling
            msg2 = "I need snow shoveling at 9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924"
            s2, _, b2 = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers=origin_hdr,
                json_body={"sessionId": session_id, "message": msg2, "history": history},
            )
            self.assertEqual(s2, 200, b2.decode("utf-8", "replace"))
            r2 = json.loads(b2.decode("utf-8"))
            self.assertEqual(r2["mapContext"]["lookupStatus"], "area_fallback")
            self.assertTrue(r2["mapContext"]["inTargetTerritory"])
            self.assertTrue(r2["qualificationState"]["inServiceArea"])
            self.assertGreaterEqual(len(r2["requestedPhotos"]), 1)
            history.extend([
                {"role": "user", "content": msg2},
                {"role": "assistant", "content": r2["reply"]},
            ])

            # Turn 3: Details for quote
            msg3 = "Standard 2-car driveway, 3 inches of snow, slight slope"
            s3, _, b3 = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers=origin_hdr,
                json_body={
                    "sessionId": session_id,
                    "message": msg3,
                    "history": history,
                    "context": {
                        "address": "9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924",
                        "service": "snow",
                    },
                },
            )
            self.assertEqual(s3, 200, b3.decode("utf-8", "replace"))
            r3 = json.loads(b3.decode("utf-8"))
            self.assertIn("Starting at", r3["reply"])
            self.assertIn(DISCLAIMER, r3["reply"])
            self.assertIn("Starting at", r3["quoteEstimate"]["rangeLabel"])
            self.assertGreater(r3["quoteEstimate"]["startingAt"], 0)
            prefill = r3["bookingPrefill"]
            for field in ("name", "address", "service", "quote", "notes", "requestedPhotos"):
                self.assertIn(field, prefill)
            self.assertIn("80924", prefill["address"])
            self.assertIn("Starting at", prefill["quote"])
            history.extend([
                {"role": "user", "content": msg3},
                {"role": "assistant", "content": r3["reply"]},
            ])

            # Turn 4: Lead name + ready to book
            msg4 = "My name is Alex Rivera, I'm ready to book"
            s4, _, b4 = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers=origin_hdr,
                json_body={
                    "sessionId": session_id,
                    "message": msg4,
                    "history": history,
                    "context": {
                        "address": "9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924",
                        "service": "snow",
                        "drivewaySize": "2-car",
                        "snowDepth": "3 inches",
                        "slope": "slight",
                    },
                },
            )
            self.assertEqual(s4, 200, b4.decode("utf-8", "replace"))
            r4 = json.loads(b4.decode("utf-8"))
            self.assertIn(r4["qualificationState"]["stage"], ("quoted", "ready_to_book"))
            self.assertEqual(r4["bookingPrefill"]["address"], "9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924")
            self.assertIn("Starting at", r4["reply"])
            self.assertIn(DISCLAIMER, r4["reply"])

    def test_chat_photo_validation_and_abuse_guards(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv:
            hdrs = {"Origin": srv.base_url}

            # Valid 2 photos
            s_ok, _, _ = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers=hdrs,
                json_body={
                    "message": "Driveway wash at 80924",
                    "context": {
                        "photos": [
                            {"name": "driveway.jpg", "mimeType": "image/jpeg", "dataUrl": f"data:image/jpeg;base64,{TINY_JPEG_B64}"},
                            {"name": "apron.png", "mimeType": "image/png", "dataUrl": f"data:image/png;base64,{TINY_PNG_B64}"},
                        ]
                    },
                },
            )
            self.assertEqual(s_ok, 200)

            # > 3 photos rejected with 400
            too_many = [
                {"name": f"p{i}.jpg", "mimeType": "image/jpeg", "dataUrl": f"data:image/jpeg;base64,{TINY_JPEG_B64}"}
                for i in range(4)
            ]
            s_many, _, _ = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers=hdrs,
                json_body={"message": "4 photos", "context": {"photos": too_many}},
            )
            self.assertEqual(s_many, 400)

            # Invalid MIME rejected with 400
            s_mime, _, _ = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers=hdrs,
                json_body={
                    "message": "bad mime",
                    "context": {
                        "photos": [{"name": "evil.svg", "mimeType": "image/svg+xml", "dataUrl": "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="}]
                    },
                },
            )
            self.assertEqual(s_mime, 400)

            # Oversized photo (>350KB decoded) rejected with 400
            big_b64 = base64.b64encode(b"A" * (360 * 1024)).decode("ascii")
            s_big, _, _ = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers=hdrs,
                json_body={
                    "message": "huge photo",
                    "context": {
                        "photos": [{"name": "big.jpg", "mimeType": "image/jpeg", "dataUrl": f"data:image/jpeg;base64,{big_b64}"}]
                    },
                },
            )
            self.assertEqual(s_big, 400)

            # Honeypot rejected with 400
            s_hp, _, _ = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers=hdrs,
                json_body={"message": "Hello", "company_website": "https://spam.example"},
            )
            self.assertEqual(s_hp, 400)

            # External Origin rejected with 403
            s_orig, _, _ = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers={"Origin": "https://evil.example"},
                json_body={"message": "Hello"},
            )
            self.assertEqual(s_orig, 403)

    def test_chat_mocked_gemini_and_google_maps_and_streetview_proxy(self) -> None:
        mock_fetch = [
            {
                "urlIncludes": "maps.googleapis.com/maps/api/geocode/json",
                "status": 200,
                "json": {
                    "status": "OK",
                    "results": [
                        {
                            "formatted_address": "9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924, USA",
                            "geometry": {"location": {"lat": 38.967, "lng": -104.738}},
                        }
                    ],
                },
            },
            {
                "urlIncludes": "maps.googleapis.com/maps/api/streetview/metadata",
                "status": 200,
                "json": {"status": "OK", "pano_id": "mock_pano_123"},
            },
            {
                "urlIncludes": "maps.googleapis.com/maps/api/streetview?",
                "status": 200,
                "headers": {"content-type": "image/jpeg"},
                "bodyBase64": TINY_JPEG_B64,
            },
            {
                "urlIncludes": "generativelanguage.googleapis.com",
                "status": 200,
                "json": {
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": f"Driveway pressure washing at 9200 Wolf Ranch Pkwy is Starting at $99 intro ($125-$195 regular). Please upload 2 photos of your full driveway and any oil spots. {DISCLAIMER}"
                                    }
                                ]
                            }
                        }
                    ]
                },
            },
        ]

        with PeaksLocalServer(
            unconfigured=False,
            env_overrides={
                "GEMINI_API_KEY": "SECRET_GEMINI_KEY_ABC",
                "GOOGLE_MAPS_API_KEY": "SECRET_MAPS_KEY_XYZ",
            },
            mock_fetch=mock_fetch,
        ) as srv:
            status, _, body = http_request(
                f"{srv.base_url}/api/chat",
                method="POST",
                headers={"Origin": srv.base_url},
                json_body={
                    "message": "Quote driveway washing at 9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924",
                    "context": {
                        "address": "9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924",
                        "service": "pressure-washing",
                    },
                },
            )
            self.assertEqual(status, 200, body.decode("utf-8", "replace"))
            raw_text = body.decode("utf-8")
            self.assertNotIn("SECRET_MAPS_KEY_XYZ", raw_text)
            self.assertNotIn("SECRET_GEMINI_KEY_ABC", raw_text)

            data = json.loads(raw_text)
            self.assertEqual(data["mode"], "gemini")
            self.assertEqual(data["mapContext"]["lookupStatus"], "google_maps")
            self.assertTrue(data["mapContext"]["streetViewAvailable"])
            proxy_path = data["mapContext"]["streetViewProxyPath"]
            self.assertIsNotNone(proxy_path)
            self.assertTrue(proxy_path.startswith("/api/streetview?address="))
            self.assertNotIn("SECRET_MAPS_KEY_XYZ", proxy_path)

            # Test Street View proxy endpoint
            sv_status, sv_hdrs, sv_bytes = http_request(
                f"{srv.base_url}{proxy_path}",
                headers={"Origin": srv.base_url},
            )
            self.assertEqual(sv_status, 200)
            self.assertIn("image/jpeg", sv_hdrs.get("content-type", ""))
            self.assertTrue(sv_bytes.startswith(b"\xff\xd8\xff"))

            # External origin rejected on /api/streetview
            sv_ext, _, _ = http_request(
                f"{srv.base_url}{proxy_path}",
                headers={"Origin": "https://evil.example"},
            )
            self.assertEqual(sv_ext, 403)

        # Unconfigured /api/streetview returns clean 404 JSON
        with PeaksLocalServer(unconfigured=True) as srv_unconf:
            sv_unconf, _, sv_unconf_body = http_request(
                f"{srv_unconf.base_url}/api/streetview?address=9200+Wolf+Ranch+Pkwy",
                headers={"Origin": srv_unconf.base_url},
            )
            self.assertEqual(sv_unconf, 404)
            self.assertFalse(json.loads(sv_unconf_body.decode("utf-8")).get("ok", True))

    def test_booking_validation_persistence_and_fallback(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv:
            hdrs = {"Origin": srv.base_url}

            # Invalid missing fields -> 400
            s_bad, _, b_bad = http_request(
                f"{srv.base_url}/api/booking",
                method="POST",
                headers=hdrs,
                json_body={"name": "A", "address": "", "service": ""},
            )
            self.assertEqual(s_bad, 400)
            self.assertFalse(json.loads(b_bad.decode("utf-8")).get("ok", True))

            # Honeypot -> 400
            s_hp, _, _ = http_request(
                f"{srv.base_url}/api/booking",
                method="POST",
                headers=hdrs,
                json_body={
                    "name": "Jordan Lee",
                    "address": "9200 Wolf Ranch Pkwy, CO 80924",
                    "service": "Snow Shoveling",
                    "email": "jordan@example.com",
                    "company_website": "https://bot.example",
                },
            )
            self.assertEqual(s_hp, 400)

            # External origin -> 403
            s_ext, _, _ = http_request(
                f"{srv.base_url}/api/booking",
                method="POST",
                headers={"Origin": "https://evil.example"},
                json_body={
                    "name": "Jordan Lee",
                    "address": "9200 Wolf Ranch Pkwy, CO 80924",
                    "service": "Snow Shoveling",
                    "email": "jordan@example.com",
                },
            )
            self.assertEqual(s_ext, 403)

            # Valid booking -> 201 + D1 persistence
            s_ok, _, b_ok = http_request(
                f"{srv.base_url}/api/booking",
                method="POST",
                headers=hdrs,
                json_body={
                    "name": "Jordan Lee",
                    "address": "9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924",
                    "service": "Snow Shoveling + Ice Melt",
                    "email": "jordan@example.com",
                    "quote": "Starting at $35",
                    "notes": "2-car driveway",
                    "photos": [
                        {"name": "driveway.jpg", "mimeType": "image/jpeg", "dataUrl": f"data:image/jpeg;base64,{TINY_JPEG_B64}"}
                    ],
                },
            )
            self.assertEqual(s_ok, 201, b_ok.decode("utf-8", "replace"))
            res = json.loads(b_ok.decode("utf-8"))
            self.assertTrue(res["ok"])
            self.assertTrue(res.get("bookingId"))
            self.assertEqual(res.get("persistedTo"), "d1")
            self.assertEqual(res.get("disclaimer"), DISCLAIMER)
            self.assertEqual(len(srv.state.d1_state["bookings"]), 1)

        # Unconfigured fallback mode
        with PeaksLocalServer(unconfigured=True) as srv_unconf:
            s_fb, _, b_fb = http_request(
                f"{srv_unconf.base_url}/api/booking",
                method="POST",
                headers={"Origin": srv_unconf.base_url},
                json_body={
                    "name": "Jordan Lee",
                    "address": "9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924",
                    "service": "Bin Sanitizing",
                    "email": "jordan@example.com",
                },
            )
            self.assertEqual(s_fb, 201, b_fb.decode("utf-8", "replace"))
            fb = json.loads(b_fb.decode("utf-8"))
            self.assertTrue(fb["ok"])
            self.assertEqual(fb["persistedTo"], "unconfigured_fallback")
            self.assertTrue(fb.get("deliveryNotice"))

    def test_hiring_validation_persistence_and_fallback(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv:
            hdrs = {"Origin": srv.base_url}

            # Missing parentApproved -> 400
            s_bad, _, _ = http_request(
                f"{srv.base_url}/api/hiring",
                method="POST",
                headers=hdrs,
                json_body={
                    "name": "Taylor Brooks",
                    "email": "taylor@example.com",
                    "availability": "Weekends & after school",
                    "parentApproved": False,
                },
            )
            self.assertEqual(s_bad, 400)

            # External origin -> 403
            s_ext, _, _ = http_request(
                f"{srv.base_url}/api/hiring",
                method="POST",
                headers={"Origin": "https://evil.example"},
                json_body={
                    "name": "Taylor Brooks",
                    "email": "taylor@example.com",
                    "availability": "Weekends",
                    "parentApproved": True,
                },
            )
            self.assertEqual(s_ext, 403)

            # Valid hiring application -> 201 + D1
            s_ok, _, b_ok = http_request(
                f"{srv.base_url}/api/hiring",
                method="POST",
                headers=hdrs,
                json_body={
                    "name": "Taylor Brooks",
                    "email": "taylor@example.com",
                    "neighborhood": "Wolf Ranch 80924",
                    "availability": "After school & weekends",
                    "parentApproved": True,
                    "notes": "Reliable and ready to work",
                },
            )
            self.assertEqual(s_ok, 201, b_ok.decode("utf-8", "replace"))
            res = json.loads(b_ok.decode("utf-8"))
            self.assertTrue(res["ok"])
            self.assertTrue(res.get("applicationId"))
            self.assertEqual(res.get("persistedTo"), "d1")
            self.assertEqual(len(srv.state.d1_state["hiring_applications"]), 1)

        with PeaksLocalServer(unconfigured=True) as srv_unconf:
            s_fb, _, b_fb = http_request(
                f"{srv_unconf.base_url}/api/hiring",
                method="POST",
                headers={"Origin": srv_unconf.base_url},
                json_body={
                    "name": "Taylor Brooks",
                    "email": "taylor@example.com",
                    "availability": "Weekends",
                    "parentApproved": True,
                },
            )
            self.assertEqual(s_fb, 201, b_fb.decode("utf-8", "replace"))
            fb = json.loads(b_fb.decode("utf-8"))
            self.assertEqual(fb["persistedTo"], "unconfigured_fallback")
            self.assertTrue(fb.get("deliveryNotice"))

    def test_workers_quote_agent_and_d1_schema_structure(self) -> None:
        worker_dir = REPO_ROOT / "workers" / "quote-agent"
        wrangler_path = worker_dir / "wrangler.jsonc"
        pkg_path = worker_dir / "package.json"
        tsconfig_path = worker_dir / "tsconfig.json"
        index_ts_path = worker_dir / "src" / "index.ts"
        schema_path = REPO_ROOT / "schema" / "d1-schema.sql"

        for p in (wrangler_path, pkg_path, tsconfig_path, index_ts_path, schema_path):
            self.assertTrue(p.is_file(), f"Missing required infrastructure file: {p}")

        wrangler = json.loads(strip_jsonc_comments(wrangler_path.read_text(encoding="utf-8")))
        self.assertIn("nodejs_compat", wrangler.get("compatibility_flags", []))
        do_bindings = wrangler.get("durable_objects", {}).get("bindings", [])
        self.assertTrue(any(b.get("name") == "QUOTE_AGENT" and b.get("class_name") == "QuoteAgent" for b in do_bindings))
        migrations = wrangler.get("migrations", [])
        self.assertTrue(any("QuoteAgent" in m.get("new_sqlite_classes", []) for m in migrations))
        obs = wrangler.get("observability", {})
        self.assertIs(obs.get("enabled"), True)
        self.assertIs(obs.get("traces", {}).get("enabled"), True)

        pkg = json.loads(pkg_path.read_text(encoding="utf-8"))
        self.assertIn("agents", pkg.get("dependencies", {}))

        tsconfig = json.loads(strip_jsonc_comments(tsconfig_path.read_text(encoding="utf-8")))
        self.assertNotIn("experimentalDecorators", tsconfig.get("compilerOptions", {}))

        ts_src = index_ts_path.read_text(encoding="utf-8")
        for token in ("QuoteAgent extends Agent", "onRequest", "@callable", "chatTurn", "getQuoteState", "routeAgentRequest"):
            self.assertIn(token, ts_src)

        # Verify SQLite DDL executes cleanly
        conn = sqlite3.connect(":memory:")
        try:
            conn.executescript(schema_path.read_text(encoding="utf-8"))
            tables = {
                row[0]
                for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            }
            for tbl in ("bookings", "hiring_applications", "chat_leads"):
                self.assertIn(tbl, tables)
        finally:
            conn.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
