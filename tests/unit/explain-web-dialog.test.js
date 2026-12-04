const { loadHTML, loadApp } = require('../helpers/loadApp');

const settleWebDialog = () => new Promise((resolve) => setTimeout(resolve, 0));
const findWebButton = (label, root = document) =>
  [...root.querySelectorAll('button')].find(
    (button) => button.textContent === label
  );
const setWebField = (field, value) => {
  field.value = value;
  field.dispatchEvent(new Event('input'));
};
const wikiResult = {
  id: 'wiki-900',
  title: 'Lunar eclipse',
  publisher: 'Wikipedia',
  url: 'https://en.wikipedia.org/w/index.php?oldid=900',
  text: 'Earth casts a shadow on the Moon.',
};

describe('Explain web sources', () => {
  let rail, scope;
  beforeEach(() => {
    loadHTML(document);
    loadApp(document);
    state.activeTabId = 1;
    document.getElementById('content-area').style.display = 'flex';
    document.getElementById('markdown-content').innerHTML =
      '<h2>Viewing schedule</h2><p>Our private club meets Friday.</p>';
    rail = document.getElementById('explain-rail');
    global.searchExplainWeb = jest.fn().mockResolvedValue([wikiResult]);
    global.readExplainWebPage = jest.fn().mockResolvedValue([]);
    global.explainAvailable = jest.fn().mockResolvedValue(true);
    global.askExplain = jest.fn(async ({ excerpts }) => ({
      text: 'The club meets Friday.',
      sourceIds: [excerpts[0].id],
    }));
  });
  afterEach(() => resetExplainRail());

  async function openReader() {
    openExplainRail(null);
    await settleWebDialog();
    scope = rail.querySelector('select');
  }

  function openWebDialog() {
    rail.querySelector('.explain-web-open').click();
    return document.querySelector('.explain-web-dialog');
  }

  it('requires an explicit request, and sends only the edited search text to Wikipedia', async () => {
    await openReader();
    setWebField(rail.querySelector('textarea'), 'Private follow-up question');
    let dialog = openWebDialog();
    let field = dialog.querySelector('input');
    expect(field.value).toBe('');
    expect(field.maxLength).toBe(240);
    expect(dialog.textContent).toContain('en.wikipedia.org');
    expect(dialog.textContent).toContain('IP address');
    expect(dialog.querySelector('a').hostname).toBe('foundation.wikimedia.org');
    setWebField(field, 'private discarded draft');
    dialog.querySelector('[aria-label="Close"]').click();
    expect(document.activeElement).toBe(
      rail.querySelector('.explain-web-open')
    );
    dialog = openWebDialog();
    field = dialog.querySelector('input');
    expect(field.value).toBe('');
    setWebField(field, 'lunar eclipse');
    expect(searchExplainWeb).not.toHaveBeenCalled();
    expect(readExplainWebPage).not.toHaveBeenCalled();
    findWebButton('Search Wikipedia', dialog).click();
    await settleWebDialog();
    expect(searchExplainWeb).toHaveBeenCalledTimes(1);
    expect(searchExplainWeb.mock.calls[0]).toEqual([
      'lunar eclipse',
      { signal: expect.any(AbortSignal) },
    ]);
    expect(dialog.textContent).toContain(wikiResult.text);
    expect(dialog.querySelector('.explain-web-results a').href).toBe(
      wikiResult.url
    );
    expect(
      dialog.querySelector('a[href*="creativecommons.org"]').parentElement
        .hidden
    ).toBe(false);
    const checkbox = dialog.querySelector('input[type=checkbox]');
    expect(checkbox.checked).toBe(false);
    checkbox.click();
    dialog.querySelector('[aria-label="Close"]').click();
    expect(rail.querySelector('.explain-web-open').textContent).toContain('1');
    expect(rail.querySelector('textarea').value).toBe(
      'Private follow-up question'
    );

    askExplain.mockImplementationOnce(async ({ excerpts }) => ({
      text: 'Document (Source 1)\nThe club meets Friday.\n\nWeb (Source 2)\nEarth casts a shadow.',
      sourceIds: [excerpts[0].id, excerpts.find((e) => e.kind === 'web').id],
    }));
    rail
      .querySelector('form')
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await settleWebDialog();
    expect(searchExplainWeb).toHaveBeenCalledTimes(1);
    expect(askExplain.mock.lastCall[0].excerpts).toContainEqual({
      id: expect.any(String),
      kind: 'web',
      publisherLabel: wikiResult.publisher,
      text: wikiResult.text,
    });
    const answer = rail.querySelector('.explain-turn:last-child');
    expect(findWebButton('Document and web sources · 2', answer)).toBeDefined();
    expect(answer.querySelector('.explain-answer').textContent).toContain(
      'Document (Source 1)\nThe club meets Friday.\n\nWeb (Source 2)\nEarth casts a shadow.'
    );
    expect(
      answer.querySelector('.sd-cite').getAttribute('aria-label')
    ).toContain('Document');
    expect(
      answer.querySelector('a.sd-cite').getAttribute('aria-label')
    ).toContain('Web · Wikipedia');
    expect(answer.querySelector('a.sd-cite').href).toBe(wikiResult.url);
    expect(answer.querySelector('.explain-web-citation').textContent).toContain(
      wikiResult.text
    );
    findWebButton('New conversation', rail).click();
    expect(rail.querySelector('.explain-web-open').textContent).toBe(
      'Find web sources…'
    );
    expect(
      openWebDialog().querySelectorAll('.explain-web-results li')
    ).toHaveLength(0);
    expect(searchExplainWeb).toHaveBeenCalledTimes(1);
  });

  it('labels pending evidence and each finished answer independently of later source changes', async () => {
    await openReader();
    const original = rail.querySelector('.explain-turn');
    expect(findWebButton('Document sources · 1', original)).toBeDefined();
    const dialog = openWebDialog();
    setWebField(dialog.querySelector('input'), 'lunar eclipse');
    findWebButton('Search Wikipedia', dialog).click();
    await settleWebDialog();
    const checkbox = dialog.querySelector('input[type=checkbox]');
    checkbox.click();
    dialog.querySelector('[aria-label="Close"]').click();
    expect(rail.querySelector('.sd-composer-note').textContent).toContain(
      '1 web passage selected.'
    );
    let finish;
    askExplain.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const field = rail.querySelector('textarea');
    setWebField(field, 'When does the club meet?');
    field.form.dispatchEvent(new Event('submit', { cancelable: true }));
    const second = rail.querySelector('.explain-turn:last-child');
    expect(second.textContent).toContain('Writing with 1 web passage…');
    const docId = askExplain.mock.lastCall[0].excerpts[0].id;
    finish({ text: 'The club meets Friday.', sourceIds: [docId] });
    await settleWebDialog();
    expect(findWebButton('Document sources · 1', second)).toBeDefined();
    expect(second.textContent).toContain('No web passage was cited.');

    askExplain.mockImplementationOnce(async ({ excerpts }) => ({
      text: wikiResult.text,
      sourceIds: [excerpts.find((e) => e.kind === 'web').id],
    }));
    setWebField(field, 'What makes an eclipse?');
    field.form.dispatchEvent(new Event('submit', { cancelable: true }));
    await settleWebDialog();
    const third = rail.querySelector('.explain-turn:last-child');
    const changed = openWebDialog();
    changed.querySelector('input[type=checkbox]').click();
    changed.querySelector('[aria-label="Close"]').click();
    expect(rail.querySelector('.sd-composer-note').textContent).toContain(
      'Document only.'
    );
    expect(findWebButton('Web sources · 1', third)).toBeDefined();
    expect(findWebButton('Document sources · 1', original)).toBeDefined();
    expect(searchExplainWeb).toHaveBeenCalledTimes(1);
  });

  it('reads a supplied HTTPS address on explicit confirmation and exposes linked passages without a model', async () => {
    explainAvailable.mockResolvedValue(false);
    await openReader();
    const dialog = openWebDialog();
    const mode = dialog.querySelector('select');
    mode.value = 'page';
    mode.dispatchEvent(new Event('change'));
    const field = dialog.querySelector('input');
    setWebField(field, 'http://localhost/a');
    expect(findWebButton('Read page', dialog).disabled).toBe(true);
    const url = 'https://observatory.example.org/field-guide';
    setWebField(field, url);
    expect(dialog.textContent).toContain('observatory.example.org');
    expect(readExplainWebPage).not.toHaveBeenCalled();
    readExplainWebPage.mockResolvedValue([
      {
        id: 'one',
        title: 'Field Guide',
        publisher: 'Observatory',
        url,
        text: 'Observe after dark.',
      },
    ]);
    findWebButton('Read page', dialog).click();
    await settleWebDialog();
    expect(readExplainWebPage).toHaveBeenCalledWith(url, {
      signal: expect.any(AbortSignal),
      question: '',
    });
    expect(dialog.textContent).toContain('Observe after dark.');
    expect(dialog.querySelector('.explain-web-results a').href).toBe(url);
    expect(dialog.querySelector('input[type=checkbox]')).toBeNull();
    expect(askExplain).not.toHaveBeenCalled();
    expect(searchExplainWeb).not.toHaveBeenCalled();
  });

  it.each(['edit', 'switch to Wikipedia'])(
    'clears only unchecked page results on %s without a new request',
    async (action) => {
      await openReader();
      const dialog = openWebDialog();
      const mode = dialog.querySelector('select');
      mode.value = 'page';
      mode.dispatchEvent(new Event('change'));
      const field = dialog.querySelector('input');
      const url = 'https://observatory.example.org/field-guide';
      setWebField(field, url);
      readExplainWebPage.mockResolvedValue(
        ['Keep this passage.', 'Old unchecked result.'].map((text) => ({
          title: 'Field guide',
          publisher: 'Observatory',
          url,
          text,
        }))
      );
      findWebButton('Read page', dialog).click();
      await settleWebDialog();
      dialog.querySelector('input[type=checkbox]').click();
      const list = dialog.querySelector('.explain-web-results');
      expect(list.textContent).toContain('Old unchecked result.');

      if (action === 'edit') setWebField(field, url + '/next');
      else {
        mode.value = 'wiki';
        mode.dispatchEvent(new Event('change'));
        expect(list.textContent).not.toContain('Old unchecked result.');
        setWebField(field, 'new search');
      }
      expect(list.textContent).not.toContain('Old unchecked result.');
      expect(list.textContent).toContain('Keep this passage.');
      expect(list.querySelectorAll('li')).toHaveLength(1);
      expect(list.querySelector('input[type=checkbox]').checked).toBe(true);
      expect(searchExplainWeb).not.toHaveBeenCalled();
      expect(readExplainWebPage).toHaveBeenCalledTimes(1);
    }
  );

  it('keeps checked passages across searches and limits on-device answers to three choices', async () => {
    await openReader();
    const dialog = openWebDialog();
    const field = dialog.querySelector('input');
    searchExplainWeb.mockResolvedValueOnce(
      [1, 2, 3].map((i) => ({
        ...wikiResult,
        text: 'Passage ' + i,
      }))
    );
    setWebField(field, 'eclipse');
    findWebButton('Search Wikipedia', dialog).click();
    await settleWebDialog();
    for (const box of dialog.querySelectorAll('input[type=checkbox]'))
      box.click();
    setWebField(field, 'Moon');
    findWebButton('Search Wikipedia', dialog).click();
    await settleWebDialog();
    const boxes = [...dialog.querySelectorAll('input[type=checkbox]')];
    expect(boxes.map((box) => box.checked)).toEqual([true, true, true, false]);
    expect(boxes[3].disabled).toBe(true);
    boxes[1].click();
    expect(boxes[3].disabled).toBe(false);
    boxes[3].click();
    expect(rail.querySelector('.explain-web-open').textContent).toContain('3');
    searchExplainWeb.mockRejectedValueOnce(new Error('network error'));
    setWebField(field, 'next search');
    findWebButton('Search Wikipedia', dialog).click();
    await settleWebDialog();
    expect(dialog.querySelector('[role=status]').textContent).toContain(
      'Wikipedia could not be reached'
    );
    expect(dialog.querySelectorAll('input:checked')).toHaveLength(3);
    expect(askExplain).toHaveBeenCalledTimes(1);
  });

  it('rebuilds retry evidence after deselection and ignores detached retries after reset', async () => {
    await openReader();
    let dialog = openWebDialog();
    setWebField(dialog.querySelector('input'), 'lunar eclipse');
    findWebButton('Search Wikipedia', dialog).click();
    await settleWebDialog();
    dialog.querySelector('input[type=checkbox]').click();
    dialog.querySelector('[aria-label="Close"]').click();
    askExplain.mockRejectedValueOnce(new Error('temporary model error'));
    setWebField(
      rail.querySelector('textarea'),
      'What time does the club meet?'
    );
    rail
      .querySelector('form')
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await settleWebDialog();
    expect(
      askExplain.mock.lastCall[0].excerpts.some((p) => p.kind === 'web')
    ).toBe(true);
    const response = rail.querySelector('.explain-turn:last-child');
    expect(response.textContent).toContain(
      '1 web passage supplied for this answer.'
    );
    dialog = openWebDialog();
    dialog.querySelector('input[type=checkbox]').click();
    dialog.querySelector('[aria-label="Close"]').click();
    askExplain.mockRejectedValueOnce(new Error('temporary model error'));
    findWebButton('Retry', rail).click();
    await settleWebDialog();
    expect(
      askExplain.mock.lastCall[0].excerpts.every((p) => p.kind !== 'web')
    ).toBe(true);
    expect(response.textContent).toContain('Document only.');
    const detached = findWebButton('Retry', rail);
    const calls = askExplain.mock.calls.length;
    findWebButton('New conversation', rail).click();
    detached.click();
    await settleWebDialog();
    expect(askExplain).toHaveBeenCalledTimes(calls);
    expect(searchExplainWeb).toHaveBeenCalledTimes(1);
  });

  it.each(['cancel', 'scope', 'reset', 'document'])(
    'discards a late retrieval after %s',
    async (action) => {
      await openReader();
      const dialog = openWebDialog();
      let finish;
      searchExplainWeb.mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      );
      setWebField(dialog.querySelector('input'), 'lunar eclipse');
      findWebButton('Search Wikipedia', dialog).click();
      const signal = searchExplainWeb.mock.calls[0][1].signal;
      if (action === 'cancel') findWebButton('Cancel request', dialog).click();
      if (action === 'scope') {
        scope.selectedIndex = scope.options.length - 1;
        scope.dispatchEvent(new Event('change'));
      }
      if (action === 'reset') findWebButton('New conversation', rail).click();
      if (action === 'document') invalidateDocumentContext();
      expect(signal.aborted).toBe(true);
      finish([wikiResult]);
      await settleWebDialog();
      expect(document.body.textContent).not.toContain(wikiResult.text);
      expect(searchExplainWeb).toHaveBeenCalledTimes(1);
    }
  );
});
