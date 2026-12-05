/**
 * Unit tests for the toolbar overflow menu — the "⋮" menu, visible at every
 * width, holding the complete document-action list (long-tail `.overflow-only`
 * actions like Comments/Notes/Print/Raw live only here, plus run-entries such
 * as "Reload from disk"). Button entries proxy to the real toolbar buttons.
 */

const { loadHTML, loadApp } = require('../helpers/loadApp');
require('../mocks/marked');
require('../mocks/mermaid');
require('../mocks/panzoom');
require('../mocks/highlightjs');

describe('Toolbar overflow menu', () => {
  beforeEach(() => {
    loadHTML(document);
    loadApp(document);
  });

  afterEach(() => {
    if (isOverflowMenuOpen()) closeOverflowMenu();
    if (isBookmarksOpen()) closeBookmarks();
  });

  it('keeps the app Bookmarks button while removing the document Bookmark shortcut', () => {
    expect(document.getElementById('bookmark-button')).toBeNull();
    expect(
      document.querySelector('.app-header #bookmarks-button')
    ).not.toBeNull();
  });

  it('bookmarks an opened document through More and recalls it from the app Bookmarks button', async () => {
    const content = '# Menu bookmark\n\nA document worth returning to.';
    createTab('menu-bookmark.md', content);
    document.getElementById('overflow-toggle').click();
    const bookmarkAction = [
      ...document.querySelectorAll('.overflow-menu-item'),
    ].find((item) => item.textContent === 'Bookmark this file');
    expect(bookmarkAction).toBeDefined();
    bookmarkAction.click();

    expect(isOverflowMenuOpen()).toBe(false);
    expect(getBookmarks()).toHaveLength(1);
    expect(getBookmarks()[0]).toMatchObject({
      title: 'menu-bookmark.md',
      filename: 'menu-bookmark.md',
      type: 'copy',
      content,
    });
    closeBookmarks();
    await closeTab(state.activeTabId);
    expect(state.tabs).toHaveLength(0);

    document.getElementById('bookmarks-button').click();
    expect(isBookmarksOpen()).toBe(true);
    const savedDocument = document.querySelector('.bookmark-open');
    expect(savedDocument.textContent).toBe('menu-bookmark.md');
    savedDocument.click();

    expect(state.tabs).toHaveLength(1);
    expect(state.tabs[0]).toMatchObject({
      filename: 'menu-bookmark.md',
      rawMarkdown: content,
    });
    expect(isBookmarksOpen()).toBe(false);
  });

  it('opens a menu of action items anchored in the toolbar', () => {
    openOverflowMenu();

    expect(isOverflowMenuOpen()).toBe(true);
    const menu = document.querySelector('.overflow-menu');
    expect(menu).not.toBeNull();
    expect(menu.getAttribute('role')).toBe('menu');

    const items = menu.querySelectorAll('.overflow-menu-item');
    expect(items.length).toBeGreaterThan(0);
    items.forEach((item) => expect(item.getAttribute('role')).toBe('menuitem'));

    // It lives inside the content-header actions container.
    expect(menu.closest('.content-header-actions')).not.toBeNull();
  });

  it('skips inline-hidden targets (e.g. Present with no diagrams)', () => {
    const present = document.getElementById('present-button');
    // Hidden by default (no diagrams) → not offered in the menu.
    expect(present.style.display).toBe('none');
    openOverflowMenu();
    let labels = Array.from(
      document.querySelectorAll('.overflow-menu-item')
    ).map((i) => i.textContent);
    expect(labels).not.toContain('Present diagrams');
    closeOverflowMenu();

    // Once visible (diagrams present), it appears.
    present.style.display = '';
    openOverflowMenu();
    labels = Array.from(document.querySelectorAll('.overflow-menu-item')).map(
      (i) => i.textContent
    );
    expect(labels).toContain('Present diagrams');
  });

  it('offers the long-tail overflow-only actions (Print, Raw) at any width', () => {
    openOverflowMenu();
    const labels = Array.from(
      document.querySelectorAll('.overflow-menu-item')
    ).map((i) => i.textContent);
    expect(labels).toContain('Print / Save as PDF');
    expect(labels).toContain('Toggle raw / preview');
  });

  it('offers "Show / hide HTML comments" only when the comments feature is active', () => {
    // comments-toggle is feature-gated via inline display (hidden by default).
    openOverflowMenu();
    let labels = Array.from(
      document.querySelectorAll('.overflow-menu-item')
    ).map((i) => i.textContent);
    expect(labels).not.toContain('Show / hide HTML comments');
    closeOverflowMenu();

    document.getElementById('comments-toggle').style.display = '';
    openOverflowMenu();
    labels = Array.from(document.querySelectorAll('.overflow-menu-item')).map(
      (i) => i.textContent
    );
    expect(labels).toContain('Show / hide HTML comments');
  });

  it('no longer lists the old Watch entry (state lives on the Live chip)', () => {
    openOverflowMenu();
    const labels = Array.from(
      document.querySelectorAll('.overflow-menu-item')
    ).map((i) => i.textContent);
    expect(labels).not.toContain('Watch file for changes');
  });

  it('does not offer "Reload from disk" without a desktop bridge', () => {
    openOverflowMenu();
    const labels = Array.from(
      document.querySelectorAll('.overflow-menu-item')
    ).map((i) => i.textContent);
    expect(labels).not.toContain('Reload from disk');
  });

  it('exposes a visible search affordance that opens the search bar', () => {
    const searchButton = document.getElementById('search-button');
    expect(searchButton).not.toBeNull();
    // Create a tab so search has content context (search bar element exists regardless).
    searchButton.dispatchEvent(new Event('click', { bubbles: true }));
    expect(document.getElementById('search-bar').style.display).not.toBe(
      'none'
    );
  });

  it('opens via the overflow toggle button and syncs aria-expanded', () => {
    const toggle = document.getElementById('overflow-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.dispatchEvent(new Event('click', { bubbles: true }));

    expect(isOverflowMenuOpen()).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('proxies a menu item to the real toolbar button and closes', () => {
    expect(state.splitViewActive).toBe(false);

    openOverflowMenu();
    const items = Array.from(document.querySelectorAll('.overflow-menu-item'));
    const splitItem = items.find((i) => /split/i.test(i.textContent));
    expect(splitItem).toBeTruthy();

    splitItem.dispatchEvent(new Event('click', { bubbles: true }));

    // Clicking the item should have triggered #split-toggle's handler.
    expect(state.splitViewActive).toBe(true);
    expect(isOverflowMenuOpen()).toBe(false);
  });

  it('closes and removes the menu', () => {
    openOverflowMenu();
    closeOverflowMenu();

    expect(isOverflowMenuOpen()).toBe(false);
    expect(document.querySelector('.overflow-menu')).toBeNull();
    expect(
      document.getElementById('overflow-toggle').getAttribute('aria-expanded')
    ).toBe('false');
  });

  it('toggles open/closed', () => {
    toggleOverflowMenu();
    expect(isOverflowMenuOpen()).toBe(true);
    toggleOverflowMenu();
    expect(isOverflowMenuOpen()).toBe(false);
  });

  it('closes on an outside click', () => {
    jest.useFakeTimers();
    try {
      openOverflowMenu();
      jest.advanceTimersByTime(1); // register the deferred outside-click listener
      document.body.dispatchEvent(new Event('click', { bubbles: true }));
      expect(isOverflowMenuOpen()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

// Separate top-level describe (per Copilot review on #185): the desktop
// variant sets window.specdown BEFORE its single loadApp(), so each test runs
// init() exactly once — re-evaling the app in-test would stack document-level
// listeners (keyboard, drag-drop) that loadHTML cannot clear.
describe('Toolbar overflow menu (desktop bridge)', () => {
  beforeEach(() => {
    localStorage.clear();
    window.specdown = {
      isDesktop: true,
      watchFile: jest.fn(),
      unwatchFile: jest.fn(),
      requestRefreshFile: jest.fn(),
      saveSession: jest.fn(),
      onFileOpened: jest.fn(),
      onCloseTab: jest.fn(),
      onFileChanged: jest.fn(),
      onTriggerPrint: jest.fn(),
      onTriggerSearch: jest.fn(),
      onApplyCustomCss: jest.fn(),
    };
    loadHTML(document);
    loadApp(document);
  });

  afterEach(() => {
    if (isOverflowMenuOpen()) closeOverflowMenu();
    delete window.specdown;
  });

  it('offers "Reload from disk" for a file-backed tab and triggers the shell refresh', () => {
    createTab('one.md', '# One', '/tmp/one.md');
    openOverflowMenu();
    const labels = Array.from(
      document.querySelectorAll('.overflow-menu-item')
    ).map((i) => i.textContent);
    expect(labels).toContain('Reload from disk');

    const item = Array.from(
      document.querySelectorAll('.overflow-menu-item')
    ).find((i) => i.textContent === 'Reload from disk');
    item.dispatchEvent(new Event('click', { bubbles: true }));
    expect(window.specdown.requestRefreshFile).toHaveBeenCalledWith(
      '/tmp/one.md'
    );
    expect(isOverflowMenuOpen()).toBe(false);
  });

  it('does not offer "Reload from disk" for tabs without a file path', () => {
    createTab('remote.md', '# Remote', null);
    openOverflowMenu();
    const labels = Array.from(
      document.querySelectorAll('.overflow-menu-item')
    ).map((i) => i.textContent);
    expect(labels).not.toContain('Reload from disk');
  });
});

describe('reader menu and shortcuts', () => {
  beforeEach(() => {
    loadHTML(document);
    loadApp(document);
    createTab('reading.md', '# Policy\n\nThe client retries twice.');
  });

  it('puts both reading actions first with hints and a separator', () => {
    openOverflowMenu();
    const items = [...document.querySelector('.overflow-menu').children];
    expect(
      items.slice(0, 2).map((item) => item.getAttribute('aria-label'))
    ).toEqual(['Read from here', 'Explain…']);
    expect(
      items
        .slice(0, 2)
        .map(
          (item) => item.querySelector('.overflow-menu-shortcut').textContent
        )
    ).toEqual([readerShortcutLabel('read'), readerShortcutLabel('explain')]);
    expect(items[2].getAttribute('role')).toBe('separator');
    closeOverflowMenu();
    const mobile = [
      ...document.querySelector('#ios-action-sheet .ios-sheet-actions')
        .children,
    ];
    expect(mobile.slice(0, 4).map((item) => item.id)).toEqual([
      'ios-read-aloud',
      'ios-reading-voice',
      'ios-explain',
      'ios-reading-divider',
    ]);
  });

  it('accepts physical shortcut keys and excludes AltGr or shifted keys', () => {
    const apple = readerShortcutLabel('read').startsWith('⌥');
    function event(overrides = {}) {
      return {
        altKey: true,
        metaKey: apple,
        ctrlKey: !apple,
        code: 'KeyE',
        key: '´',
        getModifierState: () => false,
        ...overrides,
      };
    }
    expect(readerShortcutAction(event())).toBe('explain');
    expect(readerShortcutAction(event({ code: 'KeyR' }))).toBe('read');
    expect(readerShortcutAction(event({ shiftKey: true }))).toBeNull();
    expect(
      readerShortcutAction(
        event({ getModifierState: (name) => name === 'AltGraph' })
      )
    ).toBeNull();
  });
});
