#!/usr/bin/env python3
"""Headless Chrome CDP rendering, visual, 3D, chatbot, and E2E form tests."""

from __future__ import annotations

import base64
import hashlib
import json
import os
from pathlib import Path
import socket
import struct
import subprocess
import sys
import tempfile
import time
from typing import Any, Callable, Dict, List, Optional
import unittest
import urllib.error
import urllib.parse
import urllib.request

TESTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TESTS_DIR.parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))

from local_dev_server import PeaksLocalServer

CHROME_BIN = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
DISCLAIMER = "Starting prices shown. Final quote may vary by size, slope, snow depth, or condition."
PAGES = ["/", "/pricing.html", "/booking.html", "/hiring.html", "/terms.html", "/privacy.html", "/cookies.html"]
_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


class _SimpleWebSocket:
    """Minimal stdlib RFC 6455 WebSocket client for localhost Chrome CDP."""

    def __init__(self, ws_url: str, timeout: float = 15.0) -> None:
        parsed = urllib.parse.urlsplit(ws_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or 80
        path = parsed.path or "/"
        if parsed.query:
            path += f"?{parsed.query}"

        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.sock.settimeout(timeout)

        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode("ascii"))

        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError("WebSocket handshake closed unexpectedly")
            buf += chunk
        header_end = buf.index(b"\r\n\r\n")
        header_bytes = buf[:header_end].decode("latin-1")
        self._leftover = buf[header_end + 4 :]

        first_line = header_bytes.splitlines()[0]
        if "101" not in first_line:
            raise ConnectionError(f"WebSocket upgrade failed: {first_line}")
        expected_accept = base64.b64encode(
            hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode("ascii")).digest()
        ).decode("ascii")
        if expected_accept not in header_bytes:
            raise ConnectionError("Invalid Sec-WebSocket-Accept header")

    def _recv_exact(self, n: int) -> bytes:
        chunks: list[bytes] = []
        need = n
        if self._leftover:
            take = min(need, len(self._leftover))
            chunks.append(self._leftover[:take])
            self._leftover = self._leftover[take:]
            need -= take
        while need > 0:
            part = self.sock.recv(need)
            if not part:
                raise ConnectionError("WebSocket closed while reading frame")
            chunks.append(part)
            need -= len(part)
        return b"".join(chunks)

    def send_text(self, text: str) -> None:
        payload = text.encode("utf-8")
        mask = os.urandom(4)
        length = len(payload)
        header = bytearray([0x81])
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", length))
        header.extend(mask)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def _send_pong(self, payload: bytes) -> None:
        mask = os.urandom(4)
        header = bytearray([0x8A, 0x80 | len(payload)])
        header.extend(mask)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def recv_text(self) -> str:
        fragments: list[bytes] = []
        while True:
            b1, b2 = self._recv_exact(2)
            fin = (b1 & 0x80) != 0
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._recv_exact(8))[0]
            mask_key = self._recv_exact(4) if masked else b""
            data = self._recv_exact(length)
            if masked:
                data = bytes(b ^ mask_key[i % 4] for i, b in enumerate(data))

            if opcode == 0x8:
                raise ConnectionError("WebSocket closed by server")
            if opcode == 0x9:
                self._send_pong(data)
                continue
            if opcode == 0xA:
                continue
            fragments.append(data)
            if fin:
                return b"".join(fragments).decode("utf-8", errors="replace")

    def close(self) -> None:
        try:
            self.sock.close()
        except OSError:
            pass


class ChromeCDP:
    """Headless Google Chrome launcher and CDP session controller."""

    def __init__(self) -> None:
        if not CHROME_BIN.exists():
            raise RuntimeError(f"Google Chrome not found at {CHROME_BIN}")
        self._tmp_dir = tempfile.TemporaryDirectory(prefix="peaks_chrome_")
        self._proc: Optional[subprocess.Popen[str]] = None
        self._ws: Optional[_SimpleWebSocket] = None
        self._cmd_id = 0
        self.events: List[Dict[str, Any]] = []
        self.session_id: Optional[str] = None
        self.target_id: Optional[str] = None

    def __enter__(self) -> "ChromeCDP":
        cmd = [
            str(CHROME_BIN),
            "--headless=new",
            "--remote-debugging-port=0",
            f"--user-data-dir={self._tmp_dir.name}",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-gpu",
            "--disable-background-networking",
            "about:blank",
        ]
        self._proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        port_file = Path(self._tmp_dir.name) / "DevToolsActivePort"
        ws_url = None
        for _ in range(80):
            if port_file.is_file():
                lines = port_file.read_text(encoding="utf-8").splitlines()
                if len(lines) >= 2:
                    ws_url = f"ws://127.0.0.1:{lines[0]}{lines[1]}"
                    break
            time.sleep(0.1)
        if not ws_url:
            raise RuntimeError("Timed out waiting for Chrome DevToolsActivePort")

        self._ws = _SimpleWebSocket(ws_url, timeout=20.0)
        res = self.call("Target.createTarget", {"url": "about:blank"})
        self.target_id = res["targetId"]
        attach = self.call("Target.attachToTarget", {"targetId": self.target_id, "flatten": True})
        self.session_id = attach["sessionId"]
        self.call("Page.enable", session_id=self.session_id)
        self.call("Runtime.enable", session_id=self.session_id)
        self.call("Network.enable", session_id=self.session_id)
        self.call("DOM.enable", session_id=self.session_id)
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self._ws:
            self._ws.close()
        if self._proc:
            self._proc.terminate()
            try:
                self._proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self._proc.kill()
        self._tmp_dir.cleanup()

    def call(self, method: str, params: Optional[Dict[str, Any]] = None, session_id: Optional[str] = None) -> Dict[str, Any]:
        assert self._ws is not None
        self._cmd_id += 1
        cid = self._cmd_id
        msg: Dict[str, Any] = {"id": cid, "method": method, "params": params or {}}
        if session_id:
            msg["sessionId"] = session_id
        self._ws.send_text(json.dumps(msg))
        deadline = time.monotonic() + 20.0
        while time.monotonic() < deadline:
            raw = self._ws.recv_text()
            data = json.loads(raw)
            if data.get("id") == cid:
                if "error" in data:
                    raise RuntimeError(f"CDP error for {method}: {data['error']}")
                return data.get("result", {})
            self.events.append(data)
        raise TimeoutError(f"CDP call {method} timed out")

    def drain_events(self, wait_seconds: float = 0.25) -> None:
        assert self._ws is not None
        self._ws.sock.settimeout(0.05)
        end = time.monotonic() + wait_seconds
        try:
            while time.monotonic() < end:
                try:
                    raw = self._ws.recv_text()
                    self.events.append(json.loads(raw))
                except socket.timeout:
                    break
        finally:
            self._ws.sock.settimeout(20.0)

    def clear_events(self) -> None:
        self.events.clear()

    def set_viewport(self, width: int, height: int, mobile: bool = False) -> None:
        self.call(
            "Emulation.setDeviceMetricsOverride",
            {
                "width": width,
                "height": height,
                "deviceScaleFactor": 2 if mobile else 1,
                "mobile": mobile,
            },
            session_id=self.session_id,
        )

    def set_reduced_motion(self, reduce_motion: bool) -> None:
        features = [{"name": "prefers-reduced-motion", "value": "reduce" if reduce_motion else "no-preference"}]
        self.call("Emulation.setEmulatedMedia", {"features": features}, session_id=self.session_id)

    def navigate(self, url: str) -> None:
        self.clear_events()
        self.call("Page.navigate", {"url": url}, session_id=self.session_id)
        deadline = time.monotonic() + 15.0
        loaded = False
        while time.monotonic() < deadline:
            self.drain_events(0.1)
            for ev in self.events:
                if ev.get("method") == "Page.loadEventFired":
                    loaded = True
                    break
            if loaded:
                break
            # Fallback check via readyState
            if self.eval_js("document.readyState") == "complete":
                loaded = True
                break
        if not loaded:
            raise TimeoutError(f"Page load timed out for {url}")
        # Wait briefly for fonts & initial RAF
        self.eval_js("document.fonts.ready.then(() => true)", await_promise=True)
        self.drain_events(0.2)

    def eval_js(self, expression: str, await_promise: bool = False) -> Any:
        res = self.call(
            "Runtime.evaluate",
            {
                "expression": expression,
                "returnByValue": True,
                "awaitPromise": await_promise,
            },
            session_id=self.session_id,
        )
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS eval exception: {res['exceptionDetails']}")
        return res.get("result", {}).get("value")

    def wait_until(self, predicate_js: str, timeout: float = 10.0) -> Any:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            val = self.eval_js(predicate_js)
            if val:
                return val
            time.sleep(0.15)
        raise TimeoutError(f"Timed out waiting for JS predicate: {predicate_js}")


class TestSiteRendering(unittest.TestCase):
    def test_all_pages_desktop_and_mobile_rendering_styles_fonts_and_404s(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv, ChromeCDP() as cdp:
            # Verify non-public paths return 404
            for secret_or_non_public in ("/README.md", "/tests/run_all_checks.py", "/schema/d1-schema.sql", "/.env"):
                try:
                    _OPENER.open(f"{srv.base_url}{secret_or_non_public}", timeout=5)
                    self.fail(f"Expected 404 for non-public path {secret_or_non_public}")
                except urllib.error.HTTPError as err:
                    self.assertEqual(err.code, 404, f"Expected 404 for {secret_or_non_public}, got {err.code}")

            viewports = [
                ("desktop", 1440, 900, False),
                ("mobile", 390, 844, True),
            ]
            for vp_name, width, height, is_mobile in viewports:
                cdp.set_viewport(width, height, mobile=is_mobile)
                for route in PAGES:
                    url = f"{srv.base_url}{route}"
                    with _OPENER.open(url, timeout=10) as resp:
                        self.assertEqual(resp.status, 200, f"Expected 200 for {route}")

                    cdp.navigate(url)

                    # Assert zero uncaught runtime exceptions or console.error
                    errors: list[str] = []
                    bad_requests: list[str] = []
                    google_fonts_reqs: list[str] = []
                    for ev in cdp.events:
                        method = ev.get("method")
                        params = ev.get("params", {})
                        if method == "Runtime.exceptionThrown":
                            errors.append(f"exceptionThrown: {params}")
                        elif method == "Runtime.consoleAPICalled" and params.get("type") == "error":
                            errors.append(f"console.error: {params}")
                        elif method == "Network.requestWillBeSent":
                            req_url = params.get("request", {}).get("url", "")
                            if "fonts.googleapis.com" in req_url or "fonts.gstatic.com" in req_url:
                                google_fonts_reqs.append(req_url)
                        elif method == "Network.responseReceived":
                            r_url = params.get("response", {}).get("url", "")
                            status = params.get("response", {}).get("status", 0)
                            if status >= 400 and not r_url.endswith("favicon.ico"):
                                bad_requests.append(f"{status} {r_url}")

                    self.assertEqual(errors, [], f"[{vp_name} {route}] JS/console errors: {errors}")
                    self.assertEqual(google_fonts_reqs, [], f"[{vp_name} {route}] External Google Fonts requests forbidden: {google_fonts_reqs}")
                    self.assertEqual(bad_requests, [], f"[{vp_name} {route}] Failed network requests: {bad_requests}")

                    # Assert zero horizontal overflow & fonts & brand colors
                    metrics = cdp.eval_js(
                        """(() => {
                          const doc = document.documentElement;
                          const bodyStyle = getComputedStyle(document.body);
                          const h1 = document.querySelector('h1');
                          const h1Style = h1 ? getComputedStyle(h1) : null;
                          const loadedFonts = Array.from(document.fonts).map(f => f.family + ':' + f.status);
                          const colors = new Set();
                          for (const el of document.querySelectorAll('body, header, nav, h1, h2, a, button, .btn, .card, footer')) {
                            const cs = getComputedStyle(el);
                            colors.add(cs.color);
                            colors.add(cs.backgroundColor);
                            colors.add(cs.borderColor);
                          }
                          const rootStyle = getComputedStyle(doc);
                          return {
                            scrollWidth: doc.scrollWidth,
                            innerWidth: window.innerWidth,
                            bodyBg: bodyStyle.backgroundColor,
                            bodyFont: bodyStyle.fontFamily,
                            h1Font: h1Style ? h1Style.fontFamily : '',
                            loadedFonts,
                            colors: Array.from(colors),
                            cssNavy: rootStyle.getPropertyValue('--navy').trim().toUpperCase(),
                            cssPine: rootStyle.getPropertyValue('--pine').trim().toUpperCase(),
                            cssCanvas: rootStyle.getPropertyValue('--canvas').trim().toUpperCase(),
                          };
                        })()"""
                    )
                    self.assertLessEqual(
                        metrics["scrollWidth"],
                        metrics["innerWidth"],
                        f"[{vp_name} {route}] Horizontal overflow: scrollWidth={metrics['scrollWidth']} > innerWidth={metrics['innerWidth']}",
                    )
                    self.assertIn("Inter", metrics["bodyFont"], f"[{vp_name} {route}] Body font missing Inter: {metrics['bodyFont']}")
                    if metrics["h1Font"]:
                        self.assertIn("Montserrat", metrics["h1Font"], f"[{vp_name} {route}] H1 font missing Montserrat: {metrics['h1Font']}")

                    fonts_joined = " ".join(metrics["loadedFonts"])
                    self.assertIn("Montserrat", fonts_joined, f"[{vp_name} {route}] Montserrat not in document.fonts: {fonts_joined}")
                    self.assertIn("Inter", fonts_joined, f"[{vp_name} {route}] Inter not in document.fonts: {fonts_joined}")

                    self.assertEqual(metrics["cssNavy"], "#0F2A4A")
                    self.assertEqual(metrics["cssPine"], "#1E6B45")
                    self.assertEqual(metrics["cssCanvas"], "#F4F6F8")
                    palette_str = " | ".join(metrics["colors"])
                    self.assertIn("rgb(15, 42, 74)", palette_str, f"[{vp_name} {route}] Navy #0F2A4A not rendered")
                    self.assertIn("rgb(30, 107, 69)", palette_str, f"[{vp_name} {route}] Pine #1E6B45 not rendered")
                    self.assertIn("rgb(244, 246, 248)", palette_str, f"[{vp_name} {route}] Canvas #F4F6F8 not rendered")

    def test_3d_canvas_and_reduced_motion(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv, ChromeCDP() as cdp:
            cdp.set_viewport(1440, 900, mobile=False)
            cdp.navigate(f"{srv.base_url}/")
            canvas_info = cdp.eval_js(
                """(() => {
                  const c = document.getElementById('peaks-3d-canvas');
                  if (!c) return null;
                  const r = c.getBoundingClientRect();
                  return { width: r.width, height: r.height, attrW: c.width, attrH: c.height };
                })()"""
            )
            self.assertIsNotNone(canvas_info, "#peaks-3d-canvas missing on /")
            self.assertGreater(canvas_info["width"], 0)
            self.assertGreater(canvas_info["height"], 0)

            # Test prefers-reduced-motion: reduce
            cdp.set_reduced_motion(True)
            cdp.navigate(f"{srv.base_url}/")
            reduced_ok = cdp.eval_js("window.matchMedia('(prefers-reduced-motion: reduce)').matches && document.querySelectorAll('h1').length === 1")
            self.assertTrue(reduced_ok)

    def test_interactive_chatbot_and_booking_handoff(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv, ChromeCDP() as cdp:
            cdp.set_viewport(1440, 900, mobile=False)
            cdp.navigate(f"{srv.base_url}/")

            # Open chatbot panel if a toggle trigger exists
            opened = cdp.eval_js(
                """(() => {
                  const toggle = document.querySelector('[data-chatbot-toggle], #chatbot-toggle, .chatbot-toggle, [aria-controls*="chatbot"]');
                  if (toggle) {
                    const panel = document.querySelector('[data-chatbot-panel], #chatbot-panel, .chatbot-panel, .chatbot-drawer');
                    if (panel && (panel.hidden || getComputedStyle(panel).display === 'none' || !panel.classList.contains('is-open'))) {
                      toggle.click();
                    }
                  }
                  const input = document.querySelector('#chatbot-input') || document.querySelector('[data-chatbot-input]') || document.querySelector('.chatbot-input') || document.querySelector('.chatbot-form input[type="text"]:not([name="company_website"])') || document.querySelector('.chatbot-form textarea');
                  return Boolean(input);
                })()"""
            )
            self.assertTrue(opened, "Chatbot input could not be located/opened on /")

            # Submit a message into the chatbot
            submitted = cdp.eval_js(
                """(() => {
                  const input = document.querySelector('#chatbot-input') || document.querySelector('[data-chatbot-input]') || document.querySelector('.chatbot-input') || document.querySelector('.chatbot-form input[type="text"]:not([name="company_website"])') || document.querySelector('.chatbot-form textarea');
                  const form = input.closest('form');
                  input.value = 'Snow shoveling at 9200 Wolf Ranch Pkwy 80924, 2-car driveway, 3 inches';
                  input.dispatchEvent(new Event('input', { bubbles: true }));
                  if (form) {
                    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                    return true;
                  }
                  const sendBtn = document.querySelector('[data-chatbot-send], #chatbot-send, .chatbot-send');
                  if (sendBtn) { sendBtn.click(); return true; }
                  return false;
                })()"""
            )
            self.assertTrue(submitted, "Failed to submit chatbot message")

            # Wait for assistant reply with "Starting at" and verbatim disclaimer
            cdp.wait_until(
                f"""(() => {{
                  const msgs = document.querySelectorAll('[data-chatbot-messages], #chatbot-messages, .chatbot-messages');
                  const text = Array.from(msgs).map(m => m.textContent || '').join(' ');
                  return text.includes('Starting at') && text.includes({json.dumps(DISCLAIMER)});
                }})()""",
                timeout=15.0,
            )

            # Verify booking handoff link/button navigates to booking.html and prefills form
            handoff_clicked = cdp.eval_js(
                """(() => {
                  const els = Array.from(document.querySelectorAll('#chatbot-messages [data-chatbot-book], [data-chatbot-book], #chatbot-messages button'));
                  const target = els.find(el => /Continue to Booking|Book This|Proceed to Booking/i.test(el.textContent || ''));
                  if (!target) return false;
                  target.click();
                  return true;
                })()"""
            )
            self.assertTrue(handoff_clicked, "Continue to Booking handoff button/link not found after quote")

            cdp.wait_until("window.location.pathname.endsWith('/booking.html')", timeout=10.0)
            cdp.wait_until("document.readyState === 'complete'", timeout=10.0)

            prefill_check = cdp.eval_js(
                """(() => {
                  const addr = document.querySelector('input[name="address"], #booking-address');
                  const svc = document.querySelector('select[name="service"], input[name="service"], #booking-service');
                  const ss = sessionStorage.getItem('peaks_booking_prefill') || '';
                  return {
                    href: window.location.href,
                    addrVal: addr ? addr.value : '',
                    svcVal: svc ? svc.value : '',
                    sessionStorage: ss,
                  };
                })()"""
            )
            self.assertTrue(
                "80924" in prefill_check["addrVal"] or "80924" in prefill_check["sessionStorage"] or "80924" in prefill_check["href"],
                f"Expected booking prefill to preserve Wolf Ranch address: {prefill_check}",
            )

    def test_booking_and_hiring_forms_live_e2e(self) -> None:
        with PeaksLocalServer(unconfigured=False) as srv, ChromeCDP() as cdp:
            cdp.set_viewport(1440, 900, mobile=False)

            # E2E Booking Form
            cdp.navigate(f"{srv.base_url}/booking.html")
            cdp.eval_js(
                """(() => {
                  const form = document.querySelector('form[data-booking-form], #booking-form, form');
                  const setVal = (sel, val) => {
                    const el = form.querySelector(sel);
                    if (!el) return;
                    if (el.tagName === 'SELECT') {
                      const opt = Array.from(el.options).find(o => o.value && !o.disabled);
                      el.value = opt ? opt.value : val;
                    } else {
                      el.value = val;
                    }
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                  };
                  setVal('input[name="name"], #booking-name', 'Morgan Avery');
                  setVal('input[name="address"], #booking-address', '9200 Wolf Ranch Pkwy, Colorado Springs, CO 80924');
                  setVal('select[name="service"], input[name="service"], #booking-service', 'Snow Shoveling + Concrete-Safe Ice Melt');
                  setVal('input[name="email"], #booking-email', 'morgan@example.com');
                  setVal('textarea[name="notes"], #booking-notes', 'Standard 2-car driveway');
                  form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                })()"""
            )
            cdp.wait_until(
                """(() => {
                  const txt = document.body.innerText || '';
                  return /booking|received|confirmed|request id|bk_/i.test(txt) && !/please enter|required/i.test((document.querySelector('[data-form-status], .form-status, #booking-status') || {}).textContent || '');
                })()""",
                timeout=12.0,
            )
            time.sleep(0.3)
            self.assertEqual(len(srv.state.d1_state["bookings"]), 1, "Booking E2E form did not persist to D1")

            # E2E Hiring Form
            cdp.navigate(f"{srv.base_url}/hiring.html")
            cdp.eval_js(
                """(() => {
                  const form = document.querySelector('form[data-hiring-form], #hiring-form, form');
                  const setVal = (sel, val) => {
                    const el = form.querySelector(sel);
                    if (!el) return;
                    if (el.tagName === 'SELECT') {
                      const opt = Array.from(el.options).find(o => o.value && !o.disabled);
                      el.value = opt ? opt.value : val;
                    } else {
                      el.value = val;
                    }
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                  };
                  setVal('input[name="name"], #hiring-name', 'Casey Miller');
                  setVal('input[name="email"], #hiring-email', 'casey@example.com');
                  setVal('input[name="neighborhood"], #hiring-neighborhood', 'Wolf Ranch');
                  setVal('input[name="availability"], select[name="availability"], textarea[name="availability"], #hiring-availability', 'Weekends & after school');
                  const cb = form.querySelector('input[type="checkbox"][name*="parent" i], input[type="checkbox"]#parent-approved, input[type="checkbox"]');
                  if (cb) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); }
                  form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                })()"""
            )
            cdp.wait_until(
                """(() => {
                  const statusEl = document.querySelector('[data-form-status], .form-status, #hiring-status');
                  const txt = statusEl ? statusEl.textContent : document.body.innerText;
                  return /application|received|submitted|thank/i.test(txt || '');
                })()""",
                timeout=12.0,
            )
            time.sleep(0.3)
            self.assertEqual(len(srv.state.d1_state["hiring_applications"]), 1, "Hiring E2E form did not persist to D1")


if __name__ == "__main__":
    unittest.main(verbosity=2)
