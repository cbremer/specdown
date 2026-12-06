const { saveExistingMarkdown, saveMarkdownCopy } = require('./markdown-save');
const { app, BrowserWindow, Menu, dialog, ipcMain, globalShortcut, shell, nativeImage } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const os = require('os');
const { randomUUID } = require('crypto');
const chokidar = require('chokidar');
const { createAppIconController } = require('./app-icons');
const { getDistributionChannel, channelAllowsSelfUpdate } = require('./distribution');
const { nativeAboutArguments } = require('./native-about');
const { createDirectAccess, createMasAccess, loadMasNative } = require('./mas-access');
const { createFileResourcePolicy } = require('./file-resource-policy');
const { createFileOpenReceipts } = require('./file-open-receipts');
const { createOpenRecovery } = require('./open-recovery');
const { createAnnotationIdentity } = require('./annotation-identity');
const { createMacReader } = require('./mac-reader');
const { createPortableSpeech } = require('./portable-speech');

const PACKAGED_SPECDOWN_CHANNEL = require('../package.json').specdownChannel;
const isTestChannel = ['development', 'beta'].includes(PACKAGED_SPECDOWN_CHANNEL);
if (isTestChannel) process.env.SPECDOWN_DISABLE_UPDATER = '1';

const VALID_EXTENSIONS = ['.md', '.markdown'];
const MAX_RECENT_FILES = 15;
const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
const MAX_FILE_WATCHERS = 128;

// Session 01 will AND this with HTML extensions in the open gate.
// Session 00 only exposes the helper so tests can stub it — `.html`
// stays rejected. Electron main is not Vite-bundled; `desktop:html`
// sets VITE_HTML_DOCUMENTS=true so this cannot disagree with the
// renderer (`htmlDocumentsEnabled` / Vite define).
function htmlDocumentsEnabledMain() {
  return process.env.VITE_HTML_DOCUMENTS === 'true';
}

const RELEASES_URL = 'https://github.com/cbremer/specdown/releases/latest';

// The only page allowed in the app window, and the only page whose IPC is
// trusted. Anything else — a crafted link to a local .html file, a remote
// page — must never reach the native bridge (Electron security checklist #13).
const APP_INDEX_PATH = path.join(__dirname, '..', 'markdown-viewer', 'dist', 'index.html');
const APP_INDEX_URL = pathToFileURL(APP_INDEX_PATH).href;
const fileResourcePolicy = createFileResourcePolicy(
  path.dirname(APP_INDEX_PATH),
  (filePath) => fileAccess.hasGrant(filePath),
  (target, read) => IS_MAS
    ? fileAccess.withAccess(target, read)
    : { ok: true, value: read(target) }
);
const EXTERNAL_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/** Decoded file path of a file: URL, or null for anything else. */
function fileUrlPathname(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'file:' ? decodeURIComponent(parsed.pathname) : null;
  } catch {
    return null;
  }
}

/** True only for the bundled viewer page (query/hash ignored). */
function isAppPageUrl(url) {
  const pathname = fileUrlPathname(url);
  return pathname !== null && pathname === fileUrlPathname(APP_INDEX_URL);
}

/**
 * Where a main-window navigation or window.open may go: 'allow' (the bundled
 * viewer itself), 'external' (http/https/mailto, handed to the system), or
 * 'deny' (everything else, including other file: URLs).
 */
function routeNavigation(url) {
  if (isAppPageUrl(url)) return 'allow';
  try {
    return EXTERNAL_LINK_PROTOCOLS.has(new URL(url).protocol) ? 'external' : 'deny';
  } catch {
    return 'deny';
  }
}

/** IPC is trusted only from the main frame of the bundled viewer page. */
function isTrustedIpcSender(event) {
  const frame = event && event.senderFrame;
  if (!frame || !event.sender || frame !== event.sender.mainFrame) return false;
  return isAppPageUrl(frame.url);
}

function onTrustedIpc(channel, handler) {
  ipcMain.on(channel, (event, ...args) => {
    if (!isTrustedIpcSender(event)) {
      logInfo(`Blocked IPC "${channel}" from an untrusted sender.`);
      return;
    }
    handler(event, ...args);
  });
}

function handleTrustedIpc(channel, handler) {
  // async: invoke() always gets a promise, trusted or not.
  ipcMain.handle(channel, async (event, ...args) => {
    if (!isTrustedIpcSender(event)) {
      logInfo(`Blocked IPC "${channel}" from an untrusted sender.`);
      return null;
    }
    return handler(event, ...args);
  });
}

// Only a live main viewer page can start a reader. Its helper and event target
// are captured together so reloads and replacement windows cannot share state.
const pageReaders = new Map();

function disposePageReader(contents) {
  const owner = pageReaders.get(contents);
  pageReaders.delete(contents);
  owner?.reader.dispose();
}

function readerFor(event, pageToken) {
  if (!isCurrentViewerRequest(event, { pageToken })) return null;
  const contents = event.sender;
  const frame = event.senderFrame;
  let owner = pageReaders.get(contents);
  if (owner?.frame === frame) return owner.reader;
  disposePageReader(contents);
  const emit = (info) => {
    if (pageReaders.get(contents) === owner && !contents.isDestroyed() &&
        !frame.detached && frame === contents.mainFrame && isAppPageUrl(frame.url)) {
      frame.send('reader-speech-event', info);
    }
  };
  let reader;
  if (process.platform === 'darwin') {
    const executable = app.isPackaged
      ? path.join(process.resourcesPath, '..', 'Helpers', 'SpecDownReader')
      : path.join(__dirname, '..', 'dist', 'native', 'SpecDownReader');
    reader = createMacReader(executable, emit);
  } else {
    reader = createPortableSpeech(emit);
  }
  owner = { frame, reader };
  pageReaders.set(contents, owner);
  return reader;
}

handleTrustedIpc('list-reader-voices', (event, token) => {
  const reader = readerFor(event, token);
  if (!reader) throw new Error('Reading voices are unavailable.');
  return reader.listVoices();
});
handleTrustedIpc('set-reading-voice', (event, id, token) => {
  if (!isCurrentViewerRequest(event, { pageToken: token }) ||
      typeof id !== 'string' || id.length > 1024 ||
      (id !== '' && !/^(native|web):.+$/u.test(id))) return false;
  return store?.set('readingVoiceId', id) === true;
});
handleTrustedIpc('reader-speech', (event, command, token) =>
  readerFor(event, token)?.speech(command) ?? false);
handleTrustedIpc('explain-available', (event, token) =>
  readerFor(event, token)?.explainAvailable?.() ?? { available: false });
handleTrustedIpc('ask-explain', (event, input, token) => {
  const reader = readerFor(event, token);
  if (!reader?.askExplain) throw new Error('Local explanations are unavailable.');
  return reader.askExplain(input);
});
handleTrustedIpc('ask-diagram-walk', (event, input, token) =>
  readerFor(event, token)?.askDiagramWalk?.(input) ?? {});
handleTrustedIpc('reset-diagram-walk', (event, id, token) =>
  readerFor(event, token)?.resetDiagramWalk?.(id) ?? false);
handleTrustedIpc('cancel-explain', (event, id, token) =>
  readerFor(event, token)?.cancelExplain?.(id) ?? false);

// 'mas' (Mac App Store) or 'direct' (Developer ID DMG/ZIP). See distribution.js.
const DISTRIBUTION_CHANNEL = getDistributionChannel();
const IS_MAS = DISTRIBUTION_CHANNEL === 'mas';

// Only platforms whose shipped binaries are code-signed may auto-update.
// electron-updater performs NO signature verification for an unsigned app, so
// silent download + install-on-quit on an unsigned platform would execute
// whatever the release feed serves, with no cryptographic check — a compromised
// release asset or upload token becomes remote code execution. macOS builds are
// signed + notarized (see .github/workflows/desktop.yml); Windows/Linux are not
// yet, so they get a manual "download from Releases" flow instead.
function isSignedUpdatePlatform(platform) {
  return platform === 'darwin';
}

let mainWindow = null;
let readerMenuAvailable = false;
let readerMenuHasSelection = false;
let editorCloseApproved = false;
let viewerReadyWindow = null;
let store = null;
let logFilePath = null;
const openRecovery = createOpenRecovery({
  isAppPage: isAppPageUrl,
  getStore: () => store,
  locate: (filePath, current, context) => requestGrantAccess(filePath, current, context),
});
const fileOpenReceipts = createFileOpenReceipts({
  isAppPage: isAppPageUrl,
  onAccepted: addRecentFile,
  onResult: (filePath, accepted, context) => openRecovery.admitted(filePath, accepted, context),
});

// Every user-file read goes through fileAccess (see mas-access.js): a plain
// main-held capability for the direct build, sandbox grants + persisted
// security-scoped bookmarks for the Mac App Store build.
const masNative = IS_MAS ? loadMasNative((msg, err) => logError(msg, err)) : null;
const fileAccess = IS_MAS
  ? createMasAccess({
      getStore: () => store,
      native: masNative,
      electronApp: app,
      logInfo: (msg) => logInfo(msg),
      logError: (msg, err) => logError(msg, err),
    })
  : createDirectAccess({ getStore: () => store });
const appIconController = createAppIconController({
  app, nativeImage, platform: process.platform,
  getStore: () => store, getWindow: () => mainWindow,
  onChange: () => rebuildMenu(),
  onError: (error) => {
    logError('Unable to change app icon', error);
    dialog.showMessageBox({ type: 'error', message: 'Unable to change app icon', detail: error.message });
  },
});
onTrustedIpc('open-app-icon-picker', (event, pageToken) => {
  if (!isCurrentViewerRequest(event, { pageToken })) return;
  const [icons] = appIconController.menu();
  if (icons) Menu.buildFromTemplate(icons.submenu).popup({ window: mainWindow });
});
// electron-updater instance (set in packaged builds only) + a flag marking a
// user-initiated "Check for Updates…" so its result is surfaced (a silent
// background check stays silent).
let autoUpdaterRef = null;
let manualUpdateCheck = false;

// Queue files requested before the window is ready (e.g. Finder double-click on launch)
let pendingFilePaths = [];

// ===========================
// Logging
// ===========================
// Writes to a user-accessible log file so silent failures in packaged builds
// (ASAR + ESM dynamic imports, missing native bindings, etc.) are recoverable.
function initLogFile() {
  try {
    const userData = app.getPath('userData');
    if (!fs.existsSync(userData)) {
      fs.mkdirSync(userData, { recursive: true });
    }
    logFilePath = path.join(userData, 'specdown-main.log');
  } catch {
    // Can't establish a log file — fall back to console only.
    logFilePath = null;
  }
}

function logError(msg, err) {
  const detail = err && err.stack ? err.stack : String(err || '');
  const line = `[${new Date().toISOString()}] ERROR ${msg}: ${detail}\n`;
  console.error(line);
  if (logFilePath) {
    try {
      fs.appendFileSync(logFilePath, line);
    } catch {
      // Swallow — logging must never crash the app.
    }
  }
}

function logInfo(msg) {
  const line = `[${new Date().toISOString()}] INFO  ${msg}\n`;
  console.log(line);
  if (logFilePath) {
    try {
      fs.appendFileSync(logFilePath, line);
    } catch {
      // Swallow — logging must never crash the app.
    }
  }
}

// ===========================
// Auto-update (electron-updater)
// ===========================
// Checks GitHub Releases for a newer version; if found, downloads it in the
// background and installs on the next quit, with a native OS notification when
// the download is ready (checkForUpdatesAndNotify). Only meaningful in a
// packaged, code-signed build: skipped in dev (electron-updater has no update
// feed) and when SPECDOWN_DISABLE_UPDATER=1. electron-updater is lazy-required
// so it never loads during unit tests (which mock electron but not the updater)
// or when updates are disabled.
function initAutoUpdater() {
  // Checked first so the MAS build never even requires electron-updater:
  // the App Store delivers updates (Guideline 2.4.5).
  if (!channelAllowsSelfUpdate(DISTRIBUTION_CHANNEL)) {
    logInfo('Auto-update disabled: Mac App Store build (updates come from the App Store).');
    return;
  }
  if (!app.isPackaged) {
    logInfo('Auto-update skipped (not a packaged build).');
    return;
  }
  if (process.env.SPECDOWN_DISABLE_UPDATER === '1') {
    logInfo('Auto-update disabled via SPECDOWN_DISABLE_UPDATER.');
    return;
  }
  if (!isSignedUpdatePlatform(process.platform)) {
    logInfo(
      `Auto-update skipped: ${process.platform} builds are unsigned, so update ` +
        'signatures cannot be verified. Use Help > Check for Updates to open the Releases page.'
    );
    return;
  }

  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (err) {
    logError('electron-updater unavailable; skipping auto-update', err);
    return;
  }
  autoUpdaterRef = autoUpdater;

  // Route updater logs into our user-accessible log file so update failures in
  // shipped builds are recoverable.
  autoUpdater.logger = {
    info: (m) => logInfo(`updater: ${m}`),
    warn: (m) => logInfo(`updater WARN: ${m}`),
    error: (m) => logError('updater', m),
    debug: () => {},
  };
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('error', (err) => {
    logError('Auto-update error', err);
    showManualUpdateCheckError(err);
  });
  autoUpdater.on('update-available', (info) =>
    logInfo(`Update available: ${info && info.version}`)
  );
  autoUpdater.on('update-not-available', () => {
    logInfo('No update available.');
    if (manualUpdateCheck) {
      manualUpdateCheck = false;
      dialog.showMessageBox({
        type: 'info',
        message: "You're up to date",
        detail: `SpecDown ${app.getVersion()} is the latest version.`,
      });
    }
  });
  autoUpdater.on('update-downloaded', (info) => {
    logInfo(`Update downloaded: ${info && info.version} (installs on quit)`);
    manualUpdateCheck = false;
    // Surface an in-app "Restart now" toast (the renderer wires the button to
    // restart-to-update). The native OS notification from checkForUpdatesAndNotify
    // still fires as a fallback when the window isn't focused.
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('update-downloaded', { version: info && info.version });
    }
  });

  autoUpdater
    .checkForUpdatesAndNotify()
    .catch((err) => logError('checkForUpdatesAndNotify failed', err));
}

// Menu-triggered update check. Result surfaces via the handlers above: a native
// "you're up to date" / error dialog (guarded by manualUpdateCheck), or the
// update-downloaded toast. In an unpackaged/dev build there is no updater.
function checkForUpdatesManually() {
  if (!autoUpdaterRef) {
    if (app.isPackaged && !isSignedUpdatePlatform(process.platform)) {
      // Unsigned platform: in-app install is deliberately disabled (no way to
      // verify what we'd be installing), but we can point at Releases.
      dialog
        .showMessageBox({
          type: 'info',
          message: 'Automatic updates are not available on this platform yet',
          detail:
            'SpecDown builds for this platform are not code-signed, so updates are not ' +
            'installed automatically. You can download the latest version from GitHub Releases.',
          buttons: ['Open Releases Page', 'Cancel'],
          defaultId: 0,
          cancelId: 1,
        })
        .then((result) => {
          if (result && result.response === 0) shell.openExternal(RELEASES_URL);
        })
        .catch((err) => logError('Releases-page dialog failed', err));
      return;
    }
    dialog.showMessageBox({
      type: 'info',
      message: 'Updates are unavailable in this build',
      detail: 'Automatic updates only run in the installed SpecDown app.',
    });
    return;
  }
  armManualUpdateCheck();
  autoUpdaterRef.checkForUpdates().catch((err) => {
    logError('Manual update check failed', err);
    showManualUpdateCheckError(err);
  });
}

// Arm the "surface the next updater result in a dialog" flag. Split out so
// tests can arm it without driving the whole menu flow.
function armManualUpdateCheck() {
  manualUpdateCheck = true;
}

// One dialog per failed manual check. electron-updater reports the SAME
// failure twice — it emits an 'error' event AND rejects the checkForUpdates()
// promise — and both paths used to open a dialog back-to-back (close the
// first modal, the second pops). The manualUpdateCheck flag is consumed by
// whichever path runs first; the other stays silent. Background (non-manual)
// checks never dialog — they only log.
function showManualUpdateCheckError(err) {
  if (!manualUpdateCheck) return;
  manualUpdateCheck = false;

  const detail = err && err.message ? err.message : String(err || '');
  // A 404 on the update feed usually means a release was just published and
  // its platform artifacts are still building/notarizing (the release record
  // appears minutes before the assets do). Say that instead of dumping HTTP.
  if (/cannot find latest[^\s]*\.yml/i.test(detail) || /HttpError: 404/.test(detail)) {
    dialog.showMessageBox({
      type: 'info',
      message: 'The newest release is still being packaged',
      detail:
        'A new version was just published and its update files are still being ' +
        'built and uploaded. Try Check for Updates again in a few minutes.',
    });
    return;
  }
  dialog.showMessageBox({
    type: 'error',
    message: 'Could not check for updates',
    detail,
  });
}

// ===========================
// Store (simple JSON persistence)
// ===========================
// Replaces electron-store v11, which is ESM-only and has a history of
// silently failing to load in packaged ASAR builds (breaking recent files
// and session restore). A tiny synchronous JSON file in userData is simpler,
// has no native deps, and is trivially debuggable.
function initStore() {
  const defaults = {
    recentFiles: [],
    windowBounds: { width: 1200, height: 800 },
    session: { tabs: [] },
    customCssPath: '',
    appIcon: 'original',
  };

  let statePath;
  try {
    statePath = path.join(app.getPath('userData'), 'specdown-state.json');
  } catch (err) {
    logError('Failed to resolve userData path; persistence disabled', err);
    store = null;
    return;
  }

  let data = { ...defaults };
  try {
    if (fs.existsSync(statePath)) {
      const raw = fs.readFileSync(statePath, 'utf8');
      const parsed = JSON.parse(raw);
      data = { ...defaults, ...parsed };
    }
  } catch (err) {
    logError('Failed to load state file; starting with defaults', err);
  }

  // Atomic write: write to a sibling temp file, then rename over the target.
  // Rename is atomic on POSIX + NTFS, so a crash/kill mid-write can never
  // leave `specdown-state.json` truncated — the worst case is a leftover
  // `.tmp` file that gets overwritten on the next successful write.
  const write = (next) => {
    const tempPath = `${statePath}.tmp`;
    try {
      fs.writeFileSync(tempPath, JSON.stringify(next, null, 2));
      fs.renameSync(tempPath, statePath);
      return true;
    } catch (err) {
      logError('Failed to write state file', err);
      // Best-effort cleanup of the temp file so it doesn't accumulate.
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // Swallow — we've already logged the real failure.
      }
      return false;
    }
  };

  store = {
    get: (key, fallback) => (Object.prototype.hasOwnProperty.call(data, key) ? data[key] : fallback),
    set: (key, value) => {
      const next = { ...data, [key]: value };
      if (!write(next)) return false;
      data = next;
      return true;
    },
  };
}

function getRecentFiles() {
  return store ? store.get('recentFiles', []) : [];
}

function addRecentFile(filePath) {
  // Feed the native OS recent-documents list (macOS Dock, Windows jump list).
  // This is independent of our own persistent store so it still works even if
  // JSON persistence is broken.
  if (typeof app.addRecentDocument === 'function') {
    try {
      app.addRecentDocument(filePath);
    } catch (err) {
      logError('app.addRecentDocument failed', err);
    }
  }

  if (!store) return;
  let recent = store.get('recentFiles', []);
  recent = recent.filter((p) => p !== filePath);
  recent.unshift(filePath);
  if (recent.length > MAX_RECENT_FILES) recent = recent.slice(0, MAX_RECENT_FILES);
  store.set('recentFiles', recent);
  rebuildMenu();
}

function saveSession(event, tabs, token) {
  return openRecovery.save(event, tabs, token);
}

function restoreSession(entries) {
  for (const entry of entries) {
    if (entry && typeof entry.filePath === 'string' && entry.filePath) {
      openFileByPath(entry.filePath, { entry });
    }
  }
}

// Channel the direct (non-Store) viewer reports: the packaged Dev/Beta
// metadata, or `development` for an unpackaged local run. Prod reports none.
// The viewer uses it for the About label.
function directViewerChannel(
  packaged = app.isPackaged,
  channel = PACKAGED_SPECDOWN_CHANNEL
) {
  if (channel === 'development' || channel === 'beta') return channel;
  return packaged ? null : 'development';
}

function getViewerArguments() {
  const args = [`--specdown-app-url=${APP_INDEX_URL}`];
  if (!IS_MAS) {
    const channel = directViewerChannel();
    if (channel) args.push(`--specdown-app-channel=${channel}`);
  }
  if (IS_MAS) {
    const version = app.getVersion();
    // Native Store metadata only; reject malformed values without coercion.
    const match = typeof version === 'string'
      ? version.match(/^[0-9]{1,4}(?:\.[0-9]{1,4}){2}$/)
      : null;
    if (match && match[0] === version) args.push(`--specdown-app-version=${version}`);
    args.push(...nativeAboutArguments(app));
  }
  return args;
}

function isViewerNotLoading(window) {
  try {
    const wc = window && window.webContents;
    return !!wc && !wc.isDestroyed() && !wc.isLoadingMainFrame();
  } catch {
    return false;
  }
}

function createWindow() {
  const bounds = store ? store.get('windowBounds', { width: 1200, height: 800 }) : { width: 1200, height: 800 };

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    title: 'Specdown Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // The preload only exposes the bridge when the page is this URL.
      additionalArguments: getViewerArguments(),
    },
  });
  const appWindow = mainWindow;
  resetWorkspaceContext(false);
  workspacePageToken = randomUUID();
  viewerReadyWindow = null;

  appIconController.restore();

  // Loads the Vite build output. `npm run desktop` / `desktop:build` run the
  // web build first so this file exists.
  fileResourcePolicy.install(mainWindow.webContents.session);
  const windowWebContents = mainWindow.webContents;
  fileOpenReceipts.bind(windowWebContents);
  openRecovery.bind(windowWebContents);

  // Keep the window on the bundled viewer. A crafted markdown link must not
  // drive it to another page — a remote site, or a local .html file that
  // would otherwise inherit the preload's native bridge. External links
  // (http/https/mailto) go to the system; everything else is dropped.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const route = routeNavigation(url);
    if (route === 'allow') return;
    event.preventDefault();
    if (route === 'external') shell.openExternal(url);
  });

  // Never open another BrowserWindow from the renderer.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (routeNavigation(url) === 'external') shell.openExternal(url);
    return { action: 'deny' };
  });

  // did-finish-load can precede isLoadingMainFrame() becoming false. Keep
  // receipt delivery fail-closed and drain once the same successful load stops.
  // A genuine View > Reload starts a new generation and may restore again.
  let loadGeneration = 0;
  let successfulLoad = null;
  let restored = false;
  let startupDisposed = false;
  const currentViewerFrame = () => {
    try {
      if (startupDisposed || mainWindow !== appWindow || appWindow.webContents !== windowWebContents || windowWebContents.isDestroyed()) return null;
      const frame = windowWebContents.mainFrame;
      return frame && !frame.detached && isAppPageUrl(frame.url) ? frame : null;
    } catch {
      return null;
    }
  };
  const invalidateStartup = () => {
    disposePageReader(windowWebContents);
    loadGeneration += 1;
    // BrowserWindow.webContents can throw after native window destruction.
    // Captured window identity still proves ownership without that getter.
    if (mainWindow === appWindow) {
      readerMenuAvailable = false;
      readerMenuHasSelection = false;
      resetWorkspaceContext(false);
      workspacePageToken = randomUUID();
    }
    successfulLoad = null;
    restored = false;
    if (viewerReadyWindow === appWindow) viewerReadyWindow = null;
  };
  const drainStartup = () => {
    if (!successfulLoad || restored) return;
    if (successfulLoad.generation !== loadGeneration || successfulLoad.frame !== currentViewerFrame()) {
      successfulLoad = null;
      return;
    }
    if (!isViewerNotLoading(appWindow)) return;
    successfulLoad = null;
    restored = true;
    viewerReadyWindow = appWindow;
    windowWebContents.mainFrame.send('workspace-ready', {
      token: workspacePageToken,
      readingVoiceId: store?.get('readingVoiceId', '') || '',
    });
    // Seed retained entries and a per-load save nonce before any renderer can
    // synchronously persist a cold Finder open. Displayed open order is unchanged.
    const restoredEntries = openRecovery.beginRestore();
    const queued = pendingFilePaths;
    pendingFilePaths = [];
    for (const filePath of queued) openFileByPath(filePath);
    restoreSession(restoredEntries);
    restoreCustomCss();
  };
  const failedLoad = (_event, _code, _description, _url, isMainFrame) => {
    if (isMainFrame) invalidateStartup();
  };
  const startupListeners = {
    'did-start-navigation': (details) => {
      if (details.isMainFrame && !details.isSameDocument) invalidateStartup();
    },
    'did-finish-load': () => {
      const frame = currentViewerFrame();
      if (!frame || restored) return;
      successfulLoad = { frame, generation: loadGeneration };
      drainStartup();
    },
    'did-stop-loading': drainStartup,
    'did-fail-load': failedLoad,
    'did-fail-provisional-load': failedLoad,
    'render-process-gone': invalidateStartup,
    'destroyed': () => disposeStartup(),
  };
  const disposeStartup = () => {
    startupDisposed = true;
    invalidateStartup();
    for (const [name, listener] of Object.entries(startupListeners)) {
      windowWebContents.removeListener(name, listener);
    }
  };
  for (const [name, listener] of Object.entries(startupListeners)) {
    windowWebContents.on(name, listener);
  }

  // Save window size on resize
  mainWindow.on('resize', () => {
    if (!store) return;
    const [width, height] = mainWindow.getSize();
    store.set('windowBounds', { width, height });
  });

  editorCloseApproved = false;
  mainWindow.on('close', (event) => {
    if (editorCloseApproved || viewerReadyWindow !== mainWindow) return;
    event.preventDefault();
    mainWindow.webContents.send('editor-close-request');
  });
  mainWindow.webContents.on('will-prevent-unload', (event) => { if (editorCloseApproved) event.preventDefault(); });
  mainWindow.on('closed', () => {
    disposeStartup();
    fileOpenReceipts.forget(windowWebContents);
    openRecovery.forget(windowWebContents);
    if (mainWindow === appWindow) mainWindow = null;
  });

  // Register lifecycle handlers before starting even a synchronously cached load.
  appWindow.loadFile(APP_INDEX_PATH);
}

// ===========================
// File Open Logic
// ===========================
function isValidMarkdownFile(filePath) {
  if (typeof filePath !== 'string') return false;
  const ext = path.extname(filePath).toLowerCase();
  return VALID_EXTENSIONS.includes(ext);
}

let annotationIdentityRegistry = null;
function readDocumentBytes(filePath) {
  const fd = fs.openSync(
    filePath,
    fs.constants.O_RDONLY | fs.constants.O_NONBLOCK
  );
  try {
    const stats = fs.fstatSync(fd);
    if (!stats.isFile())
      throw new Error('Please choose a regular Markdown file.');
    if (stats.size > MAX_DOCUMENT_BYTES)
      throw new Error('Markdown files must be 8 MiB or smaller.');
    // Bounded reads also cover files that grow after fstat; never read an
    // unbounded string into memory before applying the size limit.
    const chunks = [];
    let total = 0;
    while (total <= MAX_DOCUMENT_BYTES) {
      const chunk = Buffer.alloc(
        Math.min(64 * 1024, MAX_DOCUMENT_BYTES + 1 - total)
      );
      const count = fs.readSync(fd, chunk, 0, chunk.length, null);
      if (!count) break;
      chunks.push(chunk.subarray(0, count));
      total += count;
    }
    if (total > MAX_DOCUMENT_BYTES)
      throw new Error('Markdown files must be 8 MiB or smaller.');
    return Buffer.concat(chunks, total);
  } finally {
    fs.closeSync(fd);
  }
}

function readMarkdownFile(filePath, continuity) {
  if (!isValidMarkdownFile(filePath)) throw new Error('Unsupported document type.');
  const bytes = readDocumentBytes(filePath);
  // No source-identity stat/realpath probes. The location is the logical path
  // supplied by the already authorized reader. Missing registry => ephemeral
  // notes only, while the document can still open successfully.
  let annotationSource = null;
  try {
    annotationIdentityRegistry ||= createAnnotationIdentity(
      path.join(app.getPath('userData'), 'annotation-identity.sqlite')
    );
    const identityEvidence=typeof continuity?.afterRead==='function' ? continuity.afterRead(filePath) : continuity;
    annotationSource = annotationIdentityRegistry.afterAuthorizedRead(filePath,identityEvidence);
  } catch {}
  return {
    filename: path.basename(filePath),
    filePath,
    content: bytes.toString('utf8'),
    annotationSource,
  };
}

// Best-effort owner name for a stat result. Node has no portable uid→username
// lookup, so we can only name the owner confidently when it's the current user
// (os.userInfo()). Otherwise fall back to the numeric uid on POSIX, or null on
// Windows where uid is meaningless (-1).
function resolveOwnerName(uid) {
  if (typeof uid !== 'number' || uid < 0) return null; // Windows / unknown
  try {
    const me = os.userInfo();
    if (me && me.uid === uid && me.username) return me.username;
  } catch {
    // os.userInfo() can throw if the user has no passwd entry — fall through.
  }
  return `uid ${uid}`;
}

// On-disk metadata for the renderer's File info sheet. Returns null (rather than
// throwing across the IPC boundary) when the file can't be stat'd, so the sheet
// can show "Unavailable" instead of hanging.
function buildFileMetadata(filePath) {
  if (typeof filePath !== 'string' || !filePath) return null;
  let stats;
  try {
    stats = fs.statSync(filePath);
  } catch (err) {
    logError(`Failed to stat file for metadata: ${filePath}`, err);
    return null;
  }
  return {
    filePath,
    size: stats.size,
    birthtimeMs: stats.birthtimeMs,
    mtimeMs: stats.mtimeMs,
    owner: resolveOwnerName(stats.uid),
  };
}

function openFileByPath(filePath, context) {
  const ext = typeof filePath === 'string' ? path.extname(filePath).toLowerCase() : '';
  const isImport = ['.docx', '.pdf'].includes(ext);
  if (!isImport && !isValidMarkdownFile(filePath)) {
    openRecovery.report(filePath, 'Choose a Markdown (.md or .markdown), Word (.docx), or PDF file.', context?.entry);
    return false;
  }

  try {
    const access = fileAccess.withAccess(filePath, (resolved, continuity) => {
      if (isImport) {
        return {
          filename: path.basename(resolved),
          filePath: resolved,
          importFormat: ext.slice(1),
          content: readDocumentBytes(resolved).toString('base64'),
        };
      }
      const document = readMarkdownFile(resolved, continuity);
      fileResourcePolicy.noteDocument(resolved);
      return document;
    });
    if (!access.ok) {
      notifyFileAccessNeeded(filePath, context?.entry);
      return false;
    }
    const delivered = context?.workspaceId
      ? { ...access.value, workspaceId: context.workspaceId }
      : access.value;
    if (!fileOpenReceipts.deliver(delivered, context)) {
      logInfo('File open was not delivered; recents remain unchanged.');
      return false;
    }
    return true;
  } catch (err) {
    logError(`Failed to read file: ${filePath}`, err);
    reportFileReadFailure(filePath, err, context?.entry);
    return false;
  }
}

function reportFileReadFailure(filePath, error, entry) {
  const message = error && String(error.message).includes('8 MiB')
    ? 'This Markdown file exceeds the 8 MiB size limit.'
    : 'This file could not be read. It may have moved, been deleted, or no longer be accessible.';
  openRecovery.report(filePath, message, entry);
}

function notifyFileAccessNeeded(filePath, entry) {
  openRecovery.report(filePath, 'SpecDown needs permission to open this file.', entry);
}

// Open-panel options: the MAS build asks for security-scoped bookmarks so the
// grant survives a relaunch (the option is MAS-only in Electron).
function withBookmarkOption(options) {
  return IS_MAS ? { ...options, securityScopedBookmarks: true } : options;
}

// Record user-granted paths from an open panel result for either channel.
function noteDialogGrants(result, kind) {
  result.filePaths.forEach((p, i) => {
    fileAccess.noteUserIntent(p, kind, result.bookmarks && result.bookmarks[i]);
  });
}

async function showOpenDialog() {
  if (!mainWindow) return;

  const result = await dialog.showOpenDialog(mainWindow, withBookmarkOption({
    title: 'Open File',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Markdown, Word and PDF documents', extensions: ['md', 'markdown', 'docx', 'pdf'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  }));

  if (result.canceled || !result.filePaths.length) return;
  noteDialogGrants(result, 'file');

  for (const filePath of result.filePaths) {
    openFileByPath(filePath);
  }
}

async function requestGrantAccess(filePath, current = () => true, context) {
  if (!mainWindow || typeof filePath !== 'string' || !filePath) return;
  const filename = path.basename(filePath);
  const result = await dialog.showOpenDialog(mainWindow, withBookmarkOption({
    title: 'Locate File',
    message: `Select “${filename}” to give SpecDown access to it again.`,
    defaultPath: filePath,
    properties: ['openFile'],
    filters: [{ name: 'Markdown Files', extensions: ['md', 'markdown'] }],
  }));
  if (!current() || result.canceled || !result.filePaths.length) return false;
  noteDialogGrants(result, 'file');
  return openFileByPath(result.filePaths[0], context);
}

// ===========================
// Workspace (folder) mode
// ===========================
// Open a folder and browse its markdown files from an in-app sidebar. The scan
// is bounded (depth + count) and skips noisy directories so a large repo can't
// hang the main process or flood the renderer.
const WORKSPACE_IGNORE_DIRS = new Set([
  'node_modules', '.git', '.svn', '.hg', 'dist', 'build', 'out',
  'coverage', '.next', '.cache', '.vite', '.idea', '.vscode',
]);
const WORKSPACE_MAX_DEPTH = 8;
const WORKSPACE_MAX_FILES = 2000;

/**
 * Recursively collect markdown files under `rootDir`. Returns entries with the
 * absolute path, the path relative to the root (for display), and the basename,
 * sorted by relative path. Bounded by depth, file count, and an ignore list.
 */
function scanWorkspace(rootDir) {
  const out = [];

  const walk = (dir, depth) => {
    if (depth > WORKSPACE_MAX_DEPTH || out.length >= WORKSPACE_MAX_FILES) return;

    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      if (depth === 0) throw err;
      logError(`Failed to read workspace directory: ${dir}`, err);
      return;
    }

    for (const entry of entries) {
      if (out.length >= WORKSPACE_MAX_FILES) return;
      const name = entry.name;
      if (name.startsWith('.') && entry.isDirectory()) continue;
      const full = path.join(dir, name);

      if (entry.isDirectory()) {
        if (WORKSPACE_IGNORE_DIRS.has(name)) continue;
        walk(full, depth + 1);
      } else if (entry.isFile() && isValidMarkdownFile(name)) {
        out.push({
          path: full,
          relPath: path.relative(rootDir, full),
          name,
        });
      }
    }
  };

  walk(rootDir, 0);
  out.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return out;
}

// One active navigation context. Closing it does not revoke saved file grants,
// close document tabs, stop their watchers, or change recents/session data.
const workspaceRoots = new Set();
let activeWorkspaceId = null;
let workspaceGeneration = 0;
let workspaceOperationGeneration = 0;
let workspacePageToken = null;

function resetWorkspaceContext(notify = true) {
  workspaceOperationGeneration += 1;
  workspaceGeneration += 1;
  activeWorkspaceId = null;
  workspaceRoots.clear();
  if (notify && isViewerNotLoading(mainWindow)) {
    mainWindow.webContents.mainFrame.send('workspace-closed', { generation: workspaceGeneration });
  }
  if (mainWindow) rebuildMenu();
}

function isCurrentViewerRequest(event, payload) {
  return !!(payload && workspacePageToken && payload.pageToken === workspacePageToken &&
    mainWindow && event.sender === mainWindow.webContents &&
    event.senderFrame === mainWindow.webContents.mainFrame &&
    !event.senderFrame.detached && isViewerNotLoading(mainWindow));
}

function captureWorkspaceOperation() {
  return {
    generation: ++workspaceOperationGeneration,
    window: mainWindow,
    frame: mainWindow?.webContents.mainFrame,
    pageToken: workspacePageToken,
  };
}

function isWorkspaceOperationCurrent(operation) {
  return operation.generation === workspaceOperationGeneration &&
    operation.window === mainWindow && operation.pageToken === workspacePageToken &&
    (!mainWindow || (operation.frame === mainWindow.webContents.mainFrame &&
      !operation.frame?.detached && !mainWindow.webContents.isDestroyed()));
}

async function showOpenFolderDialog() {
  if (!mainWindow) return;
  const operation = captureWorkspaceOperation();
  const result = await dialog.showOpenDialog(operation.window, withBookmarkOption({
    title: 'Open Folder',
    properties: ['openDirectory'],
  }));
  // A cancelled/replaced/closed picker must not resurrect a workspace or even
  // record a grant after its receiving page ceased to exist.
  if (!isWorkspaceOperationCurrent(operation) || result.canceled || !result.filePaths.length) return;
  noteDialogGrants(result, 'folder');
  openWorkspace(result.filePaths[0], operation);
}

function openWorkspace(root, operation = captureWorkspaceOperation()) {
  if (!isWorkspaceOperationCurrent(operation)) return;
  let scan;
  try { scan = fileAccess.withAccess(root, scanWorkspace); } catch (error) {
    logError('Could not read workspace folder.', error);
    return;
  }
  if (!scan.ok || !isWorkspaceOperationCurrent(operation)) return;
  workspaceRoots.clear();
  workspaceRoots.add(scan.path);
  activeWorkspaceId = randomUUID();
  workspaceGeneration += 1;
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.mainFrame.send('workspace-opened', {
      root: scan.path, files: scan.value, id: activeWorkspaceId, generation: workspaceGeneration,
    });
    rebuildMenu();
  }
}

// True when targetPath sits inside (or is) one of the opened workspace roots.
// path.relative-based so `/ws-evil` can't pass as inside `/ws` via a prefix
// check, and so the root itself is accepted.
function isInsideAnyWorkspace(targetPath) {
  for (const root of workspaceRoots) {
    const rel = path.relative(root, targetPath);
    if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) return true;
  }
  return false;
}

// Resolve a relative link (clicked inside a workspace document) against the
// directory of the document it came from, then open it. Used for in-workspace
// navigation via relative `.md` links. The resolved path is validated by
// openFileByPath, so a broken link is a safe no-op.
function openRelativeFromFile(fromPath, href, workspaceId) {
  if (typeof fromPath !== 'string' || !fromPath) return;
  if (typeof href !== 'string' || !href || !isInsideAnyWorkspace(fromPath)) return;

  // Strip any query/hash and percent-decode so links like `./b.md#section`
  // or `../my%20doc.md` resolve to the real file on disk.
  let cleaned = href.split('#')[0].split('?')[0];
  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
    // Leave as-is if it isn't valid percent-encoding.
  }
  if (!cleaned) return;

  const target = path.resolve(path.dirname(fromPath), cleaned);

  // Containment: relative navigation only reaches files inside a workspace the
  // user explicitly opened. Without this, a crafted `../../../…` link in a
  // workspace doc could walk out of the workspace and open arbitrary markdown
  // files the user never opted into (info disclosure via document content).
  if (!isInsideAnyWorkspace(target)) {
    logInfo(`Blocked relative link outside workspace roots: ${target}`);
    return;
  }
  openFileByPath(target, workspaceId ? { workspaceId } : undefined);
}

// ===========================
// File Watching
// ===========================

// Why we watch the parent directory instead of the file itself:
// Most modern editors (VSCode, vim, Sublime, JetBrains) save atomically —
// they write a temp file and rename it over the target, changing its inode.
// Watching the parent directory and routing by basename keeps the tab tied
// to the selected path through replacement and unlink → add sequences.
//
// Why we share one chokidar watcher per directory across files:
// Opening several tabs from the same folder shouldn't create redundant
// OS-level watches. `dirWatchers` holds one watcher per directory; each
// entry maintains a `files` map (basename → full filePath) so incoming
// events can be routed to the right tab. The exported `watchers` map
// stays keyed by filePath for external API compatibility.
//
// We also don't capture `webContents` in the event closure anymore: if
// the renderer is reloaded (View > Reload), a captured reference becomes
// stale. Instead we look up `mainWindow.webContents` lazily at event time.
const watchers = new Map();          // filePath → { dir }
const dirWatchers = new Map();       // dir → { watcher, files: Map<basename, filePath> }

// Mac App Store build: the sandbox only grants the file itself (or a chosen
// folder), so a parent-directory watch fails with EPERM. Instead hold the
// file's grant and poll it with fs.watchFile, which the AS-021 spike showed
// survives in-place saves, atomic saves (new inode), delete and re-create.
const pollWatchers = new Map(); // filePath -> { watchedPath, listener, release }
const MAS_POLL_INTERVAL_MS = 1000;

function watchFilePolling(filePath) {
  if (pollWatchers.has(filePath)) return;
  const held = fileAccess.hold(filePath);
  if (!held) {
    logInfo(`Live reload unavailable for ${filePath}: no sandbox access.`);
    return;
  }
  const listener = (curr, prev) => {
    if (curr.mtimeMs === prev.mtimeMs && curr.size === prev.size && curr.ino === prev.ino) return;
    try {
      // Re-resolve the owned scoped bookmark for each actual read. A cached
      // old path may now contain an unrelated file after the original moved.
      const access=fileAccess.withAccess(filePath,readMarkdownFile,held);
      if(!access.ok){unwatchFilePolling(filePath);notifyFileAccessNeeded(filePath);return;}
      const fileData = { ...access.value, filePath };
      const wc = mainWindow && mainWindow.webContents;
      if (wc && !wc.isDestroyed()) wc.send('file-changed', fileData);
    } catch (err) {
      logError(`Failed to re-read watched file: ${held.path}`, err);
    } finally {
      const entry=pollWatchers.get(filePath);
      if(entry && entry.watchedPath!==held.path){
        fs.watchFile(held.path,{interval:MAS_POLL_INTERVAL_MS},listener);
        fs.unwatchFile(entry.watchedPath,listener);entry.watchedPath=held.path;
      }
    }
  };
  fs.watchFile(held.path, { interval: MAS_POLL_INTERVAL_MS }, listener);
  pollWatchers.set(filePath, { watchedPath: held.path, listener, release: held.release });
}

function unwatchFilePolling(filePath) {
  const entry = pollWatchers.get(filePath);
  if (!entry) return;
  pollWatchers.delete(filePath);
  fs.unwatchFile(entry.watchedPath, entry.listener);
  entry.release();
}

function watchFile(filePath, _webContents) {
  if (!isValidMarkdownFile(filePath) || !fileAccess.hasGrant(filePath)) return;
  try {
    const valid = fileAccess.withAccess(filePath, (p) => {
      const stats = fs.statSync(p);
      return stats.isFile() && stats.size <= MAX_DOCUMENT_BYTES;
    });
    if (!valid.ok || !valid.value) return;
  } catch { return; }
  if (!watchers.has(filePath) && !pollWatchers.has(filePath) &&
      watchers.size + pollWatchers.size >= MAX_FILE_WATCHERS) return;
  if (IS_MAS) {
    watchFilePolling(filePath);
    return;
  }
  if (watchers.has(filePath)) return; // already watching

  const dir = path.dirname(filePath);
  const basename = path.basename(filePath);

  let dirEntry = dirWatchers.get(dir);
  if (!dirEntry) {
    const files = new Map();

    const handleEvent = (eventPath) => {
      // chokidar may pass a full path or just a basename depending on platform.
      const eventBase = eventPath ? path.basename(eventPath) : '';
      const target = files.get(eventBase);
      if (!target) return;

      try {
        const access = fileAccess.withAccess(target, readMarkdownFile);
        if (!access.ok) return;
        const fileData = access.value;
        const wc = mainWindow && mainWindow.webContents;
        if (wc && !wc.isDestroyed()) {
          wc.send('file-changed', fileData);
        }
      } catch (err) {
        logError(`Failed to re-read watched file: ${target}`, err);
      }
    };

    // Escape hatch for users on filesystems where fs.watch is unreliable:
    // network mounts (SMB/NFS/Dropbox/iCloud Drive), VM shared folders,
    // certain fuse filesystems. Setting SPECDOWN_WATCH_POLLING=1 forces
    // chokidar into polling mode at a 500ms interval. CPU cost is small
    // for a handful of files and it works everywhere.
    const usePolling = process.env.SPECDOWN_WATCH_POLLING === '1';
    if (usePolling) {
      logInfo(`Chokidar polling mode enabled for ${dir} (SPECDOWN_WATCH_POLLING=1)`);
    }

    const watcher = chokidar.watch(dir, {
      persistent: true,
      ignoreInitial: true,
      depth: 0, // Only the directory itself, not subdirs.
      awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
      backend: usePolling ? 'polling' : 'auto',
      pollingInterval: usePolling ? 500 : undefined,
    });

    // 'change' covers in-place edits; 'add' covers the post-rename inode
    // of an atomic-save, which chokidar sees as a "new" file appearing.
    watcher.on('change', handleEvent);
    watcher.on('add', handleEvent);
    watcher.on('error', (err) => {
      logError(`Watcher error for ${dir}`, err);
    });

    dirEntry = { watcher, files };
    dirWatchers.set(dir, dirEntry);
  }

  dirEntry.files.set(basename, filePath);
  watchers.set(filePath, { dir });
}

function unwatchFile(filePath) {
  if (IS_MAS) {
    unwatchFilePolling(filePath);
    return;
  }
  const entry = watchers.get(filePath);
  if (!entry) return;

  watchers.delete(filePath);

  const dirEntry = dirWatchers.get(entry.dir);
  if (!dirEntry) return;

  dirEntry.files.delete(path.basename(filePath));
  if (dirEntry.files.size === 0) {
    try {
      dirEntry.watcher.close();
    } catch (err) {
      logError(`Failed to close watcher for ${entry.dir}`, err);
    }
    dirWatchers.delete(entry.dir);
  }
}

// ===========================
// Custom CSS
// ===========================
async function loadCustomCss() {
  if (!mainWindow) return;

  const result = await dialog.showOpenDialog(mainWindow, withBookmarkOption({
    title: 'Load Custom CSS Theme',
    properties: ['openFile'],
    filters: [
      { name: 'CSS Files', extensions: ['css'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  }));

  if (result.canceled || !result.filePaths.length) return;
  noteDialogGrants(result, 'file');

  const cssPath = result.filePaths[0];
  try {
    const css = fileAccess.withAccess(cssPath, (p) => fs.readFileSync(p, 'utf8'));
    if (!css.ok) return;
    const cssContent = css.value;
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('apply-custom-css', cssContent);
    }
    const previousCssPath = store ? store.get('customCssPath', '') : '';
    if (previousCssPath && previousCssPath !== cssPath) fileAccess.forget(previousCssPath);
    if (store) store.set('customCssPath', cssPath);
  } catch (err) {
    console.error('Failed to read CSS file:', cssPath, err);
  }
}

function clearCustomCss() {
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send('apply-custom-css', '');
  }
  const cssPath = store ? store.get('customCssPath', '') : '';
  if (cssPath) fileAccess.forget(cssPath);
  if (store) store.set('customCssPath', '');
}

function restoreCustomCss() {
  if (!store) return;
  const cssPath = store.get('customCssPath', '');
  if (!cssPath) return;
  try {
    const css = fileAccess.withAccess(cssPath, (p) => fs.readFileSync(p, 'utf8'));
    if (!css.ok) throw new Error('no sandbox access');
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('apply-custom-css', css.value);
    }
    // A moved theme file keeps working; remember where it is now.
    if (css.path !== cssPath) store.set('customCssPath', css.path);
  } catch {
    // CSS file may have been moved or its access revoked; silently skip
    fileAccess.forget(cssPath);
    store.set('customCssPath', '');
  }
}

// ===========================
// Print / PDF Export
// ===========================
// PDF export renders the renderer-built standalone printable document (see
// buildPrintableDocument in the web app) in an offscreen window and writes it
// with printToPDF. Printing does NOT come through here: on macOS the print
// dialog is a sheet attached to its window, so webContents.print() on a
// hidden window never shows a dialog — the renderer prints the same document
// via a hidden iframe in the visible window instead.
//
// The HTML is staged through a temp file rather than a data: URL — data URLs
// hit length limits and encoding issues on large documents.
async function loadPrintableWindow(html) {
  const tempDirectory = fs.mkdtempSync(path.join(app.getPath('temp'), 'specdown-print-'));
  const tempHtmlPath = path.join(tempDirectory, 'document.html');
  let printWindow;
  const removeHtml = () => {
    fileResourcePolicy.forgetPrintFile(tempHtmlPath);
    try { fs.unlinkSync(tempHtmlPath); } catch { /* Already removed. */ }
    try { fs.rmdirSync(tempDirectory); } catch { /* Already removed. */ }
  };
  const cleanup = () => {
    try {
      if (printWindow && !printWindow.isDestroyed()) printWindow.destroy();
    } catch { /* Window teardown is best-effort. */ }
    removeHtml();
  };
  try {
    fs.chmodSync(tempDirectory, 0o700);
    fs.writeFileSync(tempHtmlPath, html, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    printWindow = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    fileResourcePolicy.allowPrintFile(tempHtmlPath);
    await printWindow.loadFile(tempHtmlPath);
    // The loaded document is now held by the window; no copy needs to remain
    // readable on disk while PDF generation or a later operation runs.
    removeHtml();
  } catch (err) {
    cleanup();
    throw err;
  }
  return { printWindow, cleanup };
}

function isValidPrintPayload(payload) {
  return !!(payload && typeof payload.html === 'string' && payload.html);
}

// Derive a save-dialog default filename from the document title.
function pdfDefaultName(title) {
  const base = (typeof title === 'string' && title ? title : 'document')
    .replace(/\.(md|markdown)$/i, '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .trim();
  return `${base || 'document'}.pdf`;
}

async function exportPdfFromHtml(payload) {
  if (!isValidPrintPayload(payload) || !mainWindow) return;
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export as PDF',
    defaultPath: pdfDefaultName(payload.title),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (!result || result.canceled || !result.filePath) return;

  let printable;
  try {
    printable = await loadPrintableWindow(payload.html);
  } catch (err) {
    logError('Failed to prepare document for PDF export', err);
    dialog.showErrorBox('Export as PDF failed', 'The document could not be prepared for export.');
    return;
  }
  const { printWindow, cleanup } = printable;
  try {
    const pdfData = await printWindow.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
    });
    fs.writeFileSync(result.filePath, pdfData);
    shell.showItemInFolder(result.filePath);
  } catch (err) {
    logError('Failed to export PDF', err);
    dialog.showErrorBox(
      'Export as PDF failed',
      `The PDF could not be written to ${result.filePath}.`
    );
  } finally {
    cleanup();
  }
}

// ===========================
// IPC Handlers
// ===========================
onTrustedIpc('request-file-open', () => {
  showOpenDialog();
});

// The receipt resolves only a path already read under its existing grant.
// Never accept a renderer-supplied path or infer acceptance from a successful read.
onTrustedIpc('file-open-result', (event, result) => {
  fileOpenReceipts.acknowledge(event, result);
});

// Export the standalone printable document as a PDF file.
onTrustedIpc('export-pdf', (_event, payload) => {
  exportPdfFromHtml(payload);
});

// Re-open a recent file by path (from the renderer's in-app recent-files list).
// openFileByPath validates the extension and handles read errors, so a stale
// or moved path is a safe no-op.
onTrustedIpc('request-open-path', (_event, filePath) => {
  if (typeof filePath === 'string' && filePath) {
    openFileByPath(filePath);
  }
});

// Workspace: open a folder picker and scan it for markdown files.
onTrustedIpc('request-open-folder', (event, payload) => {
  if (isCurrentViewerRequest(event, payload)) showOpenFolderDialog();
});

onTrustedIpc('request-close-workspace', (event, payload) => {
  if (isCurrentViewerRequest(event, payload)) resetWorkspaceContext();
});

onTrustedIpc('request-workspace-file', (event, payload) => {
  if (!isCurrentViewerRequest(event, payload) || !activeWorkspaceId || payload.id !== activeWorkspaceId ||
      typeof payload.filePath !== 'string' || !isInsideAnyWorkspace(payload.filePath)) return;
  openFileByPath(payload.filePath, { workspaceId: activeWorkspaceId });
});

// Workspace: open a relative link clicked inside a workspace document.
onTrustedIpc('request-open-relative', (event, payload) => {
  if (isCurrentViewerRequest(event, payload) && activeWorkspaceId && payload.id === activeWorkspaceId) {
    openRelativeFromFile(payload.fromPath, payload.href, activeWorkspaceId);
  }
});

onTrustedIpc('close-active-tab', () => {
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send('close-tab');
  }
});

onTrustedIpc('watch-file', (event, filePath) => {
  watchFile(filePath, event.sender);
});

onTrustedIpc('unwatch-file', (_event, filePath) => {
  unwatchFile(filePath);
});

// Request/response lets bookmarks recover from moved or inaccessible files.
handleTrustedIpc('read-bookmarked-file', async (event, filePath) => {
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath) ||
      !isValidMarkdownFile(filePath)) return null;
  try {
    const access = fileAccess.withAccess(filePath, (resolved, continuity) => {
      const document = readMarkdownFile(resolved, continuity);
      fileResourcePolicy.noteDocument(resolved);
      return document;
    });
    return access.ok ? fileOpenReceipts.prepare(access.value, { requestedPath: filePath }, event) : null;
  } catch {
    return null;
  }
});

// File info sheet: return on-disk metadata using request/response IPC.
handleTrustedIpc('get-file-metadata', (_event, filePath) => {
  if (typeof filePath !== 'string' || !filePath) return null;
  const access = fileAccess.withAccess(filePath, buildFileMetadata);
  return access.ok ? access.value : null;
});

// Manual "Reload from disk": re-read the file and reply over the same
// file-changed channel a watcher event uses, so the renderer updates the
// open tab in place (scroll preserved, "Updated" chip flash).
onTrustedIpc('refresh-file', (_event, filePath) => {
  if (typeof filePath !== 'string' || !isValidMarkdownFile(filePath)) return;
  try {
    const access = fileAccess.withAccess(filePath, readMarkdownFile);
    if (!access.ok) {
      notifyFileAccessNeeded(filePath);
      return;
    }
    const fileData = { ...access.value, filePath };
    const wc = mainWindow && mainWindow.webContents;
    if (wc && !wc.isDestroyed()) {
      wc.send('file-changed', fileData);
    }
  } catch (err) {
    logError(`Failed to refresh file from disk: ${filePath}`, err);
    reportFileReadFailure(filePath, err);
  }
});

// Dropped file/folder routed from the renderer by absolute path (the preload
// resolves dragged Files via webUtils.getPathForFile — Electron v32+ removed
// the legacy File.path). A markdown file opens like any native open (real
// file-backed tab: live reload + Reload from disk); a directory becomes a
// full desktop workspace (real paths, relative-link navigation, containment).
onTrustedIpc('open-dropped-path', (event, absPath, pageToken) => {
  if (typeof absPath !== 'string' || !path.isAbsolute(absPath)) return;
  try {
    // A saved MAS grant is only metadata until acquired. Resolve moved
    // bookmarks and activate the scope before touching the dropped path.
    const access = fileAccess.withAccess(absPath, (resolved) => fs.statSync(resolved));
    if (!access.ok) return;
    if (access.value.isDirectory()) {
      if (isCurrentViewerRequest(event, { pageToken })) openWorkspace(access.path);
    }
    else if (access.value.isFile()) openFileByPath(access.path);
  } catch (err) {
    logError(`Failed to stat dropped path: ${absPath}`, err);
  }
});

// The preload reports every path it resolved from a user-supplied File
// (drag-and-drop, the bookmarks "Locate file" picker) so the Mac App Store
// builds can persist that grant. The renderer cannot send this IPC directly;
// the isolated preload exposes only the File-taking webUtils method.
onTrustedIpc('note-user-picked-path', (_event, absPath) => {
  if (typeof absPath === 'string' && path.isAbsolute(absPath)) {
    // Only the isolated preload sends this channel, after webUtils resolves
    // an actual user File. No bridge method exposes this raw-path grant.
    try {
      const stats = fs.statSync(absPath);
      if (stats.isFile() || stats.isDirectory()) {
        fileAccess.noteUserIntent(absPath, stats.isDirectory() ? 'folder' : 'file');
      }
    } catch { /* The user-selected item may have disappeared. */ }
  }
});

// "Locate…" from the file-access-needed toast: re-grant a file the sandbox
// build has no (or no longer valid) access to, then open it.
onTrustedIpc('request-grant-access', (_event, filePath) => {
  requestGrantAccess(filePath);
});

handleTrustedIpc('resolve-file-open-failure', (event, request) => openRecovery.act(event, request));

// Session save: renderer sends tab state when it changes
onTrustedIpc('save-session', (event, tabs, token) => {
  saveSession(event, tabs, token);
});

// Renderer's "Restart now" toast asks the shell to install the downloaded update.
onTrustedIpc('restart-to-update', () => {
  if (autoUpdaterRef && channelAllowsSelfUpdate(DISTRIBUTION_CHANNEL)) {
    autoUpdaterRef.quitAndInstall();
  }
});

// Fallback catalog so Appearance → Theme exists before the renderer loads.
// The renderer catalog (markdown-viewer/src/core/visual-theme-catalog.js) is
// the source of truth and replaces this list over `visual-theme-catalog`.
const DEFAULT_VISUAL_THEME_CATALOG = [
  { id: 'default', label: 'Basic' },
  { id: 'starfield', label: 'Starfield' },
];
let visualThemeCatalogItems = DEFAULT_VISUAL_THEME_CATALOG.slice();
let currentVisualThemeId = 'starfield';

function normalizeVisualThemeCatalog(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  const next = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    const label = typeof entry.label === 'string' ? entry.label.trim() : '';
    if (!id || !label || !/^[a-z][a-z0-9-]*$/i.test(id) || seen.has(id)) continue;
    seen.add(id);
    next.push({ id, label });
  }
  return next.length > 0 ? next : null;
}

function applyVisualThemeCatalog(raw) {
  const next = normalizeVisualThemeCatalog(raw);
  if (!next) return false;
  visualThemeCatalogItems = next;
  if (!visualThemeCatalogItems.some((theme) => theme.id === currentVisualThemeId)) {
    currentVisualThemeId = visualThemeCatalogItems[0].id;
  }
  if (typeof Menu.getApplicationMenu === 'function' && Menu.getApplicationMenu()) {
    rebuildMenu();
  }
  return true;
}

function buildVisualThemeSubmenu() {
  return visualThemeCatalogItems.map((theme) => ({
    id: 'visual-theme-' + theme.id,
    label: theme.label,
    type: 'radio',
    checked: theme.id === currentVisualThemeId,
    click: () => {
      if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.send('set-visual-theme', theme.id);
      }
    },
  }));
}

// Renderer catalog of named empty-state looks — rebuild Appearance → Theme.
onTrustedIpc('visual-theme-catalog', (_event, catalog) => {
  applyVisualThemeCatalog(catalog);
});

// Keep Appearance > Theme radio items in sync with the in-app picker.
onTrustedIpc('visual-theme-changed', (_event, themeId) => {
  if (typeof themeId === 'string' && visualThemeCatalogItems.some((theme) => theme.id === themeId)) {
    currentVisualThemeId = themeId;
  }
  const menu = Menu.getApplicationMenu();
  if (!menu) return;
  for (const theme of visualThemeCatalogItems) {
    const item = menu.getMenuItemById('visual-theme-' + theme.id);
    if (item) item.checked = theme.id === currentVisualThemeId;
  }
});

// ===========================
// Native Menu
// ===========================
onTrustedIpc('reader-menu-state', (event, available, hasSelection, pageToken) => {
  if (!isCurrentViewerRequest(event, { pageToken }) ||
      typeof available !== 'boolean' || typeof hasSelection !== 'boolean') return;
  if (readerMenuAvailable === available && readerMenuHasSelection === hasSelection) return;
  readerMenuAvailable = available;
  readerMenuHasSelection = hasSelection;
  rebuildMenu();
});

function triggerReaderAction(action) {
  if (readerMenuAvailable && isViewerNotLoading(mainWindow)) {
    mainWindow.webContents.mainFrame.send('trigger-reader-action', action);
  }
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const recent = getRecentFiles();

  const recentSubmenu = recent.length === 0
    ? [{ label: 'No Recent Files', enabled: false }]
    : [
        ...recent.map((filePath) => ({
          label: path.basename(filePath),
          sublabel: filePath,
          click: () => openFileByPath(filePath),
        })),
        { type: 'separator' },
        {
          label: 'Clear Recent Files',
          click: () => {
            if (store) store.set('recentFiles', []);
            rebuildMenu();
          },
        },
      ];

  const template = [
    // macOS app menu
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    }] : []),
    // File menu
    {
      label: 'File',
      submenu: [
        {
          label: 'Open File…',
          accelerator: 'CmdOrCtrl+O',
          click: () => showOpenDialog(),
        },
        {
          label: 'Open Folder...',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => showOpenFolderDialog(),
        },
        {
          label: 'Close Folder',
          enabled: workspaceRoots.size > 0,
          click: () => resetWorkspaceContext(),
        },
        {
          label: 'Open Recent',
          submenu: recentSubmenu,
        },
        { type: 'separator' },
        {
          label: 'Close Tab',
          accelerator: 'CmdOrCtrl+W',
          click: () => {
            if (mainWindow && mainWindow.webContents) {
              mainWindow.webContents.send('close-tab');
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Print...',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (mainWindow && mainWindow.webContents) {
              mainWindow.webContents.send('trigger-print');
            }
          },
        },
        {
          label: 'Export as PDF...',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => {
            if (mainWindow && mainWindow.webContents) {
              mainWindow.webContents.send('trigger-export-pdf');
            }
          },
        },
        ...(isMac ? [] : [
          { type: 'separator' },
          { role: 'quit' },
        ]),
      ],
    },
    // Edit menu (macOS standard)
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        {
          label: 'Find...',
          accelerator: 'CmdOrCtrl+F',
          click: () => {
            if (mainWindow && mainWindow.webContents) {
              mainWindow.webContents.send('trigger-search');
            }
          },
        },
      ],
    },
    // View menu
    {
      label: 'View',
      submenu: [
        {
          label: readerMenuHasSelection ? 'Read Selection' : 'Read from Here',
          accelerator: 'CmdOrCtrl+Alt+R',
          enabled: readerMenuAvailable,
          click: () => triggerReaderAction('read'),
        },
        {
          label: 'Explain…',
          accelerator: 'CmdOrCtrl+Alt+E',
          enabled: readerMenuAvailable,
          click: () => triggerReaderAction('explain'),
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }]),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    // Appearance menu
    {
      label: 'Appearance',
      submenu: [
        ...appIconController.menu(),
        {
          label: 'Load Custom CSS Theme...',
          click: () => loadCustomCss(),
        },
        {
          label: 'Clear Custom Theme',
          click: () => clearCustomCss(),
        },
        { type: 'separator' },
        {
          label: 'Theme',
          submenu: buildVisualThemeSubmenu(),
        },
      ],
    },
    // Window menu
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [
          { type: 'separator' },
          { role: 'front' },
        ] : [
          { role: 'close' },
        ]),
      ],
    },
    // Help menu — diagnostics live here so issues are reportable.
    {
      label: 'Help',
      submenu: [
        // The App Store build has no self-update path, so no update UI.
        ...(channelAllowsSelfUpdate(DISTRIBUTION_CHANNEL) ? [
          {
            label: 'Check for Updates...',
            click: () => checkForUpdatesManually(),
          },
          { type: 'separator' },
        ] : []),
        {
          label: 'Open Log File',
          click: () => {
            if (!logFilePath) {
              dialog.showMessageBox({
                type: 'info',
                message: 'No log file has been created yet.',
              });
              return;
            }
            // Ensure the file exists so the OS doesn't refuse to open it.
            try {
              if (!fs.existsSync(logFilePath)) {
                fs.writeFileSync(logFilePath, '');
              }
              // shell.openPath returns Promise<string>: '' on success, an
              // error message string on failure. Both arms need handling.
              shell.openPath(logFilePath)
                .then((result) => {
                  if (result) {
                    logError('Failed to open log file', new Error(result));
                  }
                })
                .catch((err) => {
                  logError('Failed to open log file', err);
                });
            } catch (err) {
              logError('Failed to open log file', err);
            }
          },
        },
        {
          label: 'Show Log File In Folder',
          click: () => {
            if (logFilePath && fs.existsSync(logFilePath)) {
              shell.showItemInFolder(logFilePath);
            }
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function rebuildMenu() {
  buildMenu();
}

// ===========================
// App Lifecycle
// ===========================
// Catch-all: surface any unhandled error in the main process so silent
// failures become visible (log + optional dialog once we have one).
process.on('uncaughtException', (err) => {
  logError('uncaughtException', err);
});
process.on('unhandledRejection', (reason) => {
  logError('unhandledRejection', reason);
});

// IIFE instead of `app.whenReady().then(...)` so we can await, catch, and
// surface startup errors. Previously a rejection anywhere in the startup
// chain (e.g. electron-store ESM import failure in a packaged build) was
// swallowed silently — which is exactly how recent files and session
// restore "never worked" in shipped DMGs.
(async () => {
  try {
    await app.whenReady();

    initLogFile();
    initStore();
    // Grants from a Finder cold start (open-file before ready) — persist now.
    fileAccess.flushPendingGrants();
    buildMenu();
    createWindow();
    initAutoUpdater();

    // Global shortcut: Cmd+Shift+M brings SpecDown to front and prompts open
    globalShortcut.register('CommandOrControl+Shift+M', () => {
      if (!mainWindow) {
        createWindow();
      } else {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
        showOpenDialog();
      }
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  } catch (err) {
    logError('Startup failed', err);
    try {
      dialog.showErrorBox(
        'SpecDown failed to start',
        String(err && err.message ? err.message : err)
      );
    } catch {
      // Dialog may not be available yet — the log line above is our fallback.
    }
  }
})();

app.on('will-quit', () => {
  for (const contents of pageReaders.keys()) disposePageReader(contents);
  annotationIdentityRegistry?.close();
  annotationIdentityRegistry = null;
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// macOS: handle files opened via Finder (double-click, drag-to-dock, Open With)
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  // Finder/Dock opens are user grants in the sandbox: persist them.
  fileAccess.noteUserIntent(filePath, 'file');
  if (mainWindow && viewerReadyWindow === mainWindow && isViewerNotLoading(mainWindow)) {
    openFileByPath(filePath);
  } else {
    // Window not ready yet — queue the file
    pendingFilePaths.push(filePath);
  }
});

// Export for testing
module.exports = {
  isValidMarkdownFile,
  armManualUpdateCheck,
  showManualUpdateCheckError,
  readMarkdownFile,
  buildFileMetadata,
  resolveOwnerName,
  buildMenu,
  watchFile,
  unwatchFile,
  watchers,
  scanWorkspace,
  openRelativeFromFile,
  isInsideAnyWorkspace,
  workspaceRoots,
  openWorkspace,
  resetWorkspaceContext,
  showOpenFolderDialog,
  isSignedUpdatePlatform,
  initAutoUpdater,
  DISTRIBUTION_CHANNEL,
  APP_INDEX_URL,
  getViewerArguments,
  directViewerChannel,
  isAppPageUrl,
  routeNavigation,
  isTrustedIpcSender,
  fileAccess,
  pollWatchers,
  requestGrantAccess,
  isValidPrintPayload,
  pdfDefaultName,
  loadPrintableWindow,
  exportPdfFromHtml,
  VALID_EXTENSIONS,
  MAX_DOCUMENT_BYTES,
  MAX_FILE_WATCHERS,
  htmlDocumentsEnabledMain,
  applyVisualThemeCatalog,
  DEFAULT_VISUAL_THEME_CATALOG,
};

// Saving uses the same trusted-page and selected-file capability boundaries as opening.
handleTrustedIpc('save-markdown', async (_event, request) => {
  if (!request || typeof request.content !== 'string' || typeof request.expected !== 'string' ||
      Buffer.byteLength(request.content) > MAX_DOCUMENT_BYTES || Buffer.byteLength(request.expected) > MAX_DOCUMENT_BYTES) return {status:'error', message:'Markdown must be 8 MiB or smaller.'};
  try {
    if (!request.copy && request.filePath) {
      if (!isValidMarkdownFile(request.filePath)) return {status:'error'};
      const access = fileAccess.withAccess(request.filePath, resolved => saveExistingMarkdown(resolved, request.content, request.expected, fs, masNative));
      return access.ok ? access.value : {status:'error',message:'Source access unavailable. Reopen the file or use Save As. Draft retained.'};
    }
    const result = await dialog.showSaveDialog(mainWindow, {
      title:'Save Markdown copy', defaultPath:path.basename(typeof request.filename === 'string' ? request.filename : 'Document.md'),
      filters:[{name:'Markdown', extensions:['md','markdown']}], securityScopedBookmarks:IS_MAS,
      properties:['showOverwriteConfirmation','createDirectory'],
    });
    if (result.canceled || !result.filePath) return {status:'canceled'};
    if (!isValidMarkdownFile(result.filePath)) return {status:'error',message:'Choose a .md or .markdown filename.'};
    if (request.filePath && path.resolve(request.filePath) === path.resolve(result.filePath)) return {status:'error',message:'Save As needs a different destination. Use Save to update the original.'};
    // Only this fresh OS save-panel result authorizes creation/overwrite.
    if (request.filePath) {
      const original = fileAccess.withAccess(request.filePath, resolved => fs.realpathSync(resolved));
      if (original.ok && fs.existsSync(result.filePath) && fs.realpathSync(result.filePath) === original.value) return {status:'error',message:'Choose a different file for Save As.'};
    }
    const written = saveMarkdownCopy(result.filePath,request.content, fs, masNative);
    if (written.status !== 'saved') return written;
    fileAccess.noteUserIntent(result.filePath,'file',result.bookmark);
    const read = fileAccess.withAccess(result.filePath, readMarkdownFile);
    if (!read.ok) return {status:'saved',copied:true,filename:path.basename(result.filePath)};
    fileResourcePolicy.noteDocument(result.filePath);
    addRecentFile(result.filePath);
    return {status:'saved',filePath:result.filePath,filename:read.value.filename, sourceMeta:read.value.annotationSource ? {annotationSource:read.value.annotationSource} : null};
  } catch { return {status:'error',message:'Save failed. Check destination access and available storage, then Retry or Save As. Draft retained.'}; }
});
onTrustedIpc('editor-close-approved', () => { editorCloseApproved = true; mainWindow?.close(); });
