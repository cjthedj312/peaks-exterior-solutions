#!/usr/bin/env python3
"""Local development and verification server for Peaks Exterior Solutions.

Serves `public/` strictly as the static document root on 127.0.0.1:<port>
and executes `/api/*` Cloudflare Pages Functions via Apple JavaScriptCore
(`jsc -m tests/jsc_shim.mjs`) with an in-memory D1/KV mock environment.
"""

from __future__ import annotations

import argparse
import base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
from typing import Any, Dict, List, Optional
import urllib.parse

TESTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TESTS_DIR.parent
PUBLIC_DIR = REPO_ROOT / "public"
FUNCTIONS_API_DIR = REPO_ROOT / "functions" / "api"
JSC_SHIM = TESTS_DIR / "jsc_shim.mjs"
JSC_BIN = Path("/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc")

EXTRA_MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".xml": "application/xml; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".ico": "image/x-icon",
}

HOP_BY_HOP_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "content-length",
}


def guess_content_type(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in EXTRA_MIME_TYPES:
        return EXTRA_MIME_TYPES[ext]
    mime, _ = mimetypes.guess_type(str(path))
    return mime or "application/octet-stream"


def invoke_pages_function(
    module_path: Path,
    method: str,
    url: str,
    headers: Optional[Dict[str, str]] = None,
    body_bytes: bytes = b"",
    env_overrides: Optional[Dict[str, str]] = None,
    d1_state: Optional[Dict[str, List[Dict[str, Any]]]] = None,
    kv_state: Optional[Dict[str, Any]] = None,
    mock_fetch: Optional[List[Dict[str, Any]]] = None,
    unconfigured: bool = False,
    enable_d1: bool = True,
    enable_kv: bool = True,
    mock_workers_ai: Optional[Any] = None,
    mock_quote_agent: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    if not JSC_BIN.exists():
        raise RuntimeError(f"JavaScriptCore binary not found at {JSC_BIN}")
    payload = {
        "modulePath": str(module_path.resolve()),
        "method": method.upper(),
        "url": url,
        "headers": headers or {},
        "bodyBase64": base64.b64encode(body_bytes).decode("ascii") if body_bytes else "",
        "env": env_overrides or {},
        "d1State": d1_state if d1_state is not None else {"bookings": [], "hiring_applications": [], "chat_leads": []},
        "kvState": kv_state if kv_state is not None else {},
        "mockFetch": mock_fetch or [],
        "unconfigured": unconfigured,
        "enableD1": enable_d1,
        "enableKV": enable_kv,
        "mockWorkersAi": mock_workers_ai,
        "mockQuoteAgent": mock_quote_agent,
    }

    with tempfile.NamedTemporaryFile("w", suffix=".json", encoding="utf-8", delete=False) as tf:
        json.dump(payload, tf)
        temp_path = tf.name

    try:
        proc = subprocess.run(
            [str(JSC_BIN), "-m", str(JSC_SHIM), "--", temp_path],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            timeout=15,
        )
    finally:
        try:
            os.unlink(temp_path)
        except OSError:
            pass

    if proc.returncode != 0:
        raise RuntimeError(
            f"jsc exited with code {proc.returncode}: stdout={proc.stdout!r}, stderr={proc.stderr!r}"
        )

    lines = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    if not lines:
        raise RuntimeError(f"jsc_shim produced empty stdout; stderr={proc.stderr!r}")

    return json.loads(lines[-1])


class PeaksServerState:
    def __init__(
        self,
        unconfigured: bool = False,
        env_overrides: Optional[Dict[str, str]] = None,
        mock_fetch: Optional[List[Dict[str, Any]]] = None,
        enable_d1: bool = True,
        enable_kv: bool = True,
        mock_workers_ai: Optional[Any] = None,
        mock_quote_agent: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.lock = threading.Lock()
        self.unconfigured = unconfigured
        self.env_overrides = dict(env_overrides or {})
        self.mock_fetch = list(mock_fetch or [])
        self.enable_d1 = enable_d1
        self.enable_kv = enable_kv
        self.mock_workers_ai = mock_workers_ai
        self.mock_quote_agent = mock_quote_agent
        self.d1_state: Dict[str, List[Dict[str, Any]]] = {
            "bookings": [],
            "hiring_applications": [],
            "chat_leads": [],
        }
        self.kv_state: Dict[str, Any] = {}
        self.fetch_calls: List[Dict[str, Any]] = []


class _PeaksHTTPHandler(BaseHTTPRequestHandler):
    server_version = "PeaksLocalDev/1.0"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        if os.environ.get("PEAKS_SERVER_VERBOSE") == "1":
            super().log_message(format, *args)

    def _send_json(self, status: int, data: Dict[str, Any]) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _handle_api(self, method: str) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        endpoint = parsed.path[len("/api/") :].strip("/")
        if not endpoint or not re.fullmatch(r"[a-zA-Z0-9_-]+", endpoint):
            self._send_json(404, {"ok": False, "error": "API endpoint not found"})
            return

        module_path = FUNCTIONS_API_DIR / f"{endpoint}.js"
        if not module_path.is_file():
            self._send_json(404, {"ok": False, "error": f"Function /api/{endpoint} not found"})
            return

        content_len = int(self.headers.get("Content-Length", "0") or "0")
        if content_len > 2 * 1024 * 1024:
            self._send_json(413, {"ok": False, "error": "Payload too large"})
            return
        body_bytes = self.rfile.read(content_len) if content_len > 0 else b""

        req_headers = {k.lower(): v for k, v in self.headers.items()}
        host = self.headers.get("Host") or f"127.0.0.1:{self.server.server_port}"
        full_url = f"http://{host}{self.path}"

        state: PeaksServerState = self.server.peaks_state  # type: ignore[attr-defined]
        with state.lock:
            result = invoke_pages_function(
                module_path=module_path,
                method=method,
                url=full_url,
                headers=req_headers,
                body_bytes=body_bytes,
                env_overrides=state.env_overrides,
                d1_state=state.d1_state,
                kv_state=state.kv_state,
                mock_fetch=state.mock_fetch,
                unconfigured=state.unconfigured,
                enable_d1=state.enable_d1,
                enable_kv=state.enable_kv,
                mock_workers_ai=state.mock_workers_ai,
                mock_quote_agent=state.mock_quote_agent,
            )
            if isinstance(result.get("d1State"), dict):
                state.d1_state = result["d1State"]
            if isinstance(result.get("kvState"), dict):
                state.kv_state = result["kvState"]
            if isinstance(result.get("fetchCalls"), list):
                state.fetch_calls.extend(result["fetchCalls"])

        resp_bytes = base64.b64decode(result.get("bodyBase64", ""))
        self.send_response(int(result.get("status", 200)))
        for k, v in (result.get("headers") or {}).items():
            if k.lower() not in HOP_BY_HOP_HEADERS:
                self.send_header(k, v)
        self.send_header("Content-Length", str(len(resp_bytes)))
        self.end_headers()
        if method != "HEAD":
            self.wfile.write(resp_bytes)

    def _handle_static(self, method: str) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        rel_path = urllib.parse.unquote(parsed.path)
        if rel_path.startswith("/api/"):
            self._handle_api(method)
            return

        if not PUBLIC_DIR.is_dir():
            self.send_error(404, "public/ directory not found")
            return

        if rel_path == "/" or rel_path == "":
            candidate = PUBLIC_DIR / "index.html"
        else:
            # Strip leading slash and prevent traversal outside public/
            clean = rel_path.lstrip("/")
            if clean.startswith(".") or "/." in clean:
                self.send_error(404, "Not Found")
                return
            candidate = PUBLIC_DIR / clean
            if candidate.is_dir():
                candidate = candidate / "index.html"

        try:
            resolved = candidate.resolve()
            public_resolved = PUBLIC_DIR.resolve()
            if not resolved.is_relative_to(public_resolved):
                self.send_error(404, "Not Found")
                return
        except Exception:
            self.send_error(404, "Not Found")
            return

        if not resolved.is_file():
            self.send_error(404, "Not Found")
            return

        data = resolved.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", guess_content_type(resolved))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if method != "HEAD":
            self.wfile.write(data)

    def do_GET(self) -> None:
        self._handle_static("GET")

    def do_HEAD(self) -> None:
        self._handle_static("HEAD")

    def do_POST(self) -> None:
        if urllib.parse.urlsplit(self.path).path.startswith("/api/"):
            self._handle_api("POST")
        else:
            self.send_error(405, "Method Not Allowed")

    def do_OPTIONS(self) -> None:
        if urllib.parse.urlsplit(self.path).path.startswith("/api/"):
            self._handle_api("OPTIONS")
        else:
            self.send_error(405, "Method Not Allowed")


class PeaksLocalServer:
    def __init__(
        self,
        host: str = "127.0.0.1",
        port: int = 0,
        unconfigured: Optional[bool] = None,
        env_overrides: Optional[Dict[str, str]] = None,
        mock_fetch: Optional[List[Dict[str, Any]]] = None,
        enable_d1: bool = True,
        enable_kv: bool = True,
        mock_workers_ai: Optional[Any] = None,
        mock_quote_agent: Optional[Dict[str, Any]] = None,
    ) -> None:
        if unconfigured is None:
            unconfigured = os.environ.get("PEAKS_TEST_UNCONFIGURED") == "1"
        self.state = PeaksServerState(
            unconfigured=unconfigured,
            env_overrides=env_overrides,
            mock_fetch=mock_fetch,
            enable_d1=enable_d1,
            enable_kv=enable_kv,
            mock_workers_ai=mock_workers_ai,
            mock_quote_agent=mock_quote_agent,
        )
        self.httpd = ThreadingHTTPServer((host, port), _PeaksHTTPHandler)
        self.httpd.peaks_state = self.state  # type: ignore[attr-defined]
        self.host = host
        self.port = self.httpd.server_port
        self.base_url = f"http://{self.host}:{self.port}"
        self._thread: Optional[threading.Thread] = None

    def start(self) -> "PeaksLocalServer":
        self._thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self._thread.start()
        return self

    def stop(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        if self._thread:
            self._thread.join(timeout=3)

    def __enter__(self) -> "PeaksLocalServer":
        return self.start()

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.stop()


def main() -> None:
    parser = argparse.ArgumentParser(description="Peaks Exterior Solutions local dev & test server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8788)
    parser.add_argument("--unconfigured", action="store_true")
    args = parser.parse_args()

    srv = PeaksLocalServer(host=args.host, port=args.port, unconfigured=args.unconfigured)
    print(f"Peaks local server listening at {srv.base_url} (public_dir={PUBLIC_DIR})")
    try:
        srv.httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.stop()


if __name__ == "__main__":
    main()
