const DEFAULT_WISP = "wss://anura.pro/";
const REEYUKI_WISP = "wss://hurt-agata-liventcord-api-7072e9a6.koyeb.app/";
const WISP_SERVERS = [
  { name: "Anura's Wisp", url: "wss://anura.pro/" },
  {
    name: "Reeyuki Wisp",
    url: "wss://hurt-agata-liventcord-api-7072e9a6.koyeb.app/",
  },
  { name: "Reeyuki Wisp 2", url: "wss://reeyukiwisp.onrender.com/" },
  { name: "Mercury Workshop", url: "wss://wisp.mercurywork.shop/" },
];

const urlParams = new URLSearchParams(window.location.search);
const wispParam = urlParams.get("wisp");
const wispUrl = wispParam || DEFAULT_WISP;

if (!localStorage.getItem("proxServer")) {
  localStorage.setItem("proxServer", wispUrl);
} else if (wispParam) {
  localStorage.setItem("proxServer", wispUrl);
}

if (typeof BareMux === "undefined") {
  BareMux = {
    BareMuxConnection: class {
      constructor() {}
      setTransport() {}
    },
  };
}

let scramjet;
let tabs = [];
let activeTabId = null;
let nextTabId = 1;
let snowInstance = null;

let appBasePath = "";
let bareMuxConnection = null;

const APP_WISP_URLS = [REEYUKI_WISP];
const APP_DOMAINS = ["aether.bar", "hianime", "shittify"];

function isAppUrl(url) {
  const u = String(url || "").toLowerCase();
  return APP_DOMAINS.some((d) => u.includes(d));
}

function wispForUrl(url) {
  if (isAppUrl(url)) return REEYUKI_WISP;
  return localStorage.getItem("proxServer") || DEFAULT_WISP;
}

async function ensureWispForUrl(url) {
  const wisp = wispForUrl(url);
  if (!bareMuxConnection) return;
  try {
    await bareMuxConnection.setTransport(
      "https://cdn.jsdelivr.net/npm/@mercuryworkshop/epoxy-transport@2.1.28/dist/index.mjs",
      [{ wisp }],
    );
  } catch (e) {
    console.error("[wisp]", e);
  }
}

async function navigateWithWisp(tab, url) {
  if (!tab) return;
  await ensureWispForUrl(url);
  tab.frame.go(url);
}

let bookmarks = [];
let history = [];
let downloads = [];
let closedTabs = [];
let zoomLevel = 1.0;
let darkModeEnabled = false;
let darkModeExclusions = {};
let isIncognito = false;

const STORAGE_KEYS = {
  BOOKMARKS: "scramjet_bookmarks",
  HISTORY: "scramjet_history",
  DOWNLOADS: "scramjet_downloads",
  ZOOM: "scramjet_zoom",
  DARKMODE: "scramjet_darkmode",
  DARK_EXCLUSIONS: "scramjet_darkexclusions",
};

function loadPrefs() {
  isIncognito =
    new URLSearchParams(window.location.search).get("incognito") === "true";

  if (!isIncognito) {
    try {
      bookmarks = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.BOOKMARKS) || "[]",
      );
      history = JSON.parse(localStorage.getItem(STORAGE_KEYS.HISTORY) || "[]");
      downloads = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.DOWNLOADS) || "[]",
      );
      zoomLevel = parseFloat(localStorage.getItem(STORAGE_KEYS.ZOOM)) || 1.0;
      darkModeEnabled = localStorage.getItem(STORAGE_KEYS.DARKMODE) === "true";
      darkModeExclusions = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.DARK_EXCLUSIONS) || "{}",
      );
    } catch (e) {
      console.error("Failed to load prefs:", e);
    }
  }
}

function saveBookmarks() {
  if (isIncognito) return;
  try {
    localStorage.setItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(bookmarks));
  } catch (e) {}
}

function saveHistory() {
  if (isIncognito) return;
  try {
    localStorage.setItem(
      STORAGE_KEYS.HISTORY,
      JSON.stringify(history.slice(-500)),
    );
  } catch (e) {}
}

function saveDownloads() {
  if (isIncognito) return;
  try {
    localStorage.setItem(STORAGE_KEYS.DOWNLOADS, JSON.stringify(downloads));
  } catch (e) {}
}

function savePrefs() {
  if (isIncognito) return;
  try {
    localStorage.setItem(STORAGE_KEYS.ZOOM, String(zoomLevel));
    localStorage.setItem(STORAGE_KEYS.DARKMODE, String(darkModeEnabled));
    localStorage.setItem(
      STORAGE_KEYS.DARK_EXCLUSIONS,
      JSON.stringify(darkModeExclusions),
    );
  } catch (e) {}
}

function addToHistory(url, title) {
  if (isIncognito) return;
  history.push({ url, title: title || url, time: Date.now() });
  saveHistory();
}

document.addEventListener("DOMContentLoaded", async function () {
  let basePath = location.pathname.replace(/[^/]*$/, "");
  if (!basePath.endsWith("/")) basePath += "/";
  appBasePath = basePath;
  const { ScramjetController } = $scramjetLoadController();

  scramjet = new ScramjetController({
    prefix: basePath + "scramjet/",
    files: {
      wasm: "https://cdn.jsdelivr.net/gh/Destroyed12121/Staticsj@main/JS/scramjet.wasm.wasm",
      all: "https://cdn.jsdelivr.net/gh/Destroyed12121/Staticsj@main/JS/scramjet.all.js",
      sync: "https://cdn.jsdelivr.net/gh/Destroyed12121/Staticsj@main/JS/scramjet.sync.js",
    },
  });

  await scramjet.init();

  if ("serviceWorker" in navigator) {
    const reg = await navigator.serviceWorker.register(basePath + "sw.js", {
      scope: basePath,
      updateViaCache: "none",
    });
    await navigator.serviceWorker.ready;

    const wispUrl = localStorage.getItem("proxServer") || DEFAULT_WISP;
    const wispUrls = getWispUrls(wispUrl);
    const sw = reg.active || navigator.serviceWorker.controller;

    if (sw)
      sw.postMessage({ type: "config", wispurl: wispUrl, wispurls: wispUrls });

    if (
      navigator.serviceWorker.controller &&
      navigator.serviceWorker.controller !== sw
    ) {
      navigator.serviceWorker.controller.postMessage({
        type: "config",
        wispurl: wispUrl,
        wispurls: wispUrls,
      });
    }

    reg.update();

    const connection = new BareMux.BareMuxConnection(
      basePath + "bareworker.js",
    );
    await connection.setTransport(
      "https://cdn.jsdelivr.net/npm/@mercuryworkshop/epoxy-transport@2.1.28/dist/index.mjs",
      [{ wisp: wispUrl }],
    );
    bareMuxConnection = connection;
  }

  const savedTheme = localStorage.getItem("selectedTheme");
  if (savedTheme && THEME_NAMES.includes(savedTheme)) applyTheme(savedTheme);
  else applyTheme("dark");
  if (localStorage.getItem("snowEnabled") === "true") toggleSnow(true);
  initializeBrowser();
  initCustomBackground();
  applyCustomColors();

  if (new URLSearchParams(window.location.search).get("embed") === "1") {
    const observer = new MutationObserver(() => {
      const els = document.querySelectorAll(
        ".flex.tabs, .flex.nav, .loading-bar-container",
      );
      if (els.length) {
        els.forEach((el) => el.remove());
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
});

async function initializeBrowser() {
  loadPrefs();

  const root = document.getElementById("app");
  root.innerHTML = `
        <div class="browser-container">
          <div class="flex tabs" id="tabs-container" style="display:flex;align-items:center;">
            <div id="tab-strip" style="display:flex;flex:1;overflow:auto;align-items:center;min-width:0;"></div>
            <div id="controls-slot" style="display:flex;align-items:center;flex-shrink:0;"></div>
          </div>
          <div class="flex nav">
            <div class="nav-btn-group">
              <button id="back-btn" title="Back"><i class="fa-solid fa-chevron-left"></i></button>
              <button id="fwd-btn" title="Forward"><i class="fa-solid fa-chevron-right"></i></button>
              <button id="reload-btn" title="Reload"><i class="fa-solid fa-rotate-right"></i></button>
            </div>
            <div class="address-wrapper">
              <i class="fa-solid fa-lock address-icon"></i>
              <input class="bar" id="address-bar" autocomplete="off" spellcheck="false" placeholder="Search or enter a URL" />
              <button id="star-btn" title="Bookmark this page"><i class="fa-solid fa-star"></i></button>
              <button id="home-btn-nav" title="Home"><i class="fa-solid fa-house"></i></button>
            </div>
            <div class="nav-action-group">
              <button id="zoom-out-btn" title="Zoom Out"><i class="fa-solid fa-minus"></i></button>
              <span id="zoom-label" style="margin-top: 10px; font-size:11px;color:var(--text-muted);min-width:35px;text-align:center;">100%</span>
              <button id="zoom-in-btn" title="Zoom In"><i class="fa-solid fa-plus"></i></button>
              <button id="darkmode-btn" title="Dark Mode"><i class="fa-solid fa-moon"></i></button>
              <button id="save-page-btn" title="Save Page"><i class="fa-solid fa-bookmark"></i></button>
              <button id="bookmarks-btn" title="Bookmarks"><i class="fa-solid fa-star"></i></button>
              <button id="history-btn" title="History"><i class="fa-solid fa-clock-rotate-left"></i></button>
              <button id="downloads-btn" title="Downloads"><i class="fa-solid fa-download"></i></button>
              <button id="devtools-btn" title="DevTools"><i class="fa-solid fa-code"></i></button>
              <button id="wisp-settings-btn" title="Proxy Settings"><i class="fa-solid fa-gear"></i></button>
            </div>
          </div>
          <div class="loading-bar-container"><div class="loading-bar" id="loading-bar"></div></div>
          <div class="iframe-container" id="iframe-container">
            <div id="loading" class="message-container" style="display: none;">
              <div class="message-content">
                <div class="spinner"></div>
                <h1 id="loading-title">Connecting</h1>
                <p id="loading-url">Initializing proxy...</p>
                <button id="skip-btn">Skip</button>
              </div>
            </div>
            <div id="error" class="message-container" style="display: none;">
              <div class="message-content">
                <h1>Connection Error</h1>
                <p id="error-message">An error occurred.</p>
              </div>
            </div>
          </div>
        </div>`;

  const app = document.getElementById("app");
  const browserContainer = app.querySelector(".browser-container");
  const layout = document.createElement("div");
  layout.className = "app-layout";
  const sidebar = document.createElement("div");
  sidebar.className = "sidebar";
  sidebar.id = "sidebar";
  sidebar.innerHTML = `
          <div class="sidebar-home">
            <button class="sidebar-btn active" data-view="home" data-tooltip="Home">
              <i class="fa-solid fa-house"></i>
            </button>
          </div>
          <div class="sidebar-inner">
            <div class="sidebar-nav" id="sidebar-nav">
              <button class="sidebar-btn" draggable="true" data-view="browser" data-tooltip="Browser">
                <i class="fa-solid fa-compass"></i>
              </button>
              <button class="sidebar-btn" draggable="true" data-view="music" data-tooltip="Music">
                <img src="shittify.webp" class="sidebar-btn-img" />
              </button>
              <button class="sidebar-btn" draggable="true" data-view="movies" data-tooltip="Movies">
                <i class="fa-solid fa-film"></i>
              </button>
              <button class="sidebar-btn" draggable="true" data-view="anime" data-tooltip="Anime">
                <i class="fa-solid fa-tv"></i>
              </button>
              <button class="sidebar-btn" draggable="true" data-view="games" data-tooltip="Games">
                <i class="fa-solid fa-gamepad"></i>
              </button>
              <button class="sidebar-btn" draggable="true" data-view="updates" data-tooltip="Updates">
                <i class="fa-solid fa-bullhorn"></i>
              </button>
            </div>
          </div>
          <div class="sidebar-footer">
            <button class="sidebar-btn" data-view="settings" data-tooltip="Settings">
              <i class="fa-solid fa-gear"></i>
            </button>
            <button class="sidebar-btn" id="collapse-btn" data-tooltip="Collapse">
              <i class="fa-solid fa-chevron-left"></i>
            </button>
          </div>
        `;
  const contentArea = document.createElement("div");
  contentArea.className = "content-area";
  contentArea.id = "content-area";
  const browserView = document.createElement("div");
  browserView.className = "browser-view active";
  browserView.id = "browser-view";
  browserContainer.remove();
  browserView.appendChild(browserContainer);
  const simpleView = document.createElement("div");
  simpleView.className = "simple-view";
  simpleView.id = "simple-view";
  const simpleContent = document.createElement("div");
  simpleContent.className = "simple-content";
  simpleContent.id = "simple-content";
  simpleView.appendChild(simpleContent);
  const homeView = document.createElement("div");
  homeView.className = "home-view";
  homeView.id = "home-view";
  const homeIframe = document.createElement("iframe");
  homeIframe.onload = () => {
    const vars = readThemeVars();
    const customBg = document.documentElement.hasAttribute("data-custom-bg");
    try {
      homeIframe.contentWindow?.postMessage(
        { type: "theme", vars, customBg },
        "*",
      );
    } catch (e) {}
  };
  homeIframe.src = "NT.html";
  homeIframe.setAttribute("loading", "eager");
  homeView.appendChild(homeIframe);
  const gamesView = document.createElement("div");
  gamesView.className = "games-view";
  gamesView.id = "games-view";
  const gamesIframe = document.createElement("iframe");
  gamesIframe.onload = () => {
    const vars = readThemeVars();
    const customBg = document.documentElement.hasAttribute("data-custom-bg");
    try {
      gamesIframe.contentWindow?.postMessage(
        { type: "theme", vars, customBg },
        "*",
      );
    } catch (e) {}
  };
  gamesIframe.src = "games.html";
  gamesIframe.setAttribute("loading", "eager");
  gamesView.appendChild(gamesIframe);
  const settingsView = document.createElement("div");
  settingsView.className = "settings-view";
  settingsView.id = "settings-view";
  settingsView.innerHTML = `
          <div class="settings-layout">
            <div class="settings-tabs">
              <button class="settings-tab active" data-tab="appearance" tabindex="0">
                <i class="fa-solid fa-palette"></i> Appearance
              </button>
              <button class="settings-tab" data-tab="privacy" tabindex="0">
                <i class="fa-solid fa-shield"></i> Privacy
              </button>
              <button class="settings-tab" data-tab="general" tabindex="0">
                <i class="fa-solid fa-sliders"></i> General
              </button>
              <button class="settings-tab" data-tab="about" tabindex="0">
                <i class="fa-solid fa-circle-info"></i> About
              </button>
            </div>
            <div class="settings-panels">
              <div class="settings-panel active" id="settings-appearance">
                <div class="category-card">
                  <div class="category-header">
                    <i class="fa-solid fa-palette"></i>
                    <span>Appearance</span>
                  </div>
                  <div class="section-title">Theme</div>
                  <div class="theme-grid" id="settings-theme-list"></div>
                  <div class="section-title" style="margin-top:12px;">Effects</div>
                  <div class="theme-list" id="settings-effects-list">
                    <button class="theme-btn" id="settings-snow-toggle"><i class="fa-regular fa-snowflake"></i> Snow</button>
                  </div>
                  <div class="section-title" style="margin-top:12px;">Custom Background</div>
                  <div class="section-title" style="font-size:12px;color:var(--text-muted);margin:8px 0 6px;">Wallpaper Picker</div>
                  <div class="wallpaper-grid" id="settings-wallpaper-presets"></div>
                  <div class="custom-input-group">
                    <label for="settings-bg-file" class="bg-add-btn">
                      <i class="fa-solid fa-plus"></i> Add Wallpaper
                    </label>
                    <input type="file" id="settings-bg-file" class="file-input" accept="image/*,video/*" style="display:none;" />
                  </div>
                  <div class="wallpaper-grid" id="settings-wallpaper-list"></div>
                  <div id="settings-bg-status" style="font-size:13px;color:var(--text-muted);margin:8px 0;font-family:var(--font-mono);"></div>
                  <div class="section-title" style="margin-top:12px;">Custom Colors</div>
                  <div class="color-grid">
                    <div class="color-field"><label>Accent</label><input type="color" id="color-accent" /></div>
                    <div class="color-field"><label>Background</label><input type="color" id="color-bg" /></div>
                    <div class="color-field"><label>Surface</label><input type="color" id="color-surface" /></div>
                    <div class="color-field"><label>Text</label><input type="color" id="color-text" /></div>
                    <div class="color-field"><label>Border</label><input type="color" id="color-border" /></div>
                  </div>
                  <button class="theme-btn" id="settings-colors-reset" style="width:100%;">
                    <i class="fa-solid fa-rotate-left"></i> Reset Colors
                  </button>
                </div>
              </div>
              <div class="settings-panel" id="settings-privacy">
                <div class="category-card">
                  <div class="category-header">
                    <i class="fa-solid fa-globe"></i>
                    <span>Proxy</span>
                  </div>
                  <div class="section-title">Server</div>
                  <div class="server-list" id="settings-server-list"></div>
                  <div class="section-title" style="margin-top:12px;">Custom Server</div>
                  <div class="custom-input-group">
                    <input type="text" id="settings-custom-wisp-input" placeholder="wss://your-server.com/wisp/" />
                    <button id="settings-save-custom-wisp">
                      <i class="fa-solid fa-plus"></i>
                    </button>
                  </div>
                </div>
                <div class="category-card">
                  <div class="category-header">
                    <i class="fa-solid fa-mask"></i>
                    <span>Cloaking</span>
                  </div>
                  <div class="section-title">Tab Cloak</div>
                  <div class="theme-list" id="settings-cloak-presets" style="flex-wrap:wrap;"></div>
                  <div id="settings-cloak-status" style="font-size:13px;color:var(--text-muted);margin:8px 0;font-family:var(--font-mono);"></div>
                  <div class="custom-input-group" style="margin-top:8px;">
                    <input type="text" id="cloak-title-input" placeholder="Custom page title..." />
                    <button id="cloak-apply-btn">
                      <i class="fa-solid fa-check"></i>
                    </button>
                  </div>
                  <div class="custom-input-group" style="margin-top:8px;">
                    <input type="text" id="cloak-icon-input" placeholder="Favicon URL (optional)" />
                  </div>
                  <div class="custom-input-group" style="margin-top:8px;">
                    <input type="file" id="cloak-icon-file" class="file-input" accept="image/*" />
                  </div>
                </div>
              </div>
              <div class="settings-panel" id="settings-general">
                <div class="category-card">
                  <div class="category-header">
                    <i class="fa-solid fa-database"></i>
                    <span>Data</span>
                  </div>
                  <div class="theme-list" style="flex-direction:column;">
                    <button class="theme-btn" id="settings-export-btn" style="width:100%;">
                      <i class="fa-solid fa-file-export"></i> Export Settings
                    </button>
                    <button class="theme-btn" id="settings-import-btn" style="width:100%;">
                      <i class="fa-solid fa-file-import"></i> Import Settings
                    </button>
                    <button class="theme-btn" id="settings-reset-btn" style="width:100%;color:var(--error);border-color:var(--error);">
                      <i class="fa-solid fa-trash-can"></i> Reset All Data
                    </button>
                  </div>
                </div>
                <div class="category-card">
                  <div class="category-header">
                    <i class="fa-solid fa-shield"></i>
                    <span>Panic Button</span>
                  </div>
                  <div class="section-title">Key</div>
                  <div class="custom-input-group">
                    <input type="text" id="panic-key-input" placeholder="P" maxlength="1" style="text-transform:uppercase;text-align:center;font-size:20px;" />
                    <button id="panic-key-btn">
                      <i class="fa-solid fa-floppy-disk"></i>
                    </button>
                  </div>
                  <div id="panic-status" style="font-size:13px;color:var(--text-muted);margin-top:8px;font-family:var(--font-mono);"></div>
                  <p style="font-size:13px;color:var(--text-dim);margin-top:12px;line-height:1.5;">
                    Pressing the configured key will immediately navigate the current page to Google.com.
                  </p>
                </div>
              </div>
              <div class="settings-panel" id="settings-about">
                <div class="category-card">
                  <div class="category-header">
                    <i class="fa-solid fa-circle-info"></i>
                    <span>About</span>
                  </div>
                  <div class="about-links">
                    <a href="https://github.com/reeyuki" target="_blank" rel="noopener noreferrer" class="about-link">
                      <i class="fa-brands fa-github"></i>
                      made by reeyuki
                    </a>
                    <a href="https://discord.com/users/1384205871571271701" target="_blank" rel="noopener noreferrer" class="about-link">
                      <i class="fa-brands fa-discord"></i>
                      made by penguin nuggets
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
  contentArea.appendChild(browserView);
  contentArea.appendChild(simpleView);
  contentArea.appendChild(homeView);
  contentArea.appendChild(gamesView);
  contentArea.appendChild(settingsView);
  layout.appendChild(sidebar);
  layout.appendChild(contentArea);
  app.appendChild(layout);
  document.querySelectorAll(".sidebar-btn").forEach((btn) => {
    btn.onclick = () => setActiveView(btn.dataset.view);
  });
  initSidebarDrag();
  restoreSidebarOrder();

  const restoreBtn = document.createElement("div");
  restoreBtn.className = "restore-btn";
  restoreBtn.id = "restore-btn";
  restoreBtn.innerHTML = `
          <button class="sidebar-btn" data-tooltip="Expand sidebar">
            <i class="fa-solid fa-chevron-right"></i>
          </button>
        `;
  document.body.appendChild(restoreBtn);
  restoreBtn.querySelector(".sidebar-btn").onclick = toggleSidebar;

  document.getElementById("collapse-btn").onclick = toggleSidebar;

  document.getElementById("back-btn").onclick = () =>
    getActiveTab()?.frame.back();
  document.getElementById("fwd-btn").onclick = () =>
    getActiveTab()?.frame.forward();
  document.getElementById("reload-btn").onclick = () =>
    getActiveTab()?.frame.reload();
  document.getElementById("home-btn-nav").onclick = () =>
    getActiveTab()?.frame.reload();
  document.getElementById("star-btn").onclick = toggleBookmark;
  document.getElementById("devtools-btn").onclick = toggleDevTools;
  document.getElementById("wisp-settings-btn").onclick = openSettingsView;

  document.getElementById("zoom-in-btn").onclick = () => {
    zoomLevel = Math.min(3.0, parseFloat((zoomLevel + 0.1).toFixed(1)));
    applyZoom();
    savePrefs();
  };
  document.getElementById("zoom-out-btn").onclick = () => {
    zoomLevel = Math.max(0.3, parseFloat((zoomLevel - 0.1).toFixed(1)));
    applyZoom();
    savePrefs();
  };
  document.getElementById("darkmode-btn").onclick = toggleDarkMode;
  document.getElementById("save-page-btn").onclick = savePage;
  document.getElementById("bookmarks-btn").onclick = openBookmarksPanel;
  document.getElementById("history-btn").onclick = openHistoryPanel;
  document.getElementById("downloads-btn").onclick = openDownloadsPanel;

  updateZoomLabel();

  const skipBtn = document.getElementById("skip-btn");
  if (skipBtn) {
    skipBtn.onclick = () => {
      const tab = getActiveTab();
      if (tab) {
        tab.loading = false;
        showIframeLoading(false);
      }
    };
  }

  const addrBar = document.getElementById("address-bar");
  addrBar.onkeyup = (e) => {
    if (e.key === "Enter") handleSubmit();
  };
  addrBar.onfocus = () => addrBar.select();

  window.addEventListener("message", (e) => {
    if (e.data?.type === "navigate") handleSubmit(e.data.url);
    if (e.data?.type === "hide-chrome") {
      document
        .querySelectorAll(".flex.tabs, .flex.nav, .loading-bar-container")
        .forEach((el) => el.remove());
    }
    if (e.data?.type === "browser-audio-playing") {
      const tab = getActiveTab();
      if (tab) {
        tab.isPlayingAudio = e.data.playing;
        updateTabsUI();
      }
    }
  });

  createTab(true);
  checkHashParameters();
  animateAppIntro();
}

const MUSIC_URL =
  "https://cdn.jsdelivr.net/gh/Reeyuki/shittifylol@master/shittify21.html";
const MOVIES_URL = "https://aether.bar/";
const ANIME_URL = "https://hianime.ms";

function isMusicUrl(url) {
  return String(url || "")
    .toLowerCase()
    .includes("shittify");
}

function isMoviesUrl(url) {
  return String(url || "")
    .toLowerCase()
    .includes("aether.bar");
}

function setActiveView(view) {
  if (view === "settings") {
    openSettingsView();
    return;
  }
  document.querySelectorAll(".sidebar-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });
  const browserView = document.getElementById("browser-view");
  const simpleView = document.getElementById("simple-view");
  const homeView = document.getElementById("home-view");
  const settingsView = document.getElementById("settings-view");
  const tabsContainer = document.getElementById("tabs-container");
  const navBar = document.querySelector(".flex.nav");
  const simpleContent = document.getElementById("simple-content");
  const gamesView = document.getElementById("games-view");
  if (view === "home") {
    browserView.classList.remove("active");
    simpleView.classList.remove("active");
    homeView.classList.add("active");
    if (settingsView) settingsView.classList.remove("active");
    if (tabsContainer) tabsContainer.style.display = "";
    if (navBar) navBar.style.display = "";
    const moviesView = document.getElementById("movies-view");
    if (moviesView) moviesView.classList.remove("active");
  } else if (view === "browser") {
    browserView.classList.add("active");
    simpleView.classList.remove("active");
    homeView.classList.remove("active");
    if (settingsView) settingsView.classList.remove("active");
    if (tabsContainer) tabsContainer.style.display = "";
    if (navBar) navBar.style.display = "";
    const moviesView = document.getElementById("movies-view");
    if (moviesView) moviesView.classList.remove("active");
    createTab(true);
  } else if (view === "music") {
    browserView.classList.add("active");
    simpleView.classList.remove("active");
    homeView.classList.remove("active");
    if (settingsView) settingsView.classList.remove("active");
    if (tabsContainer) tabsContainer.style.display = "none";
    if (navBar) navBar.style.display = "none";
    const moviesView = document.getElementById("movies-view");
    if (moviesView) moviesView.classList.remove("active");
    const tab = getActiveTab();
    if (tab) {
      openShittify();
    } else {
      const t = createTab(true);
      setTimeout(() => openShittify(), 100);
    }
  } else if (view === "movies") {
    browserView.classList.add("active");
    simpleView.classList.remove("active");
    homeView.classList.remove("active");
    if (settingsView) settingsView.classList.remove("active");
    if (tabsContainer) tabsContainer.style.display = "none";
    if (navBar) navBar.style.display = "none";
    gamesView.classList.remove("active");
    const moviesView = document.getElementById("movies-view");
    if (moviesView) moviesView.classList.remove("active");
    const tab = getActiveTab();
    if (tab) {
      navigateWithWisp(tab, MOVIES_URL);
    } else {
      const t = createTab(true);
      setTimeout(() => navigateWithWisp(t, MOVIES_URL), 100);
    }
  } else if (view === "anime") {
    browserView.classList.add("active");
    simpleView.classList.remove("active");
    homeView.classList.remove("active");
    if (settingsView) settingsView.classList.remove("active");
    if (tabsContainer) tabsContainer.style.display = "none";
    if (navBar) navBar.style.display = "none";
    const moviesView = document.getElementById("movies-view");
    if (moviesView) moviesView.classList.remove("active");
    const tab = getActiveTab();
    if (tab) {
      navigateWithWisp(tab, ANIME_URL);
    } else {
      const t = createTab(true);
      setTimeout(() => navigateWithWisp(t, ANIME_URL), 100);
    }
  } else if (view === "games") {
    browserView.classList.remove("active");
    simpleView.classList.remove("active");
    homeView.classList.remove("active");
    if (settingsView) settingsView.classList.remove("active");
    if (tabsContainer) tabsContainer.style.display = "";
    if (navBar) navBar.style.display = "";
    const moviesView = document.getElementById("movies-view");
    if (moviesView) moviesView.classList.remove("active");
    gamesView.classList.add("active");
  } else if (view === "updates") {
    announceShow(0);
  }
  [
    "browser-view",
    "simple-view",
    "home-view",
    "games-view",
    "movies-view",
    "settings-view",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el && el.classList.contains("active")) animateViewIn(el);
  });
}

function toggleSidebar() {
  const sidebar = document.getElementById("sidebar");
  const contentArea = document.getElementById("content-area");
  const restoreBtn = document.getElementById("restore-btn");
  sidebar.classList.toggle("collapsed");
  contentArea.classList.toggle("expanded");
  restoreBtn.classList.toggle("visible");
}

const THEME_VAR_KEYS = [
  "--bg",
  "--surface",
  "--surface-hover",
  "--surface-active",
  "--surface-glass",
  "--border",
  "--border-light",
  "--border-glow",
  "--text",
  "--text-muted",
  "--text-dim",
  "--accent",
  "--accent-dim",
  "--accent-glow",
  "--success",
  "--warning",
  "--error",
  "--info",
];

const THEME_NAMES = [
  "amber",
  "amber-terminal",
  "arctic",
  "aura",
  "aurora",
  "aurora-borealis",
  "brutalism",
  "catppuccin",
  "claymorphism",
  "coral",
  "cream",
  "crt",
  "cyber",
  "dracula",
  "eva-unit-01",
  "eva-unit-02",
  "frutiger-aero",
  "gameboy",
  "github-dark",
  "github-light",
  "glass",
  "hatsune-miku",
  "high-contrast",
  "light",
  "macos-fluent",
  "material-you",
  "matrix",
  "minimal-gray",
  "mint",
  "neumorphism",
  "nier",
  "nordic",
  "oled",
  "paper",
  "sakura",
  "sepia",
  "slate",
  "solarized-dark",
  "solarized-light",
  "star-wars-dark",
  "tokyo-night",
  "vaporwave",
  "vice-city",
  "windows-fluent",
  "y2k",
  "cyan",
  "dark",
  "amethyst",
  "forest",
  "ocean",
  "midnight",
];

const THEME_PREVIEWS = {
  amber: "#df6900",
  "amber-terminal": "#df6900",
  arctic: "#006283",
  aura: "#ed66e5",
  aurora: "#00bf76",
  "aurora-borealis": "#00c4a3",
  brutalism: "#d10054",
  catppuccin: "#bc8fdd",
  claymorphism: "#ff4f3b",
  coral: "#d35570",
  cream: "#7f5944",
  crt: "#00d32c",
  cyber: "#b96bff",
  dracula: "#cf58c8",
  "eva-unit-01": "#00ff41",
  "eva-unit-02": "#e82a35",
  "frutiger-aero": "#00add8",
  gameboy: "#3e8343",
  "github-dark": "#4393e1",
  "github-light": "#1f74bf",
  glass: "#00b2f9",
  "hatsune-miku": "#00b09e",
  "high-contrast": "#887fff",
  light: "#0078d7",
  "macos-fluent": "#0f92f7",
  "material-you": "#f9667a",
  matrix: "#11ad32",
  "minimal-gray": "#636363",
  mint: "#008954",
  neumorphism: "#3862a7",
  nier: "#0e0d0a",
  nordic: "#005459",
  oled: "#506fb2",
  paper: "#7a462e",
  sakura: "#bf558d",
  sepia: "#964d09",
  slate: "#517791",
  "solarized-dark": "#996700",
  "solarized-light": "#734e00",
  "star-wars-dark": "#e20000",
  "tokyo-night": "#5f97f4",
  vaporwave: "#dc3dd5",
  "vice-city": "#e844a6",
  "windows-fluent": "#0097b4",
  y2k: "#0085c0",
  cyan: "#00e5ff",
  dark: "#e8e8e8",
  amethyst: "#a855f7",
  forest: "#4ade80",
  ocean: "#38bdf8",
  midnight: "#6366f1",
};

function readThemeVars() {
  const cs = getComputedStyle(document.documentElement);
  const vars = {};
  for (const key of THEME_VAR_KEYS) {
    vars[key] = cs.getPropertyValue(key).trim();
  }
  return vars;
}

function applyTheme(themeName) {
  if (!THEME_NAMES.includes(themeName)) return;
  document.documentElement.dataset.theme = themeName;
  localStorage.setItem("selectedTheme", themeName);
  document.querySelectorAll(".theme-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === themeName);
  });
  broadcastTheme();
}

function broadcastTheme() {
  const vars = readThemeVars();
  const customBg = document.documentElement.hasAttribute("data-custom-bg");
  document
    .querySelectorAll(
      ".iframe-container iframe, .home-view iframe, .games-view iframe, .movies-view iframe",
    )
    .forEach((iframe) => {
      try {
        iframe.contentWindow?.postMessage(
          { type: "theme", vars, customBg },
          "*",
        );
      } catch (e) {}
    });
}

const BgDB = {
  dbPromise: null,
  open() {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open("penguin-media", 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains("media")) {
            req.result.createObjectStore("media");
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return this.dbPromise;
  },
  async put(key, value) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("media", "readwrite");
      tx.objectStore("media").put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
  async get(key) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("media", "readonly");
      const req = tx.objectStore("media").get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },
  async del(key) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("media", "readwrite");
      tx.objectStore("media").delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
};

let customBgUrl = null;
let customBgIsObjectUrl = false;
let wallpaperPreviewUrls = {};
const ACTIVE_WALLPAPER_KEY = "activeWallpaper";

const PRESET_WALLPAPERS = [
  {
    id: "preset-jjk-landscape",
    name: "JJK Landscape",
    url: "wallpapers/thumb-1920-1405359.webp",
  },
  {
    id: "preset-choso-battle",
    name: "Choso Battle Stance",
    url: "wallpapers/choso-in-battle-stance.png",
  },
];

function getPresetWallpaper(id) {
  return PRESET_WALLPAPERS.find((p) => p.id === id) || null;
}

async function getWallpaperById(id) {
  if (!id) return null;
  const preset = getPresetWallpaper(id);
  if (preset) return { id: preset.id, name: preset.name, url: preset.url };
  const list = await getWallpapers();
  return list.find((w) => w.id === id) || null;
}

function initCustomBackground() {
  const wrap = document.createElement("div");
  wrap.id = "custom-bg";
  const tint = document.createElement("div");
  tint.id = "custom-bg-tint";
  const video = document.createElement("video");
  video.id = "custom-bg-video";
  video.muted = true;
  video.autoplay = true;
  video.loop = true;
  video.playsInline = true;
  video.style.display = "none";
  wrap.appendChild(tint);
  wrap.appendChild(video);
  document.body.appendChild(wrap);
  migrateBackground().then(applyActiveWallpaper);
}

async function migrateBackground() {
  try {
    const list = await BgDB.get("wallpapers");
    if (list && list.length) return;
    const old = await BgDB.get("background");
    if (old) {
      const id = "wp-" + Date.now().toString(36);
      await BgDB.put("wallpapers", [
        { id, name: old.name || "Wallpaper", blob: old },
      ]);
      localStorage.setItem(ACTIVE_WALLPAPER_KEY, id);
      await BgDB.del("background");
    }
  } catch (e) {
    console.error("Failed to migrate background:", e);
  }
}

async function getWallpapers() {
  try {
    const list = await BgDB.get("wallpapers");
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

async function saveWallpapers(list) {
  await BgDB.put("wallpapers", list);
}

function getActiveWallpaperId() {
  return localStorage.getItem(ACTIVE_WALLPAPER_KEY);
}

async function applyActiveWallpaper() {
  const wp = await getWallpaperById(getActiveWallpaperId());
  if (wp) applyCustomBackground(wp.blob || wp.url);
  else clearCustomBackground();
  renderWallpaperList();
  updateBgStatus();
}

async function addWallpaper(blob, name) {
  const list = await getWallpapers();
  const id =
    "wp-" +
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 6);
  list.push({ id, name: name || "Wallpaper " + (list.length + 1), blob });
  await saveWallpapers(list);
  localStorage.setItem(ACTIVE_WALLPAPER_KEY, id);
  applyCustomBackground(blob);
  renderWallpaperList();
  updateBgStatus();
}

async function selectWallpaper(id) {
  const wp = await getWallpaperById(id);
  if (!wp) return;
  localStorage.setItem(ACTIVE_WALLPAPER_KEY, id);
  applyCustomBackground(wp.blob || wp.url);
  renderWallpaperList();
  updateBgStatus();
}

async function deleteWallpaper(id) {
  const list = await getWallpapers();
  const idx = list.findIndex((w) => w.id === id);
  if (idx === -1) return;
  list.splice(idx, 1);
  await saveWallpapers(list);
  if (getActiveWallpaperId() === id) {
    localStorage.removeItem(ACTIVE_WALLPAPER_KEY);
    clearCustomBackground();
  }
  renderWallpaperList();
  updateBgStatus();
}

function applyCustomBackground(source) {
  const wrap = document.getElementById("custom-bg");
  const video = document.getElementById("custom-bg-video");
  if (!wrap || !source) return;
  const isBlob = typeof source !== "string";
  const mimeType = isBlob ? source.type : "";
  if (customBgUrl && customBgIsObjectUrl) URL.revokeObjectURL(customBgUrl);
  customBgUrl = isBlob ? URL.createObjectURL(source) : source;
  customBgIsObjectUrl = isBlob;
  document.documentElement.setAttribute("data-custom-bg", "");
  localStorage.setItem("customBgActive", "1");
  wrap.style.display = "block";
  if (mimeType && mimeType.startsWith("video/")) {
    video.src = customBgUrl;
    video.style.display = "block";
    wrap.style.background = "";
    video.play().catch(() => {});
  } else {
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.style.display = "none";
    wrap.style.background = `url("${customBgUrl}") center / cover no-repeat fixed`;
  }
  broadcastTheme();
}

function clearCustomBackground() {
  const wrap = document.getElementById("custom-bg");
  const video = document.getElementById("custom-bg-video");
  if (customBgUrl && customBgIsObjectUrl) {
    URL.revokeObjectURL(customBgUrl);
  }
  customBgUrl = null;
  customBgIsObjectUrl = false;
  if (video) {
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.style.display = "none";
  }
  if (wrap) {
    wrap.style.background = "";
    wrap.style.display = "none";
  }
  document.documentElement.removeAttribute("data-custom-bg");
  localStorage.removeItem("customBgActive");
  localStorage.removeItem(ACTIVE_WALLPAPER_KEY);
  BgDB.del("background").catch(() => {});
  broadcastTheme();
}

function renderWallpaperPresets() {
  const grid = document.getElementById("settings-wallpaper-presets");
  if (!grid) return;
  const activeId = getActiveWallpaperId();
  grid.innerHTML = "";
  PRESET_WALLPAPERS.forEach((preset) => {
    const item = document.createElement("div");
    item.className =
      "wallpaper-item" + (preset.id === activeId ? " active" : "");
    item.setAttribute("tabindex", "0");
    item.title = preset.name;
    const thumb = document.createElement("div");
    thumb.className = "wallpaper-thumb";
    const img = document.createElement("img");
    img.src = preset.url;
    img.alt = preset.name;
    thumb.appendChild(img);
    const name = document.createElement("span");
    name.className = "wallpaper-name";
    name.textContent = preset.name;
    item.appendChild(thumb);
    item.appendChild(name);
    item.onclick = () => selectWallpaper(preset.id);
    item.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectWallpaper(preset.id);
      }
    };
    grid.appendChild(item);
  });
}

function renderWallpaperList() {
  renderWallpaperPresets();
  const grid = document.getElementById("settings-wallpaper-list");
  if (!grid) return;
  Object.values(wallpaperPreviewUrls).forEach((url) =>
    URL.revokeObjectURL(url),
  );
  wallpaperPreviewUrls = {};
  getWallpapers().then((list) => {
    const activeId = getActiveWallpaperId();
    grid.innerHTML = "";

    const noneTile = document.createElement("div");
    noneTile.className = "wallpaper-item" + (activeId ? "" : " active");
    noneTile.setAttribute("tabindex", "0");
    noneTile.title = "No custom background";
    noneTile.innerHTML = `<div class="wallpaper-thumb none"><i class="fa-solid fa-ban"></i></div><span class="wallpaper-name">None</span>`;
    noneTile.onclick = () => {
      localStorage.removeItem(ACTIVE_WALLPAPER_KEY);
      clearCustomBackground();
      renderWallpaperList();
      updateBgStatus();
    };
    noneTile.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        noneTile.click();
      }
    };
    grid.appendChild(noneTile);

    list.forEach((wp) => {
      const item = document.createElement("div");
      item.className = "wallpaper-item" + (wp.id === activeId ? " active" : "");
      item.setAttribute("tabindex", "0");
      item.title = wp.name;
      const thumb = document.createElement("div");
      thumb.className = "wallpaper-thumb";
      const url = URL.createObjectURL(wp.blob);
      wallpaperPreviewUrls[wp.id] = url;
      if (wp.blob.type && wp.blob.type.startsWith("video/")) {
        const v = document.createElement("video");
        v.muted = true;
        v.playsInline = true;
        v.preload = "metadata";
        v.src = url;
        thumb.appendChild(v);
        thumb.innerHTML += `<i class="fa-solid fa-play wallpaper-play"></i>`;
      } else {
        const img = document.createElement("img");
        img.src = url;
        img.alt = wp.name;
        thumb.appendChild(img);
      }
      const name = document.createElement("span");
      name.className = "wallpaper-name";
      name.textContent = wp.name;
      const del = document.createElement("button");
      del.className = "wallpaper-delete";
      del.title = "Delete wallpaper";
      del.setAttribute("aria-label", "Delete " + wp.name);
      del.innerHTML = `<i class="fa-solid fa-xmark"></i>`;
      del.onclick = (e) => {
        e.stopPropagation();
        deleteWallpaper(wp.id);
      };
      item.appendChild(thumb);
      item.appendChild(name);
      item.appendChild(del);
      item.onclick = () => selectWallpaper(wp.id);
      item.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectWallpaper(wp.id);
        } else if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          deleteWallpaper(wp.id);
        }
      };
      grid.appendChild(item);
    });
  });
}

async function updateBgStatus() {
  const el = document.getElementById("settings-bg-status");
  if (!el) return;
  const preset = getPresetWallpaper(getActiveWallpaperId());
  if (preset) {
    el.textContent = "Showing: " + preset.name + " (image)";
    return;
  }
  const list = await getWallpapers();
  const wp = list.find((w) => w.id === getActiveWallpaperId());
  if (wp) {
    const kind = wp.blob.type.startsWith("video/") ? "video" : "image";
    el.textContent = "Showing: " + wp.name + " (" + kind + ")";
  } else {
    el.textContent = list.length
      ? list.length +
        " saved wallpaper" +
        (list.length === 1 ? "" : "s") +
        " · none active"
      : "No custom background";
  }
}

const CUSTOM_COLORS_KEY = "customColors";
const CUSTOM_COLOR_KEYS = ["--accent", "--bg", "--surface", "--text", "--border"];

function applyCustomColors() {
  const saved = JSON.parse(localStorage.getItem(CUSTOM_COLORS_KEY) || "{}");
  for (const [key, value] of Object.entries(saved)) {
    document.documentElement.style.setProperty(key, value);
  }
}

function setCustomColor(key, value) {
  const saved = JSON.parse(localStorage.getItem(CUSTOM_COLORS_KEY) || "{}");
  saved[key] = value;
  localStorage.setItem(CUSTOM_COLORS_KEY, JSON.stringify(saved));
  document.documentElement.style.setProperty(key, value);
}

function resetCustomColors() {
  localStorage.removeItem(CUSTOM_COLORS_KEY);
  for (const key of CUSTOM_COLOR_KEYS) {
    document.documentElement.style.removeProperty(key);
  }
}

function toHex(color) {
  try {
    const probe = document.createElement("span");
    probe.style.color = color;
    document.body.appendChild(probe);
    const rgb = getComputedStyle(probe).color;
    probe.remove();
    const m = rgb.match(/\d+(\.\d+)?/g);
    if (!m) return "#000000";
    return (
      "#" +
      m
        .slice(0, 3)
        .map((n) =>
          Math.max(0, Math.min(255, Math.round(Number(n))))
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  } catch (e) {
    return "#000000";
  }
}

function refreshColorPickers() {
  const cs = getComputedStyle(document.documentElement);
  for (const key of CUSTOM_COLOR_KEYS) {
    const input = document.getElementById("color-" + key.slice(2));
    if (input) input.value = toHex(cs.getPropertyValue(key).trim());
  }
}

function toggleSnow(enabled) {
  if (enabled) {
    if (!snowInstance) {
      try {
        snowInstance = new Snowflakes({ color: "#e0f0f0", count: 60 });
      } catch (e) {
        snowInstance = null;
      }
    }
  } else {
    if (snowInstance) {
      try {
        snowInstance.destroy();
      } catch (e) {}
      snowInstance = null;
    }
  }
}

let draggedView = null;

function initSidebarDrag() {
  const nav = document.getElementById("sidebar-nav");
  if (!nav) return;

  nav.addEventListener("dragstart", (e) => {
    const btn = e.target.closest(".sidebar-btn");
    if (!btn) return;
    draggedView = btn.dataset.view;
    e.dataTransfer.effectAllowed = "move";
    btn.style.opacity = "0.4";
  });

  nav.addEventListener("dragend", (e) => {
    const btn = e.target.closest(".sidebar-btn");
    if (btn) btn.style.opacity = "";
    document
      .querySelectorAll(".sidebar-btn")
      .forEach((b) => b.classList.remove("drag-over", "drag-over-bottom"));
  });

  nav.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const target = e.target.closest(".sidebar-btn");
    if (!target || target.dataset.view === draggedView) return;
    const rect = target.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    document
      .querySelectorAll(".sidebar-btn")
      .forEach((b) => b.classList.remove("drag-over", "drag-over-bottom"));
    if (e.clientY < midY) {
      target.classList.add("drag-over");
    } else {
      target.classList.add("drag-over-bottom");
    }
  });

  nav.addEventListener("dragleave", (e) => {
    const target = e.target.closest(".sidebar-btn");
    if (target) target.classList.remove("drag-over", "drag-over-bottom");
  });

  nav.addEventListener("drop", (e) => {
    e.preventDefault();
    document
      .querySelectorAll(".sidebar-btn")
      .forEach((b) => b.classList.remove("drag-over", "drag-over-bottom"));
    const target = e.target.closest(".sidebar-btn");
    if (!target || !draggedView || target.dataset.view === draggedView) return;
    const rect = target.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const insertAfter = e.clientY >= midY;
    const btns = Array.from(nav.querySelectorAll(".sidebar-btn"));
    const dragIdx = btns.findIndex((b) => b.dataset.view === draggedView);
    const targetIdx = btns.findIndex(
      (b) => b.dataset.view === target.dataset.view,
    );
    if (dragIdx === -1 || targetIdx === -1) return;
    const dragBtn = btns[dragIdx];
    dragBtn.remove();
    const insertIdx = insertAfter
      ? targetIdx + (dragIdx < targetIdx ? 0 : 1)
      : targetIdx - (dragIdx > targetIdx ? 0 : 0);
    const ref = nav.children[Math.min(insertIdx, nav.children.length - 1)];
    if (insertAfter) {
      if (target.nextSibling) {
        nav.insertBefore(dragBtn, target.nextSibling);
      } else {
        nav.appendChild(dragBtn);
      }
    } else {
      nav.insertBefore(dragBtn, target);
    }
    const order = Array.from(nav.querySelectorAll(".sidebar-btn")).map(
      (b) => b.dataset.view,
    );
    localStorage.setItem("sidebarOrder", JSON.stringify(order));
    draggedView = null;
  });
}

function restoreSidebarOrder() {
  try {
    const order = JSON.parse(localStorage.getItem("sidebarOrder"));
    if (!order || !Array.isArray(order)) return;
    const nav = document.getElementById("sidebar-nav");
    if (!nav) return;
    const btnMap = {};
    nav.querySelectorAll(".sidebar-btn").forEach((b) => {
      btnMap[b.dataset.view] = b;
    });
    order.forEach((view) => {
      if (btnMap[view]) nav.appendChild(btnMap[view]);
    });
  } catch (e) {}
}

function createTab(makeActive = true) {
  const frame = scramjet.createFrame();
  const tab = {
    id: nextTabId++,
    title: "New Tab",
    url: "NT.html",
    frame: frame,
    loading: false,
    favicon: null,
    skipTimeout: null,
    isPlayingAudio: false,
  };

  frame.frame.src = "NT.html";

  frame.addEventListener("urlchange", (e) => {
    if (e.url.startsWith("blob:")) {
      updateAddressBar();
      return;
    }
    tab.url = e.url;
    tab.loading = true;

    if (tab.id === activeTabId) showIframeLoading(true, tab.url);

    try {
      const urlObj = new URL(e.url);
      tab.title = urlObj.hostname;
      tab.favicon = `https://www.google.com/s2/favicons?domain=${urlObj.hostname}&sz=32`;
      addToHistory(e.url, tab.title);
    } catch {
      tab.title = "Browsing";
      tab.favicon = null;
    }

    if (isMusicUrl(e.url)) {
      tab.title = "Penguins Music";
      tab.favicon = "shittify.webp";
    } else if (isMoviesUrl(e.url)) {
      tab.title = "Penguins Movies";
      tab.favicon = "logo.webp";
    }

    updateTabsUI();
    updateAddressBar();
    updateLoadingBar(tab, 10);

    if (tab.skipTimeout) clearTimeout(tab.skipTimeout);
    tab.skipTimeout = setTimeout(() => {
      if (tab.loading && tab.id === activeTabId) {
        const skipBtn = document.getElementById("skip-btn");
        if (skipBtn) skipBtn.style.display = "inline-block";
      }
    }, 1000);
  });

  frame.frame.addEventListener("load", () => {
    tab.loading = false;
    if (tab.skipTimeout) clearTimeout(tab.skipTimeout);
    if (tab.id === activeTabId) showIframeLoading(false);

    injectAudioDetector(frame.frame);
    injectSandboxCloak(frame.frame);

    try {
      const href = String(
        frame.frame.contentWindow.location.href || "",
      ).toLowerCase();
      if (href.includes("shittify")) injectShittifyReplacer(frame.frame);
    } catch (e) {}

    if (darkModeEnabled) applyDarkModeToTab(tab);

    applyZoomToTab(tab);

    try {
      const title = frame.frame.contentWindow.document.title;
      if (title) tab.title = title;
    } catch {}

    try {
      const currentUrl = String(frame.frame.contentWindow.location.href || "");
      if (isMusicUrl(currentUrl) || isMusicUrl(tab.url)) {
        tab.title = "Penguins Music";
        tab.favicon = "shittify.webp";
      } else if (isMoviesUrl(currentUrl) || isMoviesUrl(tab.url)) {
        tab.title = "Penguins Movies";
        tab.favicon = "logo.webp";
      }
    } catch {}

    if (frame.frame.contentWindow.location.href.includes("NT.html")) {
      tab.title = "New Tab";
      tab.url = "";
      tab.favicon = null;
    }

    updateTabsUI();
    updateAddressBar();
    updateLoadingBar(tab, 100);
  });

  tabs.push(tab);
  document.getElementById("iframe-container").appendChild(frame.frame);
  if (makeActive) switchTab(tab.id);
  return tab;
}

function showIframeLoading(show, url = "") {
  const loader = document.getElementById("loading");
  const title = document.getElementById("loading-title");
  const urlText = document.getElementById("loading-url");
  const skipBtn = document.getElementById("skip-btn");

  if (loader) {
    loader.style.display = show ? "flex" : "none";
    const tab = getActiveTab();
    if (tab) tab.frame.frame.classList.toggle("loading", show);
    animateLoadingIn(show);
    if (show) {
      const isMusic = url.includes("shittify");
      const isMovies = url.includes("aether.bar");
      title.textContent = isMusic
        ? "Penguins Music"
        : isMovies
          ? "Penguins Movies"
          : "Connecting";
      urlText.textContent = isMusic
        ? "Loading your music experience..."
        : isMovies
          ? "Loading your movies..."
          : url || "Loading content...";
      skipBtn.style.display = "none";
    }
  }
}

function switchTab(tabId) {
  activeTabId = tabId;
  const tab = getActiveTab();
  tabs.forEach((t) => t.frame.frame.classList.toggle("hidden", t.id !== tabId));
  if (tab) showIframeLoading(tab.loading, tab.url);
  updateTabsUI();
  updateAddressBar();
}

function closeTab(tabId) {
  const idx = tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) return;
  if (tabs[idx].skipTimeout) clearTimeout(tabs[idx].skipTimeout);
  tabs[idx].frame.frame.remove();
  tabs.splice(idx, 1);
  if (activeTabId === tabId) {
    if (tabs.length > 0) switchTab(tabs[Math.max(0, idx - 1)].id);
    else createTab(true);
  } else {
    updateTabsUI();
  }
}

function updateTabsUI() {
  const container = document.getElementById("tab-strip");
  container.innerHTML = "";

  tabs.forEach((tab) => {
    const el = document.createElement("div");
    el.className = `tab ${tab.id === activeTabId ? "active" : ""}`;

    let iconHtml = "";
    if (tab.loading) {
      iconHtml = `<div class="tab-spinner"></div>`;
    } else if (tab.favicon) {
      iconHtml = `<img src="${tab.favicon}" class="tab-favicon" onerror="this.style.display='none'">`;
    }

    const audioIcon = tab.isPlayingAudio
      ? `<span class="tab-audio-icon" style="font-size:10px;margin-left:4px;">🔊</span>`
      : "";

    el.innerHTML = `
            ${iconHtml}
            <span class="tab-title">${tab.title}</span>
            ${audioIcon}
            <span class="tab-close">&times;</span>
          `;

    el.onclick = () => switchTab(tab.id);
    el.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        switchTab(tab.id);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        closeTab(tab.id);
      }
    };
    el.setAttribute("tabindex", "0");
    el.querySelector(".tab-close").onclick = (e) => {
      e.stopPropagation();
      closeTab(tab.id);
    };
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openTabContextMenu(tab, e);
    });
    container.appendChild(el);
  });

  const newBtn = document.createElement("button");
  newBtn.className = "new-tab";
  newBtn.innerHTML = "<i class='fa-solid fa-plus'></i>";
  newBtn.onclick = () => createTab(true);
  container.appendChild(newBtn);
}

function updateAddressBar() {
  const bar = document.getElementById("address-bar");
  const tab = getActiveTab();
  if (bar && tab) {
    let display = "";
    if (tab.url && !tab.url.includes("NT.html")) {
      if (isMusicUrl(tab.url)) display = "penguin://music";
      else if (isMoviesUrl(tab.url)) display = "penguin://movies";
      else display = tab.url;
    }
    bar.value = display;
  }
}

function getActiveTab() {
  return tabs.find((t) => t.id === activeTabId);
}

function handleSubmit(url) {
  const tab = getActiveTab();
  let input = url || document.getElementById("address-bar").value.trim();
  if (!input) return;
  if (input.toLowerCase() === "penguin://music") {
    openShittify();
    return;
  }
  if (input.toLowerCase() === "penguin://movies") input = MOVIES_URL;
  if (!input.startsWith("http")) {
    if (input.includes(".") && !input.includes(" ")) input = "https://" + input;
    else
      input = "https://search.brave.com/search?q=" + encodeURIComponent(input);
  }
  ensureWispForUrl(input);
  tab.frame.go(input);
}

function updateLoadingBar(tab, percent) {
  if (tab.id !== activeTabId) return;
  const bar = document.getElementById("loading-bar");
  bar.style.width = percent + "%";
  bar.style.opacity = percent === 100 ? "0" : "1";
  if (percent === 100)
    setTimeout(() => {
      bar.style.width = "0%";
    }, 200);
}

function gsapAvailable() {
  return typeof window.gsap !== "undefined";
}

function animateAppIntro() {
  if (!gsapAvailable()) return;
  try {
    const tl = gsap.timeline({ defaults: { ease: "power2.out" } });
    tl.from(".app-layout", {
      opacity: 0,
      duration: 0.4,
      clearProps: "opacity",
    })
      .from(
        ".sidebar",
        {
          opacity: 0,
          duration: 0.45,
          clearProps: "opacity",
        },
        "-=0.2",
      )
      .from(
        ".content-area",
        {
          opacity: 0,
          duration: 0.4,
          clearProps: "opacity",
        },
        "-=0.35",
      )
      .from(
        ".flex.tabs",
        {
          opacity: 0,
          y: -6,
          duration: 0.3,
          clearProps: "transform,opacity",
        },
        "-=0.2",
      )
      .from(
        ".flex.nav",
        {
          opacity: 0,
          y: -6,
          duration: 0.3,
          clearProps: "transform,opacity",
        },
        "-=0.2",
      );
  } catch (e) {}
}

function animateViewIn(el) {
  if (!gsapAvailable() || !el) return;
  try {
    el.style.animation = "none";
    gsap.fromTo(
      el,
      { opacity: 0, filter: "blur(8px)" },
      {
        opacity: 1,
        filter: "blur(0px)",
        duration: 0.35,
        ease: "power2.out",
        clearProps: "transform,opacity,filter",
      },
    );
  } catch (e) {}
}

function animatePanelIn(panel) {
  if (!gsapAvailable() || !panel) return;
  try {
    const card = panel.firstElementChild;
    gsap.fromTo(
      panel,
      { opacity: 0, filter: "blur(6px)" },
      {
        opacity: 1,
        filter: "blur(0px)",
        duration: 0.2,
        ease: "power1.out",
        clearProps: "opacity,filter",
      },
    );
    if (card) {
      gsap.fromTo(
        card,
        { scale: 0.9, y: 18, opacity: 0 },
        {
          scale: 1,
          y: 0,
          opacity: 1,
          duration: 0.35,
          ease: "back.out(1.5)",
          clearProps: "transform",
        },
      );
    }
  } catch (e) {}
}

function animateLoadingIn(show) {
  if (!gsapAvailable()) return;
  try {
    const content = document.querySelector("#loading .message-content");
    if (!content) return;
    gsap.killTweensOf(content);
    if (show) {
      gsap.fromTo(
        content,
        { scale: 0.88, opacity: 0, y: 12 },
        {
          scale: 1,
          opacity: 1,
          y: 0,
          duration: 0.35,
          ease: "back.out(1.4)",
          clearProps: "transform",
        },
      );
    }
  } catch (e) {}
}

function animateAnnounceIn() {
  if (!gsapAvailable()) return;
  try {
    const overlay = document.getElementById("announceOverlay");
    const panel = document.querySelector(".announce-panel");
    if (!overlay || !panel) return;
    overlay.style.animation = "none";
    panel.style.animation = "none";
    gsap.fromTo(
      overlay,
      { opacity: 0 },
      {
        opacity: 1,
        duration: 0.25,
        ease: "power1.out",
        clearProps: "opacity",
      },
    );
    gsap.fromTo(
      panel,
      { scale: 0.85, y: 28, opacity: 0 },
      {
        scale: 1,
        y: 0,
        opacity: 1,
        duration: 0.4,
        ease: "back.out(1.6)",
        clearProps: "transform",
      },
    );
  } catch (e) {}
}

function openSettingsView() {
  const browserView = document.getElementById("browser-view");
  const simpleView = document.getElementById("simple-view");
  const homeView = document.getElementById("home-view");
  const gamesView = document.getElementById("games-view");
  const moviesView = document.getElementById("movies-view");
  const settingsView = document.getElementById("settings-view");
  [browserView, simpleView, homeView, gamesView, moviesView].forEach((v) =>
    v?.classList.remove("active"),
  );
  settingsView.classList.add("active");
  animateViewIn(settingsView);
  document.querySelectorAll(".sidebar-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === "settings");
  });

  document.querySelectorAll(".settings-tab").forEach((tab) => {
    tab.onclick = () => {
      document
        .querySelectorAll(".settings-tab")
        .forEach((t) => t.classList.remove("active"));
      document
        .querySelectorAll(".settings-panel")
        .forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      const panel = document.getElementById("settings-" + tab.dataset.tab);
      if (panel) panel.classList.add("active");
      tab.focus();
    };
  });

  const activeTab = document.querySelector(".settings-tab.active");
  if (
    activeTab &&
    !settingsView.contains(document.activeElement) &&
    !document.activeElement?.closest(".settings-view")
  ) {
    activeTab.focus();
  }

  document.getElementById("settings-save-custom-wisp").onclick = () => {
    const input = document.getElementById("settings-custom-wisp-input");
    const url = input.value.trim();
    if (!url) return;
    if (!url.startsWith("ws://") && !url.startsWith("wss://")) {
      alert("URL must start with wss:// or ws://");
      return;
    }
    const customWisps = getStoredWisps();
    if (
      customWisps.some((w) => w.url === url) ||
      WISP_SERVERS.some((w) => w.url === url)
    ) {
      alert("This server is already in the list.");
      return;
    }
    customWisps.push({ name: `Custom ${customWisps.length + 1}`, url });
    localStorage.setItem("customWisps", JSON.stringify(customWisps));
    input.value = "";
    renderSettingsServerList();
  };

  renderSettingsServerList();
  renderSettingsThemeList();
  const snowBtn = document.getElementById("settings-snow-toggle");
  const snowEnabled = localStorage.getItem("snowEnabled") === "true";
  snowBtn.classList.toggle("active", snowEnabled);
  snowBtn.onclick = () => {
    const current = localStorage.getItem("snowEnabled") === "true";
    const on = !current;
    localStorage.setItem("snowEnabled", String(on));
    snowBtn.classList.toggle("active", on);
    toggleSnow(on);
  };
  const bgFile = document.getElementById("settings-bg-file");
  if (bgFile) {
    bgFile.onchange = async () => {
      const file = bgFile.files[0];
      if (!file) return;
      if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
        alert("Please upload an image, gif, or video file.");
        bgFile.value = "";
        return;
      }
      try {
        await addWallpaper(file, file.name || "Wallpaper");
      } catch (e) {
        console.error("Failed to save background:", e);
      }
      bgFile.value = "";
    };
  }
  renderWallpaperList();
  updateBgStatus();

  for (const key of CUSTOM_COLOR_KEYS) {
    const input = document.getElementById("color-" + key.slice(2));
    if (!input) continue;
    input.oninput = () => {
      setCustomColor(key, input.value);
      broadcastTheme();
    };
  }
  const colorsReset = document.getElementById("settings-colors-reset");
  if (colorsReset) {
    colorsReset.onclick = () => {
      resetCustomColors();
      refreshColorPickers();
      broadcastTheme();
    };
  }
  refreshColorPickers();

  renderCloakPresets();
  updateCloakStatus();

  const cloakInput = document.getElementById("cloak-title-input");
  const cloakApply = document.getElementById("cloak-apply-btn");
  if (cloakInput && cloakApply) {
    cloakInput.onkeyup = (e) => {
      if (e.key === "Enter") cloakApply.click();
    };
    cloakApply.onclick = () => {
      if (window.applyCloakCustom) window.applyCloakCustom();
      updateCloakStatus();
    };
  }
  const cloakIconInput = document.getElementById("cloak-icon-input");
  if (cloakIconInput) {
    cloakIconInput.onkeyup = (e) => {
      if (e.key === "Enter") {
        if (window.applyCloakIconUrl) window.applyCloakIconUrl();
        updateCloakStatus();
      }
    };
  }
  const cloakIconFile = document.getElementById("cloak-icon-file");
  if (cloakIconFile) {
    cloakIconFile.onchange = () => {
      if (window.applyCloakIconFromFile) window.applyCloakIconFromFile();
      updateCloakStatus();
    };
  }

  document.getElementById("settings-export-btn").onclick = exportSettings;
  document.getElementById("settings-import-btn").onclick = importSettings;
  document.getElementById("settings-reset-btn").onclick = resetAllData;

  renderPanicKey();
  const panicInput = document.getElementById("panic-key-input");
  const panicBtn = document.getElementById("panic-key-btn");
  if (panicInput && panicBtn) {
    panicBtn.onclick = () => {
      const key = panicInput.value.trim().toLowerCase() || "p";
      localStorage.setItem("panicKey", key);
      renderPanicKey();
    };
    panicInput.onkeyup = (e) => {
      if (e.key === "Enter") panicBtn.click();
    };
  }
}

function exportSettings() {
  const keys = [
    "proxServer",
    "customWisps",
    "selectedTheme",
    "snowEnabled",
    "tabCloak",
    "sidebarOrder",
    "panicKey",
    "scramjet_bookmarks",
    "scramjet_history",
    "scramjet_downloads",
    "scramjet_zoom",
    "scramjet_darkmode",
    "scramjet_darkexclusions",
    "shortcuts",
  ];
  const data = {};
  keys.forEach((k) => {
    const val = localStorage.getItem(k);
    if (val !== null) data[k] = val;
  });
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "penguin-settings.json";
  a.click();
  URL.revokeObjectURL(url);
}

function importSettings() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json";
  input.onchange = () => {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        Object.keys(data).forEach((k) => {
          localStorage.setItem(k, data[k]);
        });
        alert("Settings imported successfully. Reloading...");
        location.reload();
      } catch {
        alert("Invalid settings file.");
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

function resetAllData() {
  if (
    !confirm(
      "This will erase all settings, bookmarks, history, and data. Are you sure?",
    )
  )
    return;
  if (!confirm("Really? This cannot be undone.")) return;
  const keys = [
    "proxServer",
    "customWisps",
    "selectedTheme",
    "snowEnabled",
    "tabCloak",
    "sidebarOrder",
    "panicKey",
    "announceSeen",
    "scramjet_bookmarks",
    "scramjet_history",
    "scramjet_downloads",
    "scramjet_zoom",
    "scramjet_darkmode",
    "scramjet_darkexclusions",
    "shortcuts",
  ];
  keys.forEach((k) => localStorage.removeItem(k));
  alert("All data reset. Reloading...");
  location.reload();
}

function renderPanicKey() {
  const saved = localStorage.getItem("panicKey") || "p";
  const input = document.getElementById("panic-key-input");
  const status = document.getElementById("panic-status");
  if (input) input.value = saved.toUpperCase();
  if (status) status.textContent = "Current key: " + saved.toUpperCase();
}

function renderCloakPresets() {
  const container = document.getElementById("settings-cloak-presets");
  if (!container) return;
  container.innerHTML = "";
  Object.keys(window.CLOAKS || {}).forEach((key) => {
    const preset = window.CLOAKS[key];
    const btn = document.createElement("button");
    btn.className = "theme-btn";
    btn.textContent = preset.title;
    btn.onclick = () => {
      window.applyCloakSelection(key);
      document
        .querySelectorAll("#settings-cloak-presets .theme-btn")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      updateCloakStatus();
    };
    container.appendChild(btn);
  });
}

function updateCloakStatus() {
  const el = document.getElementById("settings-cloak-status");
  if (!el) return;
  const saved = JSON.parse(localStorage.getItem("tabCloak") || "null");
  if (!saved) {
    el.textContent = "No cloak active";
    return;
  }
  const icon =
    saved.iconKind === "upload"
      ? " (uploaded icon)"
      : saved.iconKind === "url" && saved.key === "custom"
        ? " (custom icon)"
        : "";
  el.textContent = "Current: " + saved.title + icon;
}

function renderSettingsThemeList() {
  const list = document.getElementById("settings-theme-list");
  if (!list) return;
  const current = localStorage.getItem("selectedTheme") || "dark";
  list.innerHTML = "";
  THEME_NAMES.forEach((key) => {
    const btn = document.createElement("button");
    btn.className = "theme-card" + (key === current ? " active" : "");
    btn.dataset.theme = key;
    btn.title = key.charAt(0).toUpperCase() + key.slice(1);
    btn.style.setProperty(
      "--sw-accent",
      THEME_PREVIEWS[key] || "#888888",
    );
    btn.innerHTML = `
      <span class="theme-preview"></span>
      <span class="theme-card-name">${key}</span>`;
    btn.onclick = () => applyTheme(key);
    list.appendChild(btn);
  });
}

function renderSettingsServerList() {
  const list = document.getElementById("settings-server-list");
  if (!list) return;
  list.innerHTML = "";
  const currentUrl = localStorage.getItem("proxServer") || DEFAULT_WISP;
  const allWisps = [...WISP_SERVERS, ...getStoredWisps()];

  allWisps.forEach((server, index) => {
    const isActive = server.url === currentUrl;
    const isCustom = index >= WISP_SERVERS.length;
    const item = document.createElement("div");
    item.className = `wisp-option ${isActive ? "active" : ""}`;

    const deleteBtn = isCustom
      ? `<button class="delete-wisp-btn" onclick="event.stopPropagation(); settingsDeleteCustomWisp('${server.url}')"><i class="fa-solid fa-trash-can"></i></button>`
      : "";

    item.innerHTML = `
            <div class="wisp-option-header">
              <div class="wisp-option-name">
                ${server.name}
                ${isActive ? '<i class="fa-solid fa-check"></i>' : ""}
              </div>
              <div class="server-status">
                <span class="ping-text">-</span>
                <div class="status-indicator"></div>
                ${deleteBtn}
              </div>
            </div>
            <div class="wisp-option-url">${server.url}</div>
          `;

    item.onclick = () => setWisp(server.url);
    item.setAttribute("tabindex", "0");
    item.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        item.click();
      }
    };
    list.appendChild(item);
    checkServerHealth(server.url, item);
  });
}

window.settingsDeleteCustomWisp = function (urlToDelete) {
  if (!confirm("Remove this server?")) return;
  let customWisps = getStoredWisps().filter((w) => w.url !== urlToDelete);
  localStorage.setItem("customWisps", JSON.stringify(customWisps));
  if (localStorage.getItem("proxServer") === urlToDelete) setWisp(DEFAULT_WISP);
  else renderSettingsServerList();
};

function getStoredWisps() {
  try {
    return JSON.parse(localStorage.getItem("customWisps") || "[]");
  } catch {
    return [];
  }
}

function getWispUrls(preferred) {
  const all = [
    ...WISP_SERVERS.map((s) => s.url),
    ...getStoredWisps().map((w) => w.url),
  ].filter(Boolean);
  const seen = new Set();
  const result = [];
  if (preferred) {
    result.push(preferred);
    seen.add(preferred);
  }
  all.forEach((u) => {
    if (!seen.has(u)) {
      seen.add(u);
      result.push(u);
    }
  });
  return result;
}

async function checkServerHealth(url, element) {
  const dot = element.querySelector(".status-indicator");
  const text = element.querySelector(".ping-text");
  const start = Date.now();

  try {
    const socket = new WebSocket(url);
    const timeout = setTimeout(() => {
      if (socket.readyState !== WebSocket.OPEN) {
        socket.close();
        markOffline();
      }
    }, 3000);

    socket.onopen = () => {
      clearTimeout(timeout);
      const latency = Date.now() - start;
      socket.close();
      dot.classList.add("status-success");
      text.textContent = `${latency}ms`;
    };

    socket.onerror = () => {
      clearTimeout(timeout);
      markOffline();
    };
  } catch {
    markOffline();
  }

  function markOffline() {
    dot.classList.add("status-error");
    text.textContent = "offline";
    const currentWisp = localStorage.getItem("proxServer") || DEFAULT_WISP;
    if (url === currentWisp && typeof Notify !== "undefined") {
      Notify.error(
        "Connection Failed",
        "Current proxy server is offline. Try switching servers.",
      );
    }
  }
}

function setWisp(url) {
  const oldUrl = localStorage.getItem("proxServer");
  localStorage.setItem("proxServer", url);

  if (typeof Notify !== "undefined" && oldUrl !== url) {
    const serverName =
      [...WISP_SERVERS, ...getStoredWisps()].find((s) => s.url === url)?.name ||
      "Custom Server";
    Notify.success("Proxy Changed", `Switching to ${serverName}...`);
  }

  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({
      type: "config",
      wispurl: url,
      wispurls: getWispUrls(url),
    });
  }

  setTimeout(() => location.reload(), 600);
}

function toggleDevTools() {
  const win = getActiveTab()?.frame.frame.contentWindow;
  if (!win) return;
  if (win.eruda) {
    win.eruda.show();
    return;
  }
  const script = win.document.createElement("script");
  script.src = "https://cdn.jsdelivr.net/npm/eruda";
  script.onload = () => {
    win.eruda.init();
    win.eruda.show();
  };
  win.document.body.appendChild(script);
}

async function checkHashParameters() {
  if (window.location.hash) {
    const hash = decodeURIComponent(window.location.hash.substring(1));
    if (hash) handleSubmit(hash);
    history.replaceState(null, null, location.pathname);
  }
}

function updateZoomLabel() {
  const label = document.getElementById("zoom-label");
  if (label) label.textContent = Math.round(zoomLevel * 100) + "%";
}

function applyZoom() {
  updateZoomLabel();
  const tab = getActiveTab();
  if (tab) applyZoomToTab(tab);
}

function applyZoomToTab(tab) {
  if (!tab || !tab.frame.frame) return;
  const transform = `scale(${zoomLevel})`;
  tab.frame.frame.style.transform = transform;
  tab.frame.frame.style.transformOrigin = "top left";
  const inverseScale = 1 / zoomLevel;
  tab.frame.frame.style.width = `${100 * inverseScale}%`;
  tab.frame.frame.style.height = `${100 * inverseScale}%`;
}

function injectAudioDetector(iframe) {
  try {
    const doc = iframe.contentDocument;
    if (!doc) return;
    const script = doc.createElement("script");
    script.textContent = `(function(){
            function check() {
              var playing = Array.from(document.querySelectorAll('audio,video')).some(function(m){
                return !m.paused && !m.muted && m.volume > 0;
              });
              window.parent.postMessage({type:'browser-audio-playing',playing:playing},'*');
            }
            setInterval(check, 1500);
          })();`;
    (doc.head || doc.documentElement).appendChild(script);
  } catch (e) {}
}

const SANDBOX_CLOAK_SCRIPT = `(function(){
            function cloak() {
              try {
                if (!window.__scramjetCloaked) {
                  window.__scramjetCloaked = true;
                  var win = window;
                  try {
                    window.__scramjetRealParent = window.parent;
                    window.__scramjetParentHref = window.parent.location.href;
                  } catch (e) {}
                  function fix(prop, val) {
                    try {
                      Object.defineProperty(win, prop, { value: val, configurable: true, writable: true });
                    } catch (e) {}
                  }
                  fix('self', win);
                  fix('top', win);
                  fix('parent', win);
                  fix('frameElement', null);
                  fix('opener', null);
                  fix('name', '');
                  try {
                    Object.defineProperty(Navigator.prototype, 'webdriver', {
                      get: function() { return false; },
                      configurable: true,
                    });
                  } catch (e) {}
                  try {
                    Object.defineProperty(navigator, 'webdriver', {
                      get: function() { return false; },
                      configurable: true,
                    });
                  } catch (e) {}
                }
              } catch (e) {}
            }
            cloak();
            var observer = new MutationObserver(function() { cloak(); });
            observer.observe(document.documentElement, { childList: true, subtree: true });
          })();`;

function injectSandboxCloak(iframe) {
  try {
    const doc = iframe.contentDocument;
    if (!doc) return;
    if (doc.getElementById("scramjet-sandbox-cloak")) return;
    const script = doc.createElement("script");
    script.id = "scramjet-sandbox-cloak";
    script.textContent = SANDBOX_CLOAK_SCRIPT;
    (doc.head || doc.documentElement).appendChild(script);
  } catch (e) {}
}

const SHITTIFY_PATCH_SCRIPT = `(function(){
            function getIconUrl() {
              try {
                var parentHref = window.parent.location.href;
                parentHref = parentHref.split('?')[0].split('#')[0];
                return parentHref.substring(0, parentHref.lastIndexOf('/') + 1) + 'shittify.webp';
              } catch (e) {
                return 'shittify.webp';
              }
            }
            function patchTextNodes() {
              var root = document.body || document.documentElement;
              if (!root) return;
              var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
                acceptNode: function(node) {
                  if (node.parentElement && (
                    node.parentElement.tagName === 'SCRIPT' ||
                    node.parentElement.tagName === 'STYLE' ||
                    node.parentElement.tagName === 'NOSCRIPT'
                  )) {
                    return NodeFilter.FILTER_REJECT;
                  }
                  return NodeFilter.FILTER_ACCEPT;
                }
              });
              var nodes = [];
              while (walker.nextNode()) nodes.push(walker.currentNode);
              for (var i = 0; i < nodes.length; i++) {
                if (nodes[i].nodeValue && /shittify/i.test(nodes[i].nodeValue)) {
                  nodes[i].nodeValue = nodes[i].nodeValue.replace(/shittify/gi, 'Penguins Music');
                }
              }
            }
            function replaceImages() {
              var root = document.body || document.documentElement;
              if (!root) return;
              var iconUrl = getIconUrl();
              var imgs = root.querySelectorAll('img');
              for (var i = 0; i < imgs.length; i++) {
                var src = imgs[i].getAttribute('src') || imgs[i].getAttribute('data-src') || '';
                if (src.indexOf('shittify') !== -1) {
                  imgs[i].setAttribute('src', iconUrl);
                  if (imgs[i].hasAttribute('data-src')) imgs[i].setAttribute('data-src', iconUrl);
                }
              }
            }
            patchTextNodes();
            replaceImages();
            var observer = new MutationObserver(function() {
              patchTextNodes();
              replaceImages();
            });
            observer.observe(document.documentElement, {
              childList: true,
              subtree: true,
              characterData: true,
              attributes: true,
            });
          })();`;

function injectShittifyReplacer(iframe) {
  try {
    const doc = iframe.contentDocument;
    if (!doc) return;
    if (doc.getElementById("scramjet-shittify-replacer")) return;
    const script = doc.createElement("script");
    script.id = "scramjet-shittify-replacer";
    script.textContent = SHITTIFY_PATCH_SCRIPT;
    (doc.head || doc.documentElement).appendChild(script);
  } catch (e) {}
}

const SHITTIFY_CACHE_NAME = "penguin-apps";
const SHITTIFY_CACHE_KEY = "shittify21";
const SHITTIFY_CACHE_TTL = 10 * 60 * 1000;

async function shittifyCacheOpen() {
  if (!("caches" in window)) return null;
  return caches.open(SHITTIFY_CACHE_NAME);
}

async function shittifyCacheGet() {
  try {
    const cache = await shittifyCacheOpen();
    if (!cache) return null;
    const res = await cache.match(SHITTIFY_CACHE_KEY);
    if (!res) return null;
    const cached = await res.text();
    const ts = Number(res.headers.get("x-scramjet-ts")) || 0;
    if (Date.now() - ts > SHITTIFY_CACHE_TTL) return null;
    return cached;
  } catch (e) {
    return null;
  }
}

async function shittifyCacheSet(html) {
  try {
    const cache = await shittifyCacheOpen();
    if (!cache) return;
    await cache.put(
      SHITTIFY_CACHE_KEY,
      new Response(html, {
        headers: {
          "Content-Type": "text/html",
          "x-scramjet-ts": String(Date.now()),
        },
      }),
    );
  } catch (e) {}
}

async function openShittify() {
  const tab = getActiveTab();
  if (!tab) return;
  tab.loading = true;
  if (tab.id === activeTabId) showIframeLoading(true, MUSIC_URL);
  updateTabsUI();
  updateLoadingBar(tab, 10);
  try {
    let html = null;
    try {
      const cached = await shittifyCacheGet();
      if (cached) html = cached;
    } catch (e) {}
    if (!html) {
      const res = await fetch(MUSIC_URL);
      if (!res.ok) throw new Error("HTTP " + res.status);
      html = await res.text();
      shittifyCacheSet(html);
    }
    const injected = html.replace(
      /<\/head>/i,
      `<script id="scramjet-sandbox-cloak">${SANDBOX_CLOAK_SCRIPT}</script><script id="scramjet-shittify-replacer">${SHITTIFY_PATCH_SCRIPT}</script></head>`,
    );
    const blobUrl = URL.createObjectURL(
      new Blob([injected], { type: "text/html" }),
    );
    tab.url = MUSIC_URL;
    tab.title = "Penguins Music";
    tab.favicon = "shittify.webp";
    tab.frame.frame.src = blobUrl;
    updateTabsUI();
    updateAddressBar();
  } catch (err) {
    console.error("[Shittify]", err);
    tab.loading = false;
    showIframeLoading(false);
    navigateWithWisp(tab, MUSIC_URL);
  }
}

function applyDarkModeToTab(tab) {
  if (!tab || !tab.frame.frame || !tab.frame.frame.contentDocument) return;
  const styleId = "scramjet-darkmode-style";
  let styleEl = tab.frame.frame.contentDocument.getElementById(styleId);

  if (!darkModeEnabled) {
    if (styleEl) styleEl.remove();
    return;
  }

  let currentHost = "";
  try {
    currentHost = new URL(tab.frame.frame.contentWindow.location.href).hostname;
  } catch (e) {}

  if (darkModeExclusions[currentHost]) {
    if (styleEl) styleEl.remove();
    return;
  }

  if (!styleEl) {
    styleEl = tab.frame.frame.contentDocument.createElement("style");
    styleEl.id = styleId;
    tab.frame.frame.contentDocument.head.appendChild(styleEl);
  }

  styleEl.textContent = `
          html {
            filter: invert(90%) hue-rotate(180deg);
          }
          html img, html video, html canvas, html svg {
            filter: invert(100%) hue-rotate(180deg);
          }
        `;
}

function toggleDarkMode() {
  darkModeEnabled = !darkModeEnabled;
  savePrefs();
  const tab = getActiveTab();
  if (tab) applyDarkModeToTab(tab);
}

function savePage() {
  const tab = getActiveTab();
  if (!tab || !tab.url || tab.url === "NT.html" || tab.url === "") return;

  const existingIndex = bookmarks.findIndex((b) => b.url === tab.url);
  if (existingIndex === -1) {
    bookmarks.push({ name: tab.title || tab.url, url: tab.url });
    saveBookmarks();
    updateStarButton();
  }

  downloads.push({
    filename: tab.title || "Saved Page",
    url: tab.url,
    status: "done",
    time: Date.now(),
  });
  saveDownloads();
}

function openBookmarksPanel() {
  closePanel();
  const panel = createPanel(
    "Bookmarks",
    (filter) => renderBookmarksBody(filter),
    true,
  );
}

function renderBookmarksBody(filter) {
  let items = bookmarks;
  if (filter) {
    const q = filter.toLowerCase();
    items = items.filter(
      (b) =>
        b.name.toLowerCase().includes(q) || b.url.toLowerCase().includes(q),
    );
  }
  if (items.length === 0)
    return `<div class="panel-empty">No bookmarks${filter ? " matching search" : ""}.</div>`;
  return items
    .map(
      (b, i) => `
          <div class="panel-item" data-url="${b.url}">
            <span class="panel-item-icon">★</span>
            <div class="panel-item-content">
              <div class="panel-item-title">${b.name}</div>
              <div class="panel-item-sub">${b.url}</div>
            </div>
            <button class="panel-item-action" data-remove="${i}">✕</button>
          </div>
        `,
    )
    .join("");
}

function openHistoryPanel() {
  closePanel();
  const panel = createPanel(
    "History",
    (filter) => renderHistoryBody(filter),
    true,
  );
}

function renderHistoryBody(filter) {
  let items = [...history].reverse();
  if (filter) {
    const q = filter.toLowerCase();
    items = items.filter(
      (h) =>
        h.url.toLowerCase().includes(q) ||
        (h.title || "").toLowerCase().includes(q),
    );
  }
  if (items.length === 0)
    return `<div class="panel-empty">No history${filter ? " matching search" : ""}.</div>`;
  const groups = {};
  items.forEach((h) => {
    const d = new Date(h.time);
    const today = new Date();
    const isToday = d.toDateString() === today.toDateString();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const isYesterday = d.toDateString() === yesterday.toDateString();

    let key;
    if (isToday) key = "Today";
    else if (isYesterday) key = "Yesterday";
    else
      key = d.toLocaleDateString(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
      });

    if (!groups[key]) groups[key] = [];
    groups[key].push(h);
  });
  return Object.entries(groups)
    .map(
      ([date, entries]) => `
          <div class="panel-section-label">${date}</div>
          <div class="panel-section-items">
            ${entries
              .map((h) => {
                const d = new Date(h.time);
                const timeStr = d.toLocaleTimeString(undefined, {
                  hour: "numeric",
                  minute: "2-digit",
                });
                return `
            <div class="panel-item" data-url="${h.url}">
              <div class="panel-item-favicon">
                <img src="https://www.google.com/s2/favicons?domain=${new URL(h.url).hostname}&sz=32" onerror="this.style.display='none'" />
              </div>
              <div class="panel-item-content">
                <div class="panel-item-title">${h.title || h.url}</div>
                <div class="panel-item-sub">${new URL(h.url).hostname} • ${timeStr}</div>
              </div>
              <button class="panel-item-action" data-url="${h.url}" title="Open">↗</button>
            </div>
          `;
              })
              .join("")}
          </div>
        `,
    )
    .join("");
}

function openDownloadsPanel() {
  closePanel();
  const panel = createPanel("Downloads", () => renderDownloadsBody());
}

function renderDownloadsBody() {
  if (downloads.length === 0)
    return `<div class="panel-empty">No downloads yet</div>`;
  return [...downloads]
    .reverse()
    .map(
      (d) => `
          <div class="panel-item">
            <span class="panel-item-icon">${d.status === "done" ? "📄" : d.status === "failed" ? "⚠️" : "⬇"}</span>
            <div class="panel-item-content">
              <div class="panel-item-title">${d.filename || "Unknown"}</div>
              <div class="panel-item-sub">${d.url || ""}</div>
            </div>
            <span class="panel-item-action" title="Open URL" data-url="${d.url}">↗</span>
          </div>
        `,
    )
    .join("");
}

function createPanel(title, bodyRenderer, hasSearch = false) {
  const root = document.getElementById("app");
  const panel = document.createElement("div");
  panel.className = "browser-panel";
  panel.style.cssText =
    "position:absolute;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.8);z-index:9999;display:flex;align-items:center;justify-content:center;";
  panel.innerHTML = `
          <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-lg);width:500px;max-width:90vw;max-height:80vh;display:flex;flex-direction:column;overflow:hidden;">
            <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:14px;font-weight:600;color:var(--text);">${title}</span>
              <button class="panel-close" style="background:transparent;border:none;color:var(--text-muted);font-size:15px;cursor:pointer;padding:5px;border-radius:var(--radius-sm);">✕</button>
            </div>
            ${hasSearch ? `<input class="panel-search" placeholder="Search ${title.toLowerCase()}..." style="margin:16px 20px;padding:8px 12px;background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-md);color:var(--text);font-size:12px;outline:none;width:calc(100% - 40px);box-sizing:border-box;" />` : ""}
            <div class="panel-body" style="flex:1;overflow-y:auto;padding:0 20px 20px;"></div>
          </div>
        `;

  const body = panel.querySelector(".panel-body");
  const renderBody = (filter) => {
    body.innerHTML = bodyRenderer(filter);
    body.querySelectorAll("[data-url]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.dataset.remove !== undefined) return;
        const url = e.target.dataset.url || el.dataset.url;
        if (url) {
          handleSubmit(url);
          closePanel();
        }
      });
    });
    body.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.remove);
        if (title === "Bookmarks") {
          bookmarks.splice(idx, 1);
          saveBookmarks();
          const searchInput = panel.querySelector(".panel-search");
          renderBody(searchInput ? searchInput.value : "");
        }
      });
    });
  };

  renderBody("");

  if (hasSearch) {
    const searchInput = panel.querySelector(".panel-search");
    searchInput.addEventListener("input", () => renderBody(searchInput.value));
  }

  panel.querySelector(".panel-close").addEventListener("click", closePanel);
  panel.addEventListener("click", (e) => {
    if (e.target === panel) closePanel();
  });

  root.appendChild(panel);
  animatePanelIn(panel);
  return panel;
}

function closePanel() {
  const panel = document.querySelector(".browser-panel");
  if (panel) panel.remove();
}

function arrowNavItems(container) {
  return Array.from(
    container.querySelectorAll(
      'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => {
    if (el.disabled) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    return true;
  });
}

function arrowNavMove(container, active, key, strategy) {
  const items = arrowNavItems(container);
  const idx = items.indexOf(active);
  if (idx === -1 || items.length < 2) return null;
  if (key === "Home") return items[0];
  if (key === "End") return items[items.length - 1];
  const rect = active.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const eps = Math.max(4, Math.min(rect.height, rect.width) / 4);
  const others = [];
  for (let i = 0; i < items.length; i++) {
    if (i === idx) continue;
    const r = items[i].getBoundingClientRect();
    others.push({
      el: items[i],
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
    });
  }
  const pick = (list, cmp) => list.slice().sort(cmp)[0];

  if (strategy === "strict") {
    if (key === "ArrowRight") {
      const row = others.filter(
        (o) => Math.abs(o.y - cy) <= eps && o.x > cx + 1,
      );
      return row.length ? pick(row, (a, b) => a.x - b.x).el : null;
    }
    if (key === "ArrowLeft") {
      const row = others.filter(
        (o) => Math.abs(o.y - cy) <= eps && o.x < cx - 1,
      );
      return row.length ? pick(row, (a, b) => b.x - a.x).el : null;
    }
    if (key === "ArrowDown") {
      const below = others.filter((o) => o.y > cy + 1);
      return below.length
        ? pick(
            below,
            (a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx) || a.y - b.y,
          ).el
        : null;
    }
    const above = others.filter((o) => o.y < cy - 1);
    return above.length
      ? pick(
          above,
          (a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx) || b.y - a.y,
        ).el
      : null;
  }

  if (strategy === "direction") {
    if (key === "ArrowRight") {
      const right = others.filter((o) => o.x > cx + 1);
      return right.length
        ? pick(
            right,
            (a, b) => Math.abs(a.y - cy) - Math.abs(b.y - cy) || a.x - b.x,
          ).el
        : null;
    }
    if (key === "ArrowLeft") {
      const left = others.filter((o) => o.x < cx - 1);
      return left.length
        ? pick(
            left,
            (a, b) => Math.abs(a.y - cy) - Math.abs(b.y - cy) || b.x - a.x,
          ).el
        : null;
    }
    if (key === "ArrowDown") {
      const below = others.filter((o) => o.y > cy + 1);
      return below.length
        ? pick(
            below,
            (a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx) || a.y - b.y,
          ).el
        : null;
    }
    const above = others.filter((o) => o.y < cy - 1);
    return above.length
      ? pick(
          above,
          (a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx) || b.y - a.y,
        ).el
      : null;
  }

  if (key === "ArrowRight") {
    const row = others.filter((o) => Math.abs(o.y - cy) <= eps && o.x > cx + 1);
    return row.length
      ? pick(row, (a, b) => a.x - b.x).el
      : pick(others, (a, b) => a.y - b.y || a.x - b.x).el;
  }
  if (key === "ArrowLeft") {
    const row = others.filter((o) => Math.abs(o.y - cy) <= eps && o.x < cx - 1);
    return row.length
      ? pick(row, (a, b) => b.x - a.x).el
      : pick(others, (a, b) => b.y - a.y || b.x - a.x).el;
  }
  if (key === "ArrowDown") {
    const below = others.filter((o) => o.y > cy + 1);
    return below.length
      ? pick(
          below,
          (a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx) || a.y - b.y,
        ).el
      : pick(
          others,
          (a, b) => a.y - b.y || Math.abs(a.x - cx) - Math.abs(b.x - cx),
        ).el;
  }
  const above = others.filter((o) => o.y < cy - 1);
  return above.length
    ? pick(
        above,
        (a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx) || b.y - a.y,
      ).el
    : pick(
        others,
        (a, b) => b.y - a.y || Math.abs(a.x - cx) - Math.abs(b.x - cx),
      ).el;
}

function setupKeyboardShortcuts() {
  const listener = (e) => {
    const activeElement = document.activeElement;
    const inInput =
      activeElement &&
      (activeElement.tagName === "INPUT" ||
        activeElement.tagName === "TEXTAREA" ||
        activeElement.isContentEditable);
    if (inInput) return;

    if (
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      (e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "Home" ||
        e.key === "End")
    ) {
      if (activeElement.tagName === "SELECT") return;

      const tabStrip = activeElement.closest("#tab-strip");
      if (tabStrip) {
        const tabEls = Array.from(tabStrip.querySelectorAll(".tab"));
        const idx = tabEls.indexOf(activeElement);
        if (idx !== -1) {
          e.preventDefault();
          let nextIdx = idx;
          if (e.key === "ArrowRight" || e.key === "ArrowDown")
            nextIdx = (idx + 1) % tabEls.length;
          else if (e.key === "ArrowLeft" || e.key === "ArrowUp")
            nextIdx = (idx - 1 + tabEls.length) % tabEls.length;
          else if (e.key === "Home") nextIdx = 0;
          else if (e.key === "End") nextIdx = tabEls.length - 1;
          switchTab(tabs[nextIdx].id);
          const focused = document.querySelector(".tab.active");
          if (focused) focused.focus();
          return;
        }
      }

      const container = activeElement.closest(
        ".flex.nav, .sidebar, .settings-tabs, .theme-grid, .theme-list, .server-list, .wallpaper-grid, [data-arrow-nav]",
      );
      const next =
        (container && arrowNavMove(container, activeElement, e.key, "strict")) ||
        arrowNavMove(document, activeElement, e.key, "direction") ||
        (container && arrowNavMove(container, activeElement, e.key, "wrap"));
      if (next) {
        e.preventDefault();
        next.focus();
      }
      return;
    }

    if (
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      /^[1-9]$/.test(e.key)
    ) {
      e.preventDefault();
      const index = parseInt(e.key, 10) - 1;
      const tab = tabs[index];
      if (tab) switchTab(tab.id);
      return;
    }

    if (e.ctrlKey && e.key === "l") {
      e.preventDefault();
      document.getElementById("address-bar").focus();
      document.getElementById("address-bar").select();
      return;
    }

    if (e.ctrlKey && e.key === "t") {
      e.preventDefault();
      createTab(true);
      return;
    }

    if (e.ctrlKey && e.key === "w") {
      e.preventDefault();
      const tab = getActiveTab();
      if (tab) closeTab(tab.id);
      return;
    }

    if (e.ctrlKey && e.shiftKey && e.key === "T") {
      e.preventDefault();
      reopenLastClosedTab();
      return;
    }

    if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const panicKey = (localStorage.getItem("panicKey") || "p").toLowerCase();
      if (e.key.toLowerCase() === panicKey) {
        e.preventDefault();
        window.location.replace("https://google.com");
        return;
      }
    }
  };

  document.addEventListener("keydown", listener);
}

function reopenLastClosedTab() {
  if (closedTabs.length === 0) return;
  const closed = closedTabs.pop();
  createTab(true);
  const tab = getActiveTab();
  if (tab) handleSubmit(closed.url);
}

function openTabContextMenu(tab, e) {
  e.preventDefault();
  closePanel();
  const menu = document.createElement("div");
  menu.className = "ctx-menu";
  menu.style.cssText =
    "position:fixed;top:" +
    e.clientY +
    "px;left:" +
    e.clientX +
    "px;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-md);padding:4px 0;min-width:180px;z-index:10000;box-shadow:var(--shadow-lg);";
  menu.innerHTML = `
          <div class="ctx-menu-item" data-action="new-tab" style="padding:8px 16px;cursor:pointer;color:var(--text);font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-plus" style="width:16px;opacity:0.6;"></i> New Tab</div>
          <div class="ctx-menu-item" data-action="reload" style="padding:8px 16px;cursor:pointer;color:var(--text);font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-sync-alt" style="width:16px;opacity:0.6;"></i> Reload</div>
          <div class="ctx-menu-item" data-action="duplicate" style="padding:8px 16px;cursor:pointer;color:var(--text);font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-copy" style="width:16px;opacity:0.6;"></i> Duplicate Tab</div>
          <div class="ctx-menu-sep" style="height:1px;background:var(--border);margin:4px 0;"></div>
          <div class="ctx-menu-item" data-action="close-tab" style="padding:8px 16px;cursor:pointer;color:var(--text);font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-times-circle" style="width:16px;opacity:0.6;"></i> Close Tab</div>
          <div class="ctx-menu-sep" style="height:1px;background:var(--border);margin:4px 0;"></div>
          <div class="ctx-menu-item" data-action="reopen-closed" style="padding:8px 16px;cursor:pointer;color:var(--text);font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-undo" style="width:16px;opacity:0.6;"></i> Reopen Closed Tab${closedTabs.length ? ` (${closedTabs.length})` : ""}</div>
        `;

  menu.querySelectorAll(".ctx-menu-item").forEach((item) => {
    item.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const action = item.dataset.action;
      if (action === "new-tab") createTab(true);
      else if (action === "reload") tab.frame.reload();
      else if (action === "duplicate") {
        createTab(true);
        const newTab = getActiveTab();
        if (newTab && tab.url) handleSubmit(tab.url);
      } else if (action === "close-tab") closeTab(tab.id);
      else if (action === "reopen-closed") reopenLastClosedTab();
      closePanel();
    });
    item.addEventListener(
      "mouseenter",
      () => (item.style.background = "var(--surface-hover)"),
    );
    item.addEventListener("mouseleave", () => (item.style.background = ""));
  });

  document.body.appendChild(menu);

  const close = (ev) => {
    if (!menu.contains(ev.target)) {
      menu.remove();
      document.removeEventListener("click", close);
    }
  };
  setTimeout(() => document.addEventListener("click", close), 0);
}

const originalCloseTab = closeTab;
closeTab = function (tabId) {
  const idx = tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) return;
  const tab = tabs[idx];
  closedTabs.push({ url: tab.url, title: tab.title });
  if (closedTabs.length > 20) closedTabs.shift();
  originalCloseTab(tabId);
};

setupKeyboardShortcuts();

let announcePage = 0;

const announceTitles = [
  "🚀 Major Update",
  "🎵 Music Update",
  "🎬 Movies Update",
  "⚡ App Enhancements",
  "❤️ Thank You",
];

const announceTexts = [
  `🚀 MAJOR UPDATE

🎮 Add 7000+ games sources
🖼️ Add custom background wallpapers
🕵️ Add site disguise
🎭 Add tab cloaking`,

  `🎵 MUSIC UPDATE

🎧 Music is now powered by Shittify
😈 Rebranded as "Penguins Music"
📼 App icon swapped to shittify.webp
🎬 Movie-intro style loading splash`,

  `🎬 MOVIES UPDATE

🍿 Movies are now powered by Aether.bar
🎥 Streamed through the proxy
🔖 Tabs show "Penguins Movies"
🐧 No real site names leak anywhere`,

  `⚡ APP ENHANCEMENTS

🐧 penguin:// protocol hides real URLs
✨ GSAP animations across the whole app
🖌️ Brand-new intro loading screen
⚡ Faster, cleaner browsing`,

  `Thanks for supporting Penguin's Game!

More updates coming soon.
Stay tuned! 🐧`,
];

function announceShow(page) {
  const overlay = document.getElementById("announceOverlay");
  overlay.classList.add("show");
  animateAnnounceIn();
  announceRenderPage(page);
}

function announceRenderPage(page) {
  const title = document.getElementById("announceTitle");
  const text = document.getElementById("announceText");
  const counter = document.getElementById("announceCounter");
  if (!title || !text || !counter) return;
  counter.textContent = `Page ${page + 1} / ${announceTitles.length}`;
  const setText = () => {
    title.textContent = announceTitles[page];
    text.textContent = announceTexts[page];
  };
  if (gsapAvailable()) {
    try {
      gsap.to([title, text], {
        opacity: 0,
        y: -8,
        duration: 0.15,
        ease: "power1.in",
        onComplete: () => {
          setText();
          gsap.to([title, text], {
            opacity: 1,
            y: 0,
            duration: 0.3,
            ease: "power2.out",
          });
        },
      });
      return;
    } catch (e) {}
  }
  setText();
}

function announceNext() {
  if (announcePage < announceTitles.length - 1) {
    announcePage++;
    announceRenderPage(announcePage);
  }
}

function announcePrev() {
  if (announcePage > 0) {
    announcePage--;
    announceRenderPage(announcePage);
  }
}

function announceClose() {
  document.getElementById("announceOverlay").classList.remove("show");
}

if (!localStorage.getItem("announceSeen")) {
  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      announceShow(0);
      localStorage.setItem("announceSeen", "true");
    }, 800);
  });
}

function toggleBookmark() {
  const tab = getActiveTab();
  if (!tab || !tab.url || tab.url === "NT.html" || tab.url === "") return;

  const existingIndex = bookmarks.findIndex((b) => b.url === tab.url);
  if (existingIndex !== -1) {
    bookmarks.splice(existingIndex, 1);
  } else {
    bookmarks.push({ name: tab.title || tab.url, url: tab.url });
  }
  saveBookmarks();
  updateStarButton();
}

function updateStarButton() {
  const starBtn = document.getElementById("star-btn");
  if (!starBtn) return;
  const tab = getActiveTab();
  if (!tab || !tab.url) {
    starBtn.style.color = "var(--text-muted)";
    return;
  }
  const isBookmarked = bookmarks.some((b) => b.url === tab.url);
  starBtn.style.color = isBookmarked ? "var(--accent)" : "var(--text-muted)";
}

const originalSwitchTab = switchTab;
switchTab = function (tabId) {
  originalSwitchTab(tabId);
  updateStarButton();
};
(function () {
  window.CLOAKS = {
    drive: {
      title: "Google Drive",
      icon: "https://ssl.gstatic.com/docs/doclist/images/drive_2022q3_32dp.png",
    },
    khanacademy: {
      title: "Khan Academy",
      icon: "https://cdn.jsdelivr.net/gh/simple-icons/simple-icons/icons/khanacademy.svg",
    },
    quizlet: {
      title: "Quizlet",
      icon: "https://cdn.jsdelivr.net/gh/simple-icons/simple-icons/icons/quizlet.svg",
    },
    penguin: {
      title: "Penguin",
      icon: "logo.webp",
    },
  };

  window.DEFAULT_CLOAK = {
    title: "Google Drive",
    icon: "https://ssl.gstatic.com/docs/doclist/images/drive_2022q3_32dp.png",
  };

  function setFavicon(href) {
    var link =
      document.querySelector("link[rel='icon']") ||
      document.querySelector("link[rel='shortcut icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = href;
  }

  function setFaviconFromBlob(blob) {
    setFavicon(URL.createObjectURL(blob));
  }

  function applyTabCloak() {
    try {
      var saved = localStorage.getItem("tabCloak");
      if (!saved) return;
      var data = JSON.parse(saved);
      if (!data || !data.title) return;
      document.title = data.title;
      if (data.iconKind === "upload") {
        BgDB.get("cloak-icon").then(function (blob) {
          if (blob) setFaviconFromBlob(blob);
        });
      } else if (data.icon) {
        setFavicon(data.icon);
      }
    } catch (e) {}
  }

  applyTabCloak();

  window.applyCloakSelection = function (key, customTitle) {
    var preset = window.CLOAKS[key] || window.DEFAULT_CLOAK;
    var title = customTitle || preset.title;
    document.title = title;
    setFavicon(preset.icon);
    BgDB.del("cloak-icon").catch(function () {});
    localStorage.setItem(
      "tabCloak",
      JSON.stringify({
        key: key,
        title: title,
        iconKind: "url",
        icon: preset.icon,
      }),
    );
  };

  window.applyCloakCustom = function () {
    var input = document.getElementById("cloak-title-input");
    var iconInput = document.getElementById("cloak-icon-input");
    var fileInput = document.getElementById("cloak-icon-file");
    if (!input) return;
    var val = input.value.trim();
    if (!val) return;
    var iconUrl = iconInput ? iconInput.value.trim() : "";
    var file = fileInput && fileInput.files && fileInput.files[0];
    var key = "custom";
    document.title = val;

    if (file) {
      var saved = { key: key, title: val, iconKind: "upload", icon: "" };
      BgDB.put("cloak-icon", file)
        .then(function () {
          setFaviconFromBlob(file);
          localStorage.setItem("tabCloak", JSON.stringify(saved));
        })
        .catch(function (e) {
          console.error("Failed to save favicon:", e);
        });
    } else if (iconUrl) {
      setFavicon(iconUrl);
      BgDB.del("cloak-icon").catch(function () {});
      localStorage.setItem(
        "tabCloak",
        JSON.stringify({
          key: key,
          title: val,
          iconKind: "url",
          icon: iconUrl,
        }),
      );
    } else {
      var icon =
        "https://ssl.gstatic.com/docs/doclist/images/drive_2022q3_32dp.png";
      setFavicon(icon);
      BgDB.del("cloak-icon").catch(function () {});
      localStorage.setItem(
        "tabCloak",
        JSON.stringify({
          key: key,
          title: val,
          iconKind: "url",
          icon: icon,
        }),
      );
    }

    if (iconInput) iconInput.value = "";
    if (fileInput) fileInput.value = "";
    input.value = "";
  };

  window.applyCloakIconFromFile = function () {
    var fileInput = document.getElementById("cloak-icon-file");
    var titleInput = document.getElementById("cloak-title-input");
    var iconInput = document.getElementById("cloak-icon-input");
    if (!fileInput || !fileInput.files || !fileInput.files[0]) return;
    var file = fileInput.files[0];

    var saved = JSON.parse(localStorage.getItem("tabCloak") || "null");
    var title =
      (titleInput && titleInput.value.trim()) ||
      (saved && saved.title) ||
      document.title;
    var key = "custom";

    document.title = title;
    var payload = { key: key, title: title, iconKind: "upload", icon: "" };
    BgDB.put("cloak-icon", file)
      .then(function () {
        setFaviconFromBlob(file);
        localStorage.setItem("tabCloak", JSON.stringify(payload));
      })
      .catch(function (e) {
        console.error("Failed to save favicon:", e);
      });

    if (titleInput) titleInput.value = "";
    if (iconInput) iconInput.value = "";
    fileInput.value = "";
  };

  window.applyCloakIconUrl = function () {
    var iconInput = document.getElementById("cloak-icon-input");
    var titleInput = document.getElementById("cloak-title-input");
    var fileInput = document.getElementById("cloak-icon-file");
    if (!iconInput) return;
    var iconUrl = iconInput.value.trim();
    if (!iconUrl) return;

    var saved = JSON.parse(localStorage.getItem("tabCloak") || "null");
    var title =
      (titleInput && titleInput.value.trim()) ||
      (saved && saved.title) ||
      document.title;
    var key = "custom";

    document.title = title;
    setFavicon(iconUrl);
    BgDB.del("cloak-icon").catch(function () {});
    localStorage.setItem(
      "tabCloak",
      JSON.stringify({ key: key, title: title, iconKind: "url", icon: iconUrl }),
    );

    if (titleInput) titleInput.value = "";
    iconInput.value = "";
    if (fileInput) fileInput.value = "";
  };
})();
