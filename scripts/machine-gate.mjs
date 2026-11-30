#!/usr/bin/env node
/**
 * LICH30 machine gates for life.tranhatam.com (local, no deploy / no secrets).
 *
 *   node scripts/machine-gate.mjs
 *   LICH30_LIVE=1 node scripts/machine-gate.mjs   # also probe production (read-only)
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LIVE_HOST = "https://life.tranhatam.com";
const DEAD_HOST = "lifeintegrity.systems";

const pass = [];
const fail = [];

function check(name, ok, detail = "") {
  const line = detail ? `${name} — ${detail}` : name;
  if (ok) pass.push(line);
  else fail.push(line);
}

function stableStringify(obj) {
  const seen = new WeakSet();
  const sorter = (v) => {
    if (v && typeof v === "object") {
      if (seen.has(v)) return v;
      seen.add(v);
      if (Array.isArray(v)) return v.map(sorter);
      const out = {};
      Object.keys(v)
        .sort()
        .forEach((k) => {
          out[k] = sorter(v[k]);
        });
      return out;
    }
    return v;
  };
  return JSON.stringify(sorter(obj));
}

function sha256Hex(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function isImageMagic(buf, kind) {
  if (kind === "png") return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (kind === "ico") return buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00;
  if (kind === "svg") return buf.toString("utf8", 0, 200).includes("<svg");
  return false;
}

// ── M1 tree ──────────────────────────────────────────────────────────
const htmlPath = join(ROOT, "index.html");
check("M1_index_html", existsSync(htmlPath));
const htmlBuf = readFileSync(htmlPath);
const html = htmlBuf.toString("utf8");
const htmlSha = createHash("sha256").update(htmlBuf).digest("hex");
check("M1_index_nonempty", htmlBuf.length > 1000, `${htmlBuf.length}B sha=${htmlSha.slice(0, 12)}`);

for (const [file, kind] of [
  ["favicon.ico", "ico"],
  ["favicon.png", "png"],
  ["favicon.svg", "svg"],
  ["og.png", "png"],
  ["_headers", null],
]) {
  const p = join(ROOT, file);
  const exists = existsSync(p);
  check(`M1_asset_${file}`, exists, exists ? `${statSync(p).size}B` : "missing");
  if (exists && kind) {
    const buf = readFileSync(p);
    check(`M1_magic_${file}`, isImageMagic(buf, kind));
  }
}

// ── M2 privacy: no external runtime deps ─────────────────────────────
check("M2_no_external_script_src", !/<script[^>]+src=/i.test(html));
check("M2_no_stylesheet_link", !/<link[^>]+rel=["']stylesheet["']/i.test(html));
check("M2_no_external_img", !/<img[^>]+src=["']https?:\/\//i.test(html));

const scriptBlocks = [...html.matchAll(/<script(?![^>]*type=["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((m) => m[1])
  .join("\n");
check("M3_no_fetch", !/\bfetch\s*\(/.test(scriptBlocks));
check("M3_no_xhr", !/XMLHttpRequest/.test(scriptBlocks));
check("M3_no_beacon", !/sendBeacon/.test(scriptBlocks));
check("M3_no_websocket", !/WebSocket/.test(scriptBlocks));
check("M3_localStorage_present", /localStorage/.test(scriptBlocks));
check("M3_no_session_or_idb", !/sessionStorage|indexedDB/.test(scriptBlocks));

// ── M4 host lock ─────────────────────────────────────────────────────
const deadRefs = [...html.matchAll(new RegExp(DEAD_HOST.replace(/\./g, "\\."), "g"))].length;
check("M4_no_dead_domain", deadRefs === 0, `refs=${deadRefs}`);
const liveRefs = [...html.matchAll(/https:\/\/life\.tranhatam\.com\//g)].length;
check("M4_live_host_refs", liveRefs >= 10, `refs=${liveRefs}`);
check("M4_canonical_live", html.includes('rel="canonical" href="https://life.tranhatam.com/"'));

// ── M5 integrity round-trip (mirrors page algorithm) ─────────────────
const record = {
  v: 1,
  id: randomUUID(),
  title: "LICH30",
  source: "machine-gate",
  time: "2026-11-30T00:00",
  link: null,
  note: null,
  createdAt: "2026-11-30T00:00:00.000Z",
};
const h1 = sha256Hex(stableStringify(record));
record.hash = h1;
const stripped = JSON.parse(JSON.stringify(record));
delete stripped.hash;
check("M5_record_hash_stable", h1 === sha256Hex(stableStringify(stripped)), h1.slice(0, 16));

const pkg = {
  schema: "life-integrity-package",
  version: 1,
  exportedAt: "2026-11-30T00:00:00.000Z",
  recordCount: 1,
  records: [record],
};
const ph = sha256Hex(stableStringify(pkg));
pkg.packageHash = ph;
const pkgCopy = JSON.parse(JSON.stringify(pkg));
delete pkgCopy.packageHash;
check("M5_package_hash_stable", ph === sha256Hex(stableStringify(pkgCopy)));

const mutated = JSON.parse(JSON.stringify(record));
mutated.title = "TAMPER";
delete mutated.hash;
check("M5_tamper_detected", sha256Hex(stableStringify(mutated)) !== h1);

// ── M6 CSP headers file ──────────────────────────────────────────────
const headers = readFileSync(join(ROOT, "_headers"), "utf8");
check("M6_csp_present", /Content-Security-Policy:/i.test(headers));
check("M6_csp_connect_none", /connect-src 'none'/.test(headers));
check("M6_frame_deny", /X-Frame-Options:\s*DENY/i.test(headers));

// ── M7 optional live probes (read-only) ──────────────────────────────
async function liveProbes() {
  const res = await fetch(`${LIVE_HOST}/`, { redirect: "follow" });
  check("L1_live_200", res.status === 200, `status=${res.status}`);
  const body = await res.text();
  const liveSha = createHash("sha256").update(body, "utf8").digest("hex");
  check("L1_live_matches_tree", liveSha === htmlSha, `live=${liveSha.slice(0, 12)} tree=${htmlSha.slice(0, 12)}`);
  check("L1_live_no_dead_domain", !body.includes(DEAD_HOST));

  for (const [path, expect] of [
    ["/og.png", "image/"],
    ["/favicon.ico", ""],
    ["/favicon.svg", "image/svg"],
  ]) {
    const r = await fetch(`${LIVE_HOST}${path}`, { redirect: "follow" });
    const ct = (r.headers.get("content-type") || "").toLowerCase();
    const ok = r.status === 200 && !ct.includes("text/html") && (expect === "" || ct.includes(expect.replace(/\/$/, "")));
    check(`L2_asset_${path}`, ok, `status=${r.status} ct=${ct || "?"}`);
  }

  // DNS dead domain must stay unresolved (or at least not silently hijacked into our product claims without GO)
  try {
    const r = await fetch(`https://${DEAD_HOST}/`, { redirect: "follow", signal: AbortSignal.timeout(8000) });
    check("L3_dead_domain_still_down", false, `unexpected HTTP ${r.status}`);
  } catch (e) {
    check("L3_dead_domain_still_down", true, String(e.cause?.code || e.code || e.message).slice(0, 80));
  }
}

const wantLive = process.env.LICH30_LIVE === "1";

const done = async () => {
  if (wantLive) {
    try {
      await liveProbes();
    } catch (e) {
      check("L0_live_probe_error", false, String(e.message || e));
    }
  }

  const summary = {
    surface: "life.tranhatam.com",
    mode: wantLive ? "local+live" : "local",
    pass: pass.length,
    fail: fail.length,
    htmlSha256: htmlSha,
    passes: pass,
    failures: fail,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (fail.length) process.exit(1);
};

await done();
