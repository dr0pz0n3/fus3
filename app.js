"use strict";

const B0MB_KEYS = {
  url: "b0mb_url",
  prefix: "b0mb_auth_prefix",
  refresh: "b0mb_refresh_token",
  access: "b0mb_access_token",
};

const Store = {
  get url() { return localStorage.getItem(B0MB_KEYS.url) || ""; },
  get prefix() { return localStorage.getItem(B0MB_KEYS.prefix) || ""; },
  get refresh() { return localStorage.getItem(B0MB_KEYS.refresh) || ""; },
  get access() { return localStorage.getItem(B0MB_KEYS.access) || ""; },
  hasSession() { return !!(this.url && this.prefix && this.refresh); },
  setLogin(url, prefix, refreshToken) {
    localStorage.setItem(B0MB_KEYS.url, url.replace(/\/+$/, ""));
    localStorage.setItem(B0MB_KEYS.prefix, prefix.replace(/^\/+|\/+$/g, ""));
    localStorage.setItem(B0MB_KEYS.refresh, refreshToken);
  },
  setAccess(token) { localStorage.setItem(B0MB_KEYS.access, token); },
  clear() {
    for (const k of Object.values(B0MB_KEYS)) localStorage.removeItem(k);
  },
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function fmtTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? String(iso ?? "") : d.toLocaleString();
}

function stripIp(ip) {
  return String(ip ?? "").replace(/^::ffff:/, "");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    ta.remove();
    return ok;
  }
}

function downloadBlob(filename, content, mime = "text/plain") {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function toast(msg, type = "ok") {
  let host = $("#toasts");
  if (!host) {
    host = document.createElement("div");
    host.id = "toasts";
    document.body.appendChild(host);
  }
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => {
    el.classList.add("gone");
    setTimeout(() => el.remove(), 350);
  }, 3500);
}

async function refreshAccessToken() {
  if (!Store.hasSession()) return false;
  try {
    const res = await fetch(`${Store.url}/${Store.prefix}/refresh`, {
      headers: { Authorization: `Bearer ${Store.refresh}` },
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (!data || !data.accessToken) return false;
    Store.setAccess(data.accessToken);
    return true;
  } catch (_) {
    return false;
  }
}

async function api(path, opts = {}) {
  if (!Store.url) {
    return { ok: false, status: 0, data: null, error: "No API URL configured" };
  }
  const headers = {};
  let body;
  if (opts.form instanceof FormData) {
    body = opts.form;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  if (opts.auth !== false) headers.Authorization = `Bearer ${Store.access}`;

  let res;
  try {
    res = await fetch(`${Store.url}${path}`, {
      method: opts.method || "GET",
      headers,
      body,
    });
  } catch (e) {
    return { ok: false, status: 0, data: null, error: `Network error: ${e.message}` };
  }

  if (res.status === 401 && opts.auth !== false && !opts._retried) {
    const refreshed = await refreshAccessToken();
    if (refreshed) return api(path, { ...opts, _retried: true });
    Store.clear();
    location.replace("index.html");
    return { ok: false, status: 401, data: null, error: "Session expired" };
  }

  let data = null;
  const text = await res.text().catch(() => "");
  if (text) {
    try { data = JSON.parse(text); } catch (_) { data = text; }
  }
  if (!res.ok) {
    const msg = data && data.msg ? data.msg : `HTTP ${res.status}`;
    return { ok: false, status: res.status, data, error: msg };
  }
  return { ok: true, status: res.status, data };
}

const NAV_LINKS = [
  ["dashboard.html", "Dashboard"],
  ["units.html", "Units"],
  ["logs.html", "Logs"],
  ["agents.html", "Agents"],
  ["settings.html", "Settings"],
];

function buildNav(active) {
  const header = document.createElement("header");
  header.className = "topbar";
  const links = NAV_LINKS.map(([href, label]) =>
    `<a href="${href}"${href === active ? ' class="active"' : ""}>${label}</a>`
  ).join("");
  header.innerHTML = `
    <a class="brand" href="dashboard.html"><img src="assets/b0mb.png" alt="b0mb">fus3 // b0mb</a>
    <nav>${links}</nav>
    <span class="spacer"></span>
    <span class="whoami" title="${esc(Store.url)}">${esc(Store.url)}${Store.prefix ? `/${esc(Store.prefix)}` : ""}</span>
    <button class="btn sm" id="nav-logout">Logout</button>
  `;
  document.body.prepend(header);
  $("#nav-logout", header).addEventListener("click", logout);
}

async function logout() {
  await api(`/${Store.prefix}/logout`, { method: "POST" }).catch(() => {});
  Store.clear();
  location.replace("index.html");
}

async function initPage(activePage) {
  if (!Store.hasSession()) {
    location.replace("index.html");
    return false;
  }
  buildNav(activePage);
  return true;
}

function renderLogsInto(container, logs, onSelect, selectedId) {
  container.innerHTML = "";
  if (!logs.length) {
    container.innerHTML = `<div class="empty">no logs on this page</div>`;
    return;
  }
  for (const log of logs) {
    const row = document.createElement("div");
    row.className = "log-line" + (log._id === selectedId ? " selected" : "");
    row.dataset.id = log._id;
    row.innerHTML = `
      <span class="when">${esc(fmtTime(log.createdAt))}</span>
      <span class="method">${esc(log.method || "?")}</span>
      <span class="link">${esc(log.link || "")}</span>
      <span class="ip">${esc(stripIp(log.ipAddress))}</span>
    `;
    row.addEventListener("click", () => onSelect(log));
    container.appendChild(row);
  }
}

function renderLogInspect(panel, log) {
  if (!log) {
    panel.innerHTML = `<div class="empty">click a log to inspect</div>`;
    return;
  }
  const headers = Array.isArray(log.header) ? log.header[0] : log.header;
  panel.innerHTML = `
    <h3>log ${esc(log._id)}</h3>
    <dl class="kv">
      <dt>unit token</dt><dd><code>${esc(log.token)}</code></dd>
      <dt>type</dt><dd>${esc(log.type)}</dd>
      <dt>method</dt><dd>${esc(log.method)}</dd>
      <dt>link</dt><dd>${esc(log.link)}</dd>
      <dt>user agent</dt><dd>${esc(log.userAgent)}</dd>
      <dt>ip</dt><dd>${esc(log.ipAddress)}</dd>
      <dt>time</dt><dd>${esc(fmtTime(log.createdAt))}</dd>
      <dt>body</dt><dd><pre class="code">${esc(log.body ?? "(empty)")}</pre></dd>
    </dl>
    <div class="btn-row" style="margin-top:10px">
      <button class="btn sm" data-act="headers">headers</button>
      <button class="btn sm" data-act="raw">raw json</button>
    </div>
    <div class="panel" data-extra hidden></div>
  `;
  const extra = $("[data-extra]", panel);
  $$("button[data-act]", panel).forEach((btn) => {
    btn.addEventListener("click", () => {
      const act = btn.dataset.act;
      if (extra.hidden || extra.dataset.act !== act) {
        extra.hidden = false;
        extra.dataset.act = act;
        if (act === "headers") {
          extra.innerHTML = `<h3>headers</h3><pre class="code">${esc(JSON.stringify(headers ?? {}, null, 2))}</pre>`;
        } else {
          extra.innerHTML = `<h3>raw json</h3><pre class="code">${esc(JSON.stringify(log, null, 2))}</pre>`;
        }
      } else {
        extra.hidden = true;
      }
    });
  });
}

function unitModeBadge(mode) {
  return `<span class="badge mode">${esc(mode)}</span>`;
}

window.App = {
  Store, $, $$, esc, fmtTime, stripIp, copyText, downloadBlob, toast,
  api, refreshAccessToken, logout, initPage,
  renderLogsInto, renderLogInspect, unitModeBadge,
};
