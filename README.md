# fus3 // b0mb

<img src="assets/scrot.png" />

**fus3** is the operator web interface for **b0mb** — a red team infrastructure
API (the backend of [p3ng0s](https://leosmith.wtf/rice/)). It is a fully static HTML/CSS/vanilla-JS
GUI with **zero external dependencies**: no CDN, no frameworks, no jQuery, no
Bootstrap. Clone it, serve it, point it at your own b0mb instance and go.

Heavily inspired by the older `xss_bomb` project, whose log endpoints live on
inside b0mb (ported 1:1).

## Features

| Page | What it does |
|---|---|
| `index.html` | Login: API URL, auth prefix, username, password, TOTP. Restores existing sessions automatically. |
| `dashboard.html` | Units overview + agent queue side by side, **endpoint generator** (unit/method/type matrix with live URL + copyable snippets), `f4k3` iframe embed of the target domain. |
| `units.html` | Full unit management: create, switch mode (`boot`/`dropbox`/`hashcat`), delete, loot upload (multipart), one-time LOOT link generation, per-unit log viewer with pagination + click-to-inspect (headers / raw JSON). |
| `logs.html` | All-logs dashboard: paginated `GET /l/` feed, unit filter, optional 10s auto-refresh, log inspector. |
| `agents.html` | Agent queue: accept agents (assigning an uploaded payload by filename), malware upload, one-time-link (OTL) generation. |
| `settings.html` | Operator VPN file generation (`.ovpn` download). |

### Endpoint generator

Builds ready-to-use hit URLs against your units, with every query value
properly `encodeURIComponent`-ed:

| Type | Shape | Notes |
|---|---|---|
| normal hit | `/l/{unit}` | no args, replies `ok` — any HTTP method works |
| redirect | `/l/{unit}?url={target}` | redirects the victim |
| content serve | `/l/{unit}?mime={ct}&inject={body}` | body served as `Content-Type: mime` |
| picture | `/l/{unit}/pic` | 1px tracking pixel |
| iframe | `/l/{unit}/frame?url={u}&inject={js}&title={t}` | `url` required, JS inject + title optional |

## Quick start

fus3 is a flat static site. Serve it with anything:

```bash
python3 -m http.server 8080
# open http://localhost:8080/index.html
```

No build step. No install. Open `index.html`, fill in:

1. **API URL** — your b0mb instance (e.g. `https://api.example.org`)
2. **Auth prefix** — the secret path segment hiding the operator auth routes
3. **Credentials** — username, password and a current TOTP code

The GUI stores the config + tokens in `localStorage` (namespaced `b0mb_*` keys)
and keeps the session alive by transparently refreshing the access token on
401s — including retrying the failed request once.

## Authentication flow

1. `POST {URL}/{AUTH_PREFIX}/login` `{username, password, otp_code}` → `refreshToken`
2. `GET {URL}/{AUTH_PREFIX}/refresh` (Bearer refreshToken) → `accessToken`
3. All operator endpoints use Bearer `accessToken`
4. `POST {URL}/{AUTH_PREFIX}/logout` ends the session (localStorage is cleared client-side regardless)

`AUTH_PREFIX` is a mandatory secret path segment — real operator auth is hidden
behind it, so scanners and opportunistic hits land on decoy routes.

## Storage keys

| Key | Content |
|---|---|
| `b0mb_url` | API base URL |
| `b0mb_auth_prefix` | secret auth path segment |
| `b0mb_refresh_token` | long-lived session token (reusable, no rotation) |
| `b0mb_access_token` | short-lived bearer token (auto-refreshed) |

## Project structure

```
index.html        login
dashboard.html    overview + endpoint generator + f4k3 embed
units.html        unit management + per-unit logs
logs.html         all logs
agents.html       agent queue handling
settings.html     operator VPN generation
app.js            shared helpers: storage, auth guard, api() wrapper, nav, toasts
style.css         shared theme (dark green terminal aesthetic)
assets/           logo + favicon
```

## Notes

- `GET /download` is intentionally **never** called by the GUI — it is consumed
  exclusively by units/agents, never by operators.
- One-time loot/OTL JWTs returned by the API are opaque (encrypted payload);
  fus3 treats them as plain strings.

## Disclaimer

fus3 is operator tooling for **authorized red team engagements and lab use**.
Do not deploy against systems you do not own or have explicit written
permission to test.
