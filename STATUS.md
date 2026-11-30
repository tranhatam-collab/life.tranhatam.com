# Life Integrity Systems — STATUS

**Surface:** `life.tranhatam.com`  
**Role:** Local-first integrity recorder (single static HTML)  
**Updated:** 2026-11-30  
**Verdict:** LICH30 **máy** audit — cổng local **ĐÓNG** trên `cursor/lich30-e2e-audit-life-24c4@a1e2a0a` (`node scripts/machine-gate.mjs` 29/29); production vẫn baseline `main@a493782` (byte-identical tới tree cũ tại 2026-11-30T19:33Z). **Không self-GO / không deploy / không đụng secrets** trong vòng LICH30.

**Baseline đang chạy production:** `main@a493782` — Cloudflare front (`server: cloudflare`), `https://life.tranhatam.com/` HTTP 200, body sha256 `961e1fe6b27d…1116990` **trùng** repo `index.html` tại audit time (2026-11-30T19:33Z).  
**www:** `https://www.life.tranhatam.com/` → 200.  
**Canonical cũ `lifeintegrity.systems`:** DNS **NXDOMAIN / không resolve** (probe 2026-11-30) — 20 URL meta/JSON-LD trên live vẫn trỏ domain chết; đã vá trên nhánh audit (chờ Founder GO + deploy).  
**Assets live:** `/og.png` và `/favicon.ico` trả **HTML** (cùng body trang) — thiếu file tĩnh thật trên production; đã thêm `og.png` / `favicon.*` trên nhánh audit.

## Founder decisions

| Date | Decision | Scope / conditions |
|------|----------|--------------------|
| — | *(chưa có GO ghi nhận cho baseline mới)* | Merge/deploy nhánh LICH30 cần Founder GO riêng. Không self-GO. |

## Path lock

- App = một file `index.html` + assets tĩnh (`og.png`, `favicon.*`)
- Storage = `localStorage` key `life_integrity_records_v1` only
- Hash = SHA-256 qua `crypto.subtle` (secure context); package schema `life-integrity-package` v1
- Không API, không auth, không cloud sync

## Cổng máy (LICH30 2026-11-30)

| Gate | Kết quả | Evidence |
|------|---------|----------|
| M1 tree + assets | **PASS** (nhánh) | `index.html`, `og.png`, `favicon.ico/png/svg`, `_headers` |
| M2/M3 privacy | **PASS** | Không `script src` ngoài; không fetch/XHR/beacon/WebSocket; chỉ `localStorage` |
| M4 host lock | **PASS** (nhánh) / **FAIL** (live `a493782`) | 0× `lifeintegrity.systems`; canonical = `life.tranhatam.com` |
| M5 hash round-trip | **PASS** | `node scripts/machine-gate.mjs` — record + package hash ổn định, tamper detect |
| M6 CSP file | **PASS** (nhánh) | `_headers` → `connect-src 'none'`, `X-Frame-Options: DENY` |
| L1 live==tree | **PASS** @ `a493782` | sha256 body trùng; sẽ **FAIL** sau khi deploy nhánh mới (đúng kỳ vọng) |
| L2 live assets | **FAIL** @ live | og/favicon vẫn HTML cho tới deploy |
| L3 dead DNS | **PASS** | `lifeintegrity.systems` không resolve |

Chạy local: `node scripts/machine-gate.mjs`  
Live (chỉ đọc): `LICH30_LIVE=1 node scripts/machine-gate.mjs`

## CI

- Workflow `.github/workflows/machine-gate.yml` — chạy cổng máy trên PR/push; **không** deploy.

## Open / next (không làm trong vòng máy này)

1. **Founder GO** rồi merge/deploy nhánh audit → đóng L2 + M4 trên live; xác nhận lại bằng `LICH30_LIVE=1`.
2. Quyết định domain thương hiệu: giữ `life.tranhatam.com` làm canonical, hoặc mua/DNS `lifeintegrity.systems` rồi đổi lại có chủ đích (hiện NXDOMAIN).
3. Siết edge: bỏ `access-control-allow-origin: *` trên response HTML nếu do Pages/Workers set mặc định; xác nhận `_headers` CSP thật sự apply sau deploy; cân nhắc HSTS.
