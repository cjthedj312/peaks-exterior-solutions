// tests/jsc_shim.mjs
// Executes a Cloudflare Pages Function module inside Apple JavaScriptCore (`jsc -m`).
// Usage: jsc -m tests/jsc_shim.mjs -- <payload_json_path>

const rawArgs = typeof arguments !== "undefined" ? Array.from(arguments) : [];
if (rawArgs.length < 1) {
  print(JSON.stringify({ ok: false, error: "Missing payload JSON path argument" }));
  if (typeof quit === "function") quit(1);
}

const payloadPath = rawArgs[0];
const payloadText = readFile(payloadPath);
const payload = JSON.parse(payloadText);

// --- Console Capture ---
const consoleLogs = [];
function formatConsoleArgs(args) {
  return args.map((a) => {
    if (typeof a === "string") return a;
    try { return JSON.stringify(a); } catch { return String(a); }
  }).join(" ");
}
globalThis.console = {
  log: (...args) => consoleLogs.push({ level: "log", text: formatConsoleArgs(args) }),
  info: (...args) => consoleLogs.push({ level: "info", text: formatConsoleArgs(args) }),
  warn: (...args) => consoleLogs.push({ level: "warn", text: formatConsoleArgs(args) }),
  error: (...args) => consoleLogs.push({ level: "error", text: formatConsoleArgs(args) }),
  debug: (...args) => consoleLogs.push({ level: "debug", text: formatConsoleArgs(args) }),
};

// --- Base64 & UTF-8 Helpers ---
function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  if (!b64) return new Uint8Array(0);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function utf8Encode(str) {
  const s = String(str ?? "");
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let code = s.charCodeAt(i);
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < s.length) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
        out.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        );
      } else {
        out.push(0xef, 0xbf, 0xbd);
      }
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(out);
}

function utf8Decode(input) {
  const u8 = input instanceof Uint8Array
    ? input
    : input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : ArrayBuffer.isView(input)
        ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
        : new Uint8Array(0);
  let out = "";
  let i = 0;
  while (i < u8.length) {
    const b0 = u8[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < u8.length) {
      const b1 = u8[i++] & 0x3f;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | b1);
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < u8.length) {
      const b1 = u8[i++] & 0x3f;
      const b2 = u8[i++] & 0x3f;
      out += String.fromCharCode(((b0 & 0x0f) << 12) | (b1 << 6) | b2);
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < u8.length) {
      const b1 = u8[i++] & 0x3f;
      const b2 = u8[i++] & 0x3f;
      const b3 = u8[i++] & 0x3f;
      let cp = ((b0 & 0x07) << 18) | (b1 << 12) | (b2 << 6) | b3;
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += "\uFFFD";
    }
  }
  return out;
}

if (typeof globalThis.TextEncoder === "undefined") {
  globalThis.TextEncoder = class TextEncoder {
    encode(str = "") { return utf8Encode(str); }
  };
}

if (typeof globalThis.TextDecoder === "undefined") {
  globalThis.TextDecoder = class TextDecoder {
    decode(buf = new Uint8Array(0)) { return utf8Decode(buf); }
  };
}

// --- Timers (wrap native jsc setTimeout to support clearTimeout) ---
const nativeSetTimeout = globalThis.setTimeout;
let nextTimerId = 1;
const cancelledTimers = new Set();

globalThis.setTimeout = function setTimeout(fn, delay = 0, ...args) {
  const id = nextTimerId++;
  if (typeof nativeSetTimeout === "function") {
    nativeSetTimeout(() => {
      if (!cancelledTimers.has(id)) {
        fn(...args);
      }
    }, Math.max(0, Number(delay) || 0));
  }
  return id;
};

globalThis.clearTimeout = function clearTimeout(id) {
  if (id !== undefined && id !== null) cancelledTimers.add(id);
};

// --- AbortController & AbortSignal ---
class AbortSignal {
  constructor() {
    this.aborted = false;
    this.reason = undefined;
    this.onabort = null;
    this._listeners = new Set();
  }
  addEventListener(type, fn) {
    if (type === "abort" && typeof fn === "function") this._listeners.add(fn);
  }
  removeEventListener(type, fn) {
    if (type === "abort") this._listeners.delete(fn);
  }
  throwIfAborted() {
    if (this.aborted) throw this.reason;
  }
  _trigger(reason) {
    if (this.aborted) return;
    this.aborted = true;
    this.reason = reason !== undefined ? reason : Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
    const ev = { type: "abort", target: this };
    if (typeof this.onabort === "function") {
      try { this.onabort(ev); } catch {}
    }
    for (const fn of this._listeners) {
      try { fn(ev); } catch {}
    }
  }
  static abort(reason) {
    const s = new AbortSignal();
    s._trigger(reason);
    return s;
  }
  static timeout(ms) {
    const s = new AbortSignal();
    globalThis.setTimeout(() => {
      s._trigger(Object.assign(new Error("The operation timed out."), { name: "TimeoutError" }));
    }, ms);
    return s;
  }
}

class AbortController {
  constructor() {
    this.signal = new AbortSignal();
  }
  abort(reason) {
    this.signal._trigger(reason);
  }
}

globalThis.AbortSignal = AbortSignal;
globalThis.AbortController = AbortController;

// --- crypto.randomUUID (keep crypto.subtle undefined so unguarded usage fails) ---
let uuidCounter = 0;
globalThis.crypto = {
  randomUUID() {
    uuidCounter += 1;
    const bytes = new Uint8Array(16);
    const now = Date.now() ^ (uuidCounter * 2654435761);
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256) ^ ((now >> ((i % 4) * 8)) & 0xff);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
};

// --- URLSearchParams & URL ---
class URLSearchParams {
  constructor(init = "") {
    this._pairs = [];
    if (typeof init === "string") {
      const cleaned = init.startsWith("?") ? init.slice(1) : init;
      if (cleaned) {
        for (const part of cleaned.split("&")) {
          if (!part) continue;
          const eq = part.indexOf("=");
          const k = eq === -1 ? part : part.slice(0, eq);
          const v = eq === -1 ? "" : part.slice(eq + 1);
          this._pairs.push([
            decodeURIComponent(k.replace(/\+/g, " ")),
            decodeURIComponent(v.replace(/\+/g, " ")),
          ]);
        }
      }
    } else if (Array.isArray(init)) {
      for (const [k, v] of init) this._pairs.push([String(k), String(v)]);
    } else if (init && typeof init === "object") {
      if (init instanceof URLSearchParams) {
        for (const [k, v] of init._pairs) this._pairs.push([k, v]);
      } else {
        for (const [k, v] of Object.entries(init)) this._pairs.push([String(k), String(v)]);
      }
    }
  }
  append(name, value) { this._pairs.push([String(name), String(value)]); }
  delete(name) {
    const key = String(name);
    this._pairs = this._pairs.filter(([k]) => k !== key);
  }
  get(name) {
    const key = String(name);
    const found = this._pairs.find(([k]) => k === key);
    return found ? found[1] : null;
  }
  getAll(name) {
    const key = String(name);
    return this._pairs.filter(([k]) => k === key).map(([, v]) => v);
  }
  has(name) {
    const key = String(name);
    return this._pairs.some(([k]) => k === key);
  }
  set(name, value) {
    const key = String(name);
    const val = String(value);
    let replaced = false;
    const next = [];
    for (const [k, v] of this._pairs) {
      if (k === key) {
        if (!replaced) {
          next.push([key, val]);
          replaced = true;
        }
      } else {
        next.push([k, v]);
      }
    }
    if (!replaced) next.push([key, val]);
    this._pairs = next;
  }
  sort() {
    this._pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }
  entries() { return this._pairs[Symbol.iterator](); }
  keys() { return this._pairs.map(([k]) => k)[Symbol.iterator](); }
  values() { return this._pairs.map(([, v]) => v)[Symbol.iterator](); }
  forEach(cb, thisArg) {
    for (const [k, v] of this._pairs) cb.call(thisArg, v, k, this);
  }
  [Symbol.iterator]() { return this.entries(); }
  toString() {
    return this._pairs
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&");
  }
}

class URL {
  constructor(input, base) {
    let raw = String(input);
    if (base !== undefined) {
      const b = base instanceof URL ? base : new URL(String(base));
      if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(raw)) {
        if (raw.startsWith("//")) {
          raw = `${b.protocol}${raw}`;
        } else if (raw.startsWith("/")) {
          raw = `${b.origin}${raw}`;
        } else if (raw.startsWith("?")) {
          raw = `${b.origin}${b.pathname}${raw}`;
        } else {
          const dir = b.pathname.replace(/\/[^/]*$/, "/");
          raw = `${b.origin}${dir}${raw}`;
        }
      }
    }
    const match = raw.match(/^([a-zA-Z][a-zA-Z\d+\-.]*:)\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/);
    if (!match) {
      throw new TypeError(`Invalid URL: ${raw}`);
    }
    this.protocol = match[1].toLowerCase();
    const authority = match[2];
    const atIdx = authority.lastIndexOf("@");
    const hostPort = atIdx >= 0 ? authority.slice(atIdx + 1) : authority;
    const colonIdx = hostPort.lastIndexOf(":");
    if (colonIdx > -1 && !hostPort.endsWith("]")) {
      this.hostname = hostPort.slice(0, colonIdx).toLowerCase();
      this.port = hostPort.slice(colonIdx + 1);
    } else {
      this.hostname = hostPort.toLowerCase();
      this.port = "";
    }
    this.host = this.port ? `${this.hostname}:${this.port}` : this.hostname;
    this.origin = `${this.protocol}//${this.host}`;
    this.pathname = match[3] || "/";
    this._search = match[4] || "";
    this.hash = match[5] || "";
    this.searchParams = new URLSearchParams(this._search);
  }
  get search() {
    const s = this.searchParams.toString();
    return s ? `?${s}` : "";
  }
  set search(val) {
    const s = String(val || "");
    this.searchParams = new URLSearchParams(s);
  }
  get href() {
    return `${this.origin}${this.pathname}${this.search}${this.hash}`;
  }
  toString() { return this.href; }
  toJSON() { return this.href; }
}

globalThis.URLSearchParams = URLSearchParams;
globalThis.URL = URL;

// --- Headers ---
class Headers {
  constructor(init) {
    this._map = new Map();
    if (!init) return;
    if (init instanceof Headers) {
      for (const [k, v] of init._map.entries()) this._map.set(k, v);
    } else if (Array.isArray(init)) {
      for (const [k, v] of init) this.append(k, v);
    } else if (typeof init === "object") {
      for (const [k, v] of Object.entries(init)) {
        if (v !== undefined) this.set(k, v);
      }
    }
  }
  _norm(name) { return String(name).toLowerCase(); }
  append(name, value) {
    const k = this._norm(name);
    const v = String(value);
    this._map.set(k, this._map.has(k) ? `${this._map.get(k)}, ${v}` : v);
  }
  delete(name) { this._map.delete(this._norm(name)); }
  get(name) {
    const v = this._map.get(this._norm(name));
    return v === undefined ? null : v;
  }
  has(name) { return this._map.has(this._norm(name)); }
  set(name, value) { this._map.set(this._norm(name), String(value)); }
  entries() { return this._map.entries(); }
  keys() { return this._map.keys(); }
  values() { return this._map.values(); }
  forEach(cb, thisArg) {
    for (const [k, v] of this._map.entries()) cb.call(thisArg, v, k, this);
  }
  [Symbol.iterator]() { return this._map.entries(); }
}
globalThis.Headers = Headers;

// --- Request & Response ---
function normalizeBodyBytes(body) {
  if (body === undefined || body === null) return new Uint8Array(0);
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  if (typeof body === "object" && body._bytes instanceof Uint8Array) return body._bytes.slice();
  if (body instanceof URLSearchParams) return utf8Encode(body.toString());
  return utf8Encode(String(body));
}

function makeBodyStream(bytes) {
  let consumed = false;
  return {
    _bytes: bytes,
    get locked() { return consumed; },
    getReader() {
      consumed = true;
      let done = false;
      return {
        async read() {
          if (done) return { done: true, value: undefined };
          done = true;
          return { done: false, value: bytes.slice() };
        },
        releaseLock() {},
        async cancel() {},
      };
    },
    async cancel() {},
  };
}

class Request {
  constructor(input, init = {}) {
    if (input instanceof Request) {
      this.url = input.url;
      this.method = (init.method || input.method || "GET").toUpperCase();
      this.headers = new Headers(init.headers || input.headers);
      this._bodyBytes = init.body !== undefined ? normalizeBodyBytes(init.body) : input._bodyBytes;
      this.signal = init.signal || input.signal || null;
    } else {
      this.url = String(input);
      this.method = (init.method || "GET").toUpperCase();
      this.headers = new Headers(init.headers);
      this._bodyBytes = normalizeBodyBytes(init.body);
      this.signal = init.signal || null;
    }
    this.bodyUsed = false;
  }
  get body() {
    return this._bodyBytes.length > 0 ? makeBodyStream(this._bodyBytes) : null;
  }
  async arrayBuffer() {
    this.bodyUsed = true;
    return this._bodyBytes.slice().buffer;
  }
  async text() {
    this.bodyUsed = true;
    return utf8Decode(this._bodyBytes);
  }
  async json() {
    const txt = await this.text();
    return JSON.parse(txt);
  }
  clone() {
    return new Request(this.url, {
      method: this.method,
      headers: new Headers(this.headers),
      body: this._bodyBytes.slice(),
      signal: this.signal,
    });
  }
}

class Response {
  constructor(body = null, init = {}) {
    this.status = init.status !== undefined ? Number(init.status) : 200;
    this.statusText = init.statusText || "";
    this.ok = this.status >= 200 && this.status < 300;
    this.headers = new Headers(init.headers);
    this._bodyBytes = normalizeBodyBytes(body);
    this.bodyUsed = false;
  }
  get body() {
    return this._bodyBytes.length > 0 ? makeBodyStream(this._bodyBytes) : null;
  }
  async arrayBuffer() {
    this.bodyUsed = true;
    return this._bodyBytes.slice().buffer;
  }
  async text() {
    this.bodyUsed = true;
    return utf8Decode(this._bodyBytes);
  }
  async json() {
    const txt = await this.text();
    return JSON.parse(txt);
  }
  clone() {
    return new Response(this._bodyBytes.slice(), {
      status: this.status,
      statusText: this.statusText,
      headers: new Headers(this.headers),
    });
  }
  static json(data, init = {}) {
    const headers = new Headers(init.headers);
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json; charset=utf-8");
    }
    return new Response(JSON.stringify(data), { ...init, headers });
  }
  static redirect(url, status = 302) {
    return new Response(null, { status, headers: { Location: String(url) } });
  }
}

globalThis.Request = Request;
globalThis.Response = Response;

// --- Mock fetch ---
const fetchCalls = [];
const mockFetchRules = Array.isArray(payload.mockFetch) ? payload.mockFetch : [];

globalThis.fetch = async function fetch(input, init = {}) {
  const req = input instanceof Request ? input : new Request(String(input), init);
  if (req.signal && req.signal.aborted) {
    throw req.signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" });
  }
  const bodyText = utf8Decode(req._bodyBytes);
  fetchCalls.push({
    url: req.url,
    method: req.method,
    headers: Object.fromEntries(req.headers.entries()),
    body: bodyText,
  });

  for (const rule of mockFetchRules) {
    if (rule.method && rule.method.toUpperCase() !== req.method) continue;
    if (rule.urlIncludes && !req.url.includes(rule.urlIncludes)) continue;
    if (rule.urlRegex && !new RegExp(rule.urlRegex).test(req.url)) continue;
    if (rule.throwError) {
      throw new Error(rule.throwError);
    }
    const respBody = rule.bodyBase64
      ? base64ToBytes(rule.bodyBase64)
      : rule.json !== undefined
        ? JSON.stringify(rule.json)
        : (rule.body ?? "");
    return new Response(respBody, {
      status: rule.status || 200,
      headers: rule.headers || (rule.json !== undefined ? { "content-type": "application/json" } : {}),
    });
  }

  throw new Error(`Unmocked fetch call in jsc_shim: ${req.method} ${req.url}`);
};

// --- In-Memory D1 & KV Harness ---
const d1State = payload.d1State && typeof payload.d1State === "object"
  ? payload.d1State
  : { bookings: [], hiring_applications: [], chat_leads: [] };

const kvState = payload.kvState && typeof payload.kvState === "object"
  ? payload.kvState
  : {};

function splitCsvRespectingParens(str) {
  const parts = [];
  let cur = "";
  let depth = 0;
  let quote = null;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (quote) {
      cur += ch;
      if (ch === quote && str[i - 1] !== "\\") quote = null;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      cur += ch;
    } else if (ch === "(") {
      depth++;
      cur += ch;
    } else if (ch === ")") {
      depth--;
      cur += ch;
    } else if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function executeD1Sql(sqlRaw, params = []) {
  const sql = String(sqlRaw || "").trim();
  const upper = sql.toUpperCase();

  if (upper.startsWith("CREATE ") || upper.startsWith("PRAGMA ")) {
    return { success: true, results: [], meta: { changes: 0, duration: 0.1 } };
  }

  // INSERT [OR REPLACE] INTO table (cols...) VALUES (vals...) [ON CONFLICT ...]
  const insertMatch = sql.match(
    /^INSERT\s+(?:OR\s+REPLACE\s+|OR\s+IGNORE\s+)?INTO\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]+)\)\s*VALUES\s*\(([\s\S]*?)\)(?:\s+ON\s+CONFLICT[\s\S]*)?;?$/i
  );
  if (insertMatch) {
    const table = insertMatch[1];
    const cols = insertMatch[2].split(",").map((c) => c.trim().replace(/^[`"]|[`"]$/g, ""));
    const valExprs = splitCsvRespectingParens(insertMatch[3]);
    if (!Array.isArray(d1State[table])) d1State[table] = [];
    const row = {};
    let paramIdx = 0;
    for (let i = 0; i < cols.length; i++) {
      const expr = (valExprs[i] || "").trim();
      if (expr === "?") {
        row[cols[i]] = params[paramIdx++];
      } else if (/^NULL$/i.test(expr)) {
        row[cols[i]] = null;
      } else if (/^datetime\(['"]now['"]\)$/i.test(expr) || /^CURRENT_TIMESTAMP$/i.test(expr)) {
        row[cols[i]] = new Date().toISOString();
      } else if (/^'(.*)'$/.test(expr)) {
        row[cols[i]] = expr.slice(1, -1).replace(/''/g, "'");
      } else if (/^-?\d+(\.\d+)?$/.test(expr)) {
        row[cols[i]] = Number(expr);
      } else {
        row[cols[i]] = expr;
      }
    }
    if (!row.created_at) row.created_at = new Date().toISOString();
    // Upsert support for chat_leads or ON CONFLICT
    if (/ON\s+CONFLICT|OR\s+REPLACE/i.test(sql) && row.session_id) {
      const existingIdx = d1State[table].findIndex((r) => r.session_id === row.session_id);
      if (existingIdx >= 0) {
        d1State[table][existingIdx] = { ...d1State[table][existingIdx], ...row, updated_at: new Date().toISOString() };
        return { success: true, results: [], meta: { changes: 1, duration: 0.1 } };
      }
    }
    d1State[table].push(row);
    return { success: true, results: [], meta: { changes: 1, last_row_id: d1State[table].length, duration: 0.1 } };
  }

  // SELECT ... FROM table [WHERE col = ?] [LIMIT n]
  const selectMatch = sql.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+WHERE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*\?)?[\s\S]*?;?$/i);
  if (selectMatch) {
    const table = selectMatch[2];
    const whereCol = selectMatch[3];
    let rows = Array.isArray(d1State[table]) ? d1State[table].slice() : [];
    if (whereCol) {
      rows = rows.filter((r) => r[whereCol] === params[0]);
    }
    return { success: true, results: rows, meta: { duration: 0.1 } };
  }

  return { success: true, results: [], meta: { changes: 0, duration: 0.1 } };
}

function makePreparedStatement(sql, boundParams = []) {
  return {
    bind(...args) {
      return makePreparedStatement(sql, args);
    },
    async run() {
      return executeD1Sql(sql, boundParams);
    },
    async all() {
      return executeD1Sql(sql, boundParams);
    },
    async first(colName) {
      const res = executeD1Sql(sql, boundParams);
      const row = res.results[0] || null;
      if (!row) return null;
      return colName ? row[colName] ?? null : row;
    },
    async raw() {
      const res = executeD1Sql(sql, boundParams);
      return res.results.map((r) => Object.values(r));
    },
  };
}

const mockDB = {
  prepare(sql) { return makePreparedStatement(sql); },
  async batch(statements) {
    const out = [];
    for (const st of statements) out.push(await st.all());
    return out;
  },
  async exec(sql) {
    return executeD1Sql(sql, []);
  },
};

const mockKV = {
  async get(key, options) {
    const val = kvState[String(key)];
    if (val === undefined) return null;
    if (options === "json" || (options && options.type === "json")) {
      return typeof val === "string" ? JSON.parse(val) : val;
    }
    return typeof val === "string" ? val : JSON.stringify(val);
  },
  async put(key, value) {
    kvState[String(key)] = typeof value === "string" ? value : JSON.stringify(value);
  },
  async delete(key) {
    delete kvState[String(key)];
  },
  async list({ prefix = "" } = {}) {
    const keys = Object.keys(kvState)
      .filter((k) => k.startsWith(prefix))
      .map((name) => ({ name }));
    return { keys, list_complete: true };
  },
};

// --- Assemble env ---
const env = { ...(payload.env || {}) };
if (!payload.unconfigured) {
  if (payload.enableD1 !== false) env.DB = mockDB;
  if (payload.enableKV !== false) env.LEADS_KV = mockKV;
}
if (payload.mockWorkersAi) {
  env.AI = {
    async run(model, input) {
      return payload.mockWorkersAi;
    },
  };
}
if (payload.mockQuoteAgent) {
  env.QUOTE_AGENT = {
    async fetch(req) {
      if (payload.mockQuoteAgent.throwError) {
        throw new Error(payload.mockQuoteAgent.throwError);
      }
      return new Response(JSON.stringify(payload.mockQuoteAgent.json || {}), {
        status: payload.mockQuoteAgent.status || 200,
        headers: { "content-type": "application/json" },
      });
    },
  };
}

// --- Execute Module ---
try {
  const moduleSpecifier = payload.modulePath.startsWith("file://")
    ? decodeURI(payload.modulePath.slice(7))
    : payload.modulePath;
  const mod = await import(moduleSpecifier);

  const method = (payload.method || "GET").toUpperCase();
  const methodHandlerName = `onRequest${method.charAt(0)}${method.slice(1).toLowerCase()}`;
  const handler = mod[methodHandlerName] || mod.onRequest;
  if (typeof handler !== "function") {
    print(JSON.stringify({
      status: 405,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ok: false, error: `Method ${method} not allowed` }),
      bodyBase64: bytesToBase64(utf8Encode(JSON.stringify({ ok: false, error: `Method ${method} not allowed` }))),
      consoleLogs,
      d1State,
      kvState,
      fetchCalls,
    }));
    if (typeof quit === "function") quit(0);
  }

  const reqBodyBytes = payload.bodyBase64 ? base64ToBytes(payload.bodyBase64) : new Uint8Array(0);
  const request = new Request(payload.url || "http://127.0.0.1/api/health", {
    method,
    headers: payload.headers || {},
    body: method === "GET" || method === "HEAD" ? undefined : reqBodyBytes,
  });

  const pendingPromises = [];
  const context = {
    request,
    env,
    params: payload.params || {},
    waitUntil(p) { pendingPromises.push(Promise.resolve(p)); },
    passThroughOnException() {},
    next() { return new Response("Not Found", { status: 404 }); },
    data: {},
  };

  const response = await handler(context);
  if (pendingPromises.length > 0) {
    await Promise.allSettled(pendingPromises);
  }
  if (typeof drainMicrotasks === "function") {
    drainMicrotasks();
  }

  const respBuf = await response.arrayBuffer();
  const respBytes = new Uint8Array(respBuf);
  const respHeaders = {};
  for (const [k, v] of response.headers.entries()) {
    respHeaders[k] = v;
  }

  print(JSON.stringify({
    status: response.status,
    headers: respHeaders,
    body: utf8Decode(respBytes),
    bodyBase64: bytesToBase64(respBytes),
    consoleLogs,
    d1State,
    kvState,
    fetchCalls,
  }));
} catch (err) {
  const errPayload = JSON.stringify({
    ok: false,
    error: err && err.message ? err.message : String(err),
    stack: err && err.stack ? String(err.stack) : "",
  });
  print(JSON.stringify({
    status: 500,
    headers: { "content-type": "application/json" },
    body: errPayload,
    bodyBase64: bytesToBase64(utf8Encode(errPayload)),
    consoleLogs,
    d1State,
    kvState,
    fetchCalls,
    shimError: err && err.message ? err.message : String(err),
  }));
}
