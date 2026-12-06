const { loadHTML, loadApp } = require('../helpers/loadApp');

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const rail = () => document.getElementById('explain-rail');
const button = (label, container = rail()) =>
  [...container.querySelectorAll('button')].find(
    (node) => (node.getAttribute('aria-label') || node.textContent) === label
  );
const sendQuestion = (text) => {
  const input = document.getElementById('explain-question');
  input.value = text;
  input.dispatchEvent(new Event('input'));
  input.form.dispatchEvent(new Event('submit', { cancelable: true }));
};

describe('Explain rail', () => {
  let reader, range, toggle;
  const originalMatch = window.matchMedia;
  let compact;
  beforeEach(() => {
    localStorage.setItem('visualTheme', 'default');
    loadHTML(document);
    loadApp(document);
    state.activeTabId = 1;
    reader = document.getElementById('markdown-content');
    document.getElementById('content-area').style.display = 'flex';
    reader.innerHTML =
      '<h2>Retries</h2><p>A client <em>retries twice</em> after timeout.</p><h2>Permissions</h2><p>Permission errors are final.</p>';
    range = document.createRange();
    range.selectNodeContents(reader.querySelector('em'));
    toggle = document.getElementById('overflow-toggle');
    toggle.focus();
    compact = false;
    window.matchMedia = jest.fn(() => ({
      get matches() {
        return compact;
      },
      addEventListener() {},
      removeEventListener() {},
    }));
    global.explainAvailable = jest.fn(async () => true);
    global.explainUnavailableReason = jest.fn(() => '');
    global.askExplain = jest.fn(async ({ excerpts }) => ({
      text: 'It retries <twice>.',
      sourceIds: [excerpts[0].id],
    }));
    global.readAloudListen = jest.fn();
    global.readAloudWalkthrough = jest.fn();
    global.copyToClipboard = jest.fn(async () => {});
  });
  afterEach(() => {
    resetExplainRail();
    if (originalMatch) window.matchMedia = originalMatch;
    else delete window.matchMedia;
  });

  it('keeps the selected passage, citations, prior turns and answer narration together', async () => {
    global.fetch.mockClear();
    openExplainRail(range);
    await settle();
    const first = askExplain.mock.calls[0][0];
    expect(first.excerpts).toEqual([
      { id: expect.any(String), text: 'retries twice' },
    ]);
    expect(rail().textContent).toContain('It retries <twice>.');
    expect(rail().querySelector('twice')).toBeNull();
    const pill = rail().querySelector('.sd-cite');
    expect(pill.getAttribute('aria-label')).toMatch(/^Source 1: /);
    const sources = button('Document sources · 1');
    sources.click();
    const card = rail().querySelector('.sd-source');
    expect(card.textContent).toContain('retries twice');
    expect(card.closest('[hidden]')).toBeNull();
    card.click();
    button('Copy').click();
    expect(copyToClipboard).toHaveBeenCalledWith('It retries <twice>.');
    expect(window.getSelection().toString()).toBe('retries twice');
    expect(readAloudListen).not.toHaveBeenCalled();
    expect(rail().textContent).not.toMatch(
      /Find web sources|Search Wikipedia/i
    );
    button('Listen').click();
    expect(readAloudListen).toHaveBeenCalledTimes(1);
    expect(readAloudListen).toHaveBeenCalledWith('It retries <twice>.');
    sendQuestion('Does that apply to permission errors?');
    sendQuestion('Duplicate');
    await settle();
    expect(askExplain).toHaveBeenCalledTimes(2);
    const followup = askExplain.mock.calls[1][0];
    expect(followup.history).toEqual([
      {
        role: 'assistant',
        text: 'It retries <twice>.',
        sourceIds: [first.excerpts[0].id],
      },
    ]);
    expect(followup.excerpts).toEqual(first.excerpts);
    expect(fetch).not.toHaveBeenCalled();
    expect(readAloudListen).toHaveBeenCalledTimes(1);
    expect(rail().querySelectorAll('.explain-turn')).toHaveLength(2);
    document.querySelector('.sd-rail-close').click();
    expect(document.activeElement).toBe(toggle);
    openExplainRail(range);
    await settle();
    expect(rail().textContent).toContain(followup.question);
    expect(askExplain).toHaveBeenCalledTimes(2);
  });

  it('sends the badge order actually displayed, and keeps a failed question without inventing evidence', async () => {
    reader.innerHTML =
      '<h2>Approvals</h2><p>The captain approves the release plan.</p><p>The lead approves the checklist.</p>';
    askExplain.mockImplementationOnce(async ({ excerpts }) => ({
      text: 'Two people approve documents.',
      sourceIds: [excerpts[2].id, excerpts[1].id],
    }));
    openExplainRail();
    await settle();
    const initial = askExplain.mock.calls[0][0];
    const ordered = [initial.excerpts[2].id, initial.excerpts[1].id];
    expect(
      [...rail().querySelectorAll('.explain-quote')].map((e) => e.textContent)
    ).toEqual([initial.excerpts[2].text, initial.excerpts[1].text]);
    askExplain.mockRejectedValueOnce(new Error('private provider details'));
    sendQuestion('What did the second source say?');
    await settle();
    expect(askExplain.mock.lastCall[0]).toMatchObject({
      question: 'What did the second source say?',
      history: [
        {
          role: 'assistant',
          text: 'Two people approve documents.',
          sourceIds: ordered,
        },
      ],
    });
    sendQuestion('What should I clarify?');
    await settle();
    expect(askExplain.mock.lastCall[0].history).toEqual([
      {
        role: 'assistant',
        text: 'Two people approve documents.',
        sourceIds: ordered,
      },
      { role: 'user', text: 'What did the second source say?' },
      {
        role: 'assistant',
        text: 'The on-device explanation could not be completed. Try again.',
      },
    ]);
  });

  it('sends only the six most recent entries and caps history text at the provider limit', async () => {
    global.askExplain.mockImplementation(async ({ excerpts }) => ({
      text: 'a'.repeat(1200),
      sourceIds: [excerpts[0].id],
    }));
    openExplainRail(range);
    await settle();
    for (let index = 1; index <= 4; index++) {
      sendQuestion('Question ' + index);
      await settle();
    }
    const history = askExplain.mock.lastCall[0].history;
    expect(history.map(({ role }) => role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
    expect(history[0].text).toBe('Question 1');
    expect(history.every(({ text }) => text.length <= 1000)).toBe(true);
  });

  it('requires explicit scope expansion, cancels the previous turn and ignores stale replies after reset', async () => {
    const replies = [];
    global.askExplain.mockImplementation(
      () => new Promise((resolve) => replies.push(resolve))
    );
    openExplainRail(range);
    await settle();
    const picker = rail().querySelector('select');
    picker.selectedIndex = [...picker.options].findIndex(
      (option) => option.text === 'Whole document'
    );
    picker.dispatchEvent(new Event('change'));
    const [[first, firstSignal], [whole, wholeSignal]] = askExplain.mock.calls;
    expect(firstSignal.aborted).toBe(true);
    expect(whole.history).toEqual([]);
    expect(whole.excerpts.map((e) => e.text).join(' ')).toContain(
      'Permission errors are final.'
    );
    replies[0]({
      text: 'Late selection answer',
      sourceIds: [first.excerpts[0].id],
    });
    await settle();
    expect(rail().textContent).not.toContain('Late selection answer');
    resetExplainRail();
    expect(wholeSignal.aborted).toBe(true);
    replies[1]({ text: 'Late full answer', sourceIds: [whole.excerpts[0].id] });
    openExplainRail(range);
    await settle();
    expect(rail().textContent).not.toContain('Late full answer');
    expect(askExplain.mock.calls[2][0].history).toEqual([]);
  });

  it('supports Stop and Retry and withholds uncited or mismatched answers', async () => {
    let finish;
    global.askExplain
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      )
      .mockResolvedValueOnce({
        text: 'Wrong source',
        sourceIds: ['unrecognized'],
      })
      .mockResolvedValueOnce({ text: 'Made-up retry', sourceIds: [] });
    openExplainRail(range);
    await settle();
    button('Stop').focus();
    button('Stop').click();
    expect(askExplain.mock.calls[0][1].aborted).toBe(true);
    expect(document.activeElement).toBe(button('Retry'));
    finish({
      text: 'Outdated answer',
      sourceIds: [askExplain.mock.calls[0][0].excerpts[0].id],
    });
    await settle();
    button('Retry').click();
    await settle();
    expect(rail().textContent).not.toMatch(/Wrong source|Outdated answer/);
    expect(rail().textContent).toContain('couldn’t be matched to the document');
    expect(button('Listen')).toBeUndefined();
    button('Retry').click();
    await settle();
    expect(rail().textContent).not.toContain('Made-up retry');
    expect(rail().textContent).toContain('does not provide enough information');
    expect(button('Use whole document')).toBeUndefined();
    askExplain.mockResolvedValueOnce({ text: 'Unknown', sourceIds: [] });
    button('Use section: Retries').click();
    await settle();
    expect(rail().querySelector('.sd-thread-divider').textContent).toBe(
      'New thread · Section'
    );
    expect(button('Use whole document')).toBeDefined();
    expect(askExplain.mock.lastCall[0].history).toEqual([]);
  });

  it('displays a named subject miss without presenting a citation or retry', async () => {
    openExplainRail(range);
    await settle();
    askExplain.mockResolvedValueOnce({
      text: 'The selected passages do not mention “Zephyr”.',
      sourceIds: [],
      missingSubject: 'Zephyr',
    });
    sendQuestion('What is Zephyr?');
    await settle();
    const last = rail().querySelector('.explain-turn:last-child');
    expect(last.querySelector('.explain-answer').textContent).toMatch(
      /do not mention “Zephyr”/
    );
    expect(last.querySelector('.explain-citation,.explain-retry')).toBeNull();
  });

  it('shows the citation failure, hides unexpected error details and retries the same source', async () => {
    const citationError =
      'The explanation could not be verified against the selected sources. Try again.';
    askExplain
      .mockRejectedValueOnce(new Error(citationError))
      .mockRejectedValueOnce(new Error('Private document contents'));
    openExplainRail(range);
    await settle();
    const status = () =>
      rail().querySelector('.explain-response .sd-turn-status');
    expect(status().textContent).toBe(citationError);
    button('Retry').click();
    await settle();
    expect(status().textContent).toBe(
      'The on-device explanation could not be completed. Try again.'
    );
    expect(rail().textContent).not.toContain('Private document contents');
    button('Retry').click();
    await settle();
    expect(askExplain.mock.lastCall[0]).toEqual(askExplain.mock.calls[0][0]);
    expect(rail().querySelector('.sd-cite')).not.toBeNull();
  });

  it('returns from a compact citation and restores selection, scroll and focus on Escape', async () => {
    compact = true;
    reader.scrollTop = 57;
    openExplainRail(range);
    await settle();
    expect(rail().closest('.sd-rail').getAttribute('aria-modal')).toBe('true');
    expect(reader.closest('[inert]')).not.toBeNull();
    const citation = rail().querySelector('.sd-cite');
    citation.click();
    expect(reader.closest('[inert]')).toBeNull();
    expect(activeSideRailTab()).toBeNull();
    expect(document.activeElement.getAttribute('aria-label')).toBe(
      'Back to answer'
    );
    document.activeElement.click();
    expect(document.activeElement).toBe(citation);
    window.getSelection().removeAllRanges();
    reader.scrollTop = 100;
    citation.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
    );
    expect(window.getSelection().toString()).toBe('retries twice');
    expect(reader.scrollTop).toBe(57);
    expect(document.activeElement).toBe(toggle);
  });

  it('discards an interrupted answer on a same-file edit and retries from current source', async () => {
    let finish;
    global.askExplain.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    openExplainRail(null);
    await settle();
    const [first, signal] = askExplain.mock.lastCall;
    invalidateDocumentContext();
    reader.querySelector('p').textContent = 'Revised policy';
    expect(signal.aborted).toBe(true);
    finish({ text: 'Obsolete answer', sourceIds: [first.excerpts[0].id] });
    await settle();
    expect(rail().textContent).not.toContain('Obsolete answer');
    expect(rail().textContent).toContain('it was discarded');
    button('Ask again').click();
    await settle();
    expect(askExplain.mock.lastCall[0].excerpts.map((e) => e.text)).toContain(
      'Revised policy'
    );
    global.askExplain.mockImplementationOnce(() => new Promise(() => {}));
    sendQuestion('Private question');
    state.activeTabId = 2;
    invalidateDocumentContext();
    expect(activeSideRailTab()).toBeNull();
    expect(rail().textContent).toBe('');
  });

  it('lets the reader confirm a replacement source when an edit removes their selection', async () => {
    global.askExplain.mockImplementationOnce(() => new Promise(() => {}));
    openExplainRail(range);
    await settle();
    invalidateDocumentContext();
    reader.innerHTML = '<h2>Changed</h2><p>A different policy.</p>';
    button('Ask again').click();
    await settle();
    expect(askExplain).toHaveBeenCalledTimes(1);
    const field = rail().querySelector('textarea');
    expect(field.value).toBe('Explain this source in plain language.');
    expect(rail().querySelector('select').selectedOptions[0].text).toContain(
      'Changed'
    );
    sendQuestion(field.value);
    await settle();
    expect(askExplain.mock.lastCall[0].excerpts.map((e) => e.text)).toContain(
      'A different policy.'
    );
  });

  it('starts a blank conversation on the chosen source and ignores the previous pending answer', async () => {
    openExplainRail(range);
    await settle();
    const picker = rail().querySelector('select');
    picker.selectedIndex = [...picker.options].findIndex(
      (option) => option.text === 'Whole document'
    );
    picker.dispatchEvent(new Event('change'));
    await settle();
    const sameSource = picker.value;
    const { excerpts } = askExplain.mock.lastCall[0];
    button('Document sources · 1').click();
    rail().querySelector('.sd-cite').click();
    let finish;
    askExplain.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    sendQuestion('Previous question');
    const signal = askExplain.mock.lastCall[1];
    const input = rail().querySelector('textarea');
    input.value = 'Unsent draft';
    const start = button('New conversation');
    expect(start.textContent).toBe('+');
    expect(start.title).toBe('New conversation');
    expect(start.closest('.sd-scope-controls')).not.toBeNull();
    start.click();
    expect(signal.aborted).toBe(true);
    expect(activeSideRailTab()).toBe('explain');
    expect(picker.value).toBe(sameSource);
    expect(
      rail().querySelector('.explain-conversation').childElementCount
    ).toBe(0);
    expect(rail().textContent).not.toContain('Previous question');
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-label')).toBe('Ask a question');
    expect(rail().querySelector('[aria-label="Send"]').disabled).toBe(true);
    expect(rail().querySelector('[role="status"]').textContent).toBe(
      'New conversation started.'
    );

    finish({ text: 'Discarded reply', sourceIds: [excerpts[0].id] });
    await settle();
    expect(rail().textContent).not.toContain('Discarded reply');
    expect(askExplain).toHaveBeenCalledTimes(3);
    sendQuestion('Fresh question');
    await settle();
    expect(askExplain.mock.lastCall[0]).toEqual(
      expect.objectContaining({
        question: 'Fresh question',
        excerpts,
        history: [],
      })
    );
    expect(rail().querySelectorAll('.explain-turn')).toHaveLength(1);
    expect(input.getAttribute('aria-label')).toBe('Ask a follow-up');
  });

  it('keeps a draft and scoped conversation when switching between Notes and Explain', async () => {
    openSideRail('notes');
    openSideRail('explain');
    await settle();
    const field = rail().querySelector('textarea');
    field.value = 'A draft';
    openSideRail('notes');
    openSideRail('explain');
    expect(rail().querySelector('textarea')).toBe(field);
    expect(field.value).toBe('A draft');
    expect(askExplain).toHaveBeenCalledTimes(1);
    expect(rail().querySelector('.sd-composer-note').textContent).toMatch(
      /^Answers on this .+ · Document only\.$/
    );
  });

  it('keeps source steps, listening and fallback available without a model', async () => {
    global.explainAvailable.mockResolvedValue(false);
    global.explainUnavailableReason.mockReturnValue(
      'Apple Intelligence is turned off.'
    );
    reader.innerHTML =
      '<pre><code class="language-mermaid">sequenceDiagram\n    C-&gt;&gt;A: Submit job\n    A--&gt;&gt;C: Accepted</code></pre>';
    openExplainRail(null, reader.querySelector('pre'));
    await settle();
    expect(rail().textContent).toContain('Apple Intelligence is turned off.');
    expect(rail().querySelector('form').hidden).toBe(true);
    const steps = [...rail().querySelectorAll('ol button')];
    expect(steps).toHaveLength(2);
    expect(steps[1].textContent).toContain('Accepted');
    document.dispatchEvent(
      new CustomEvent('specdown-walkthrough-step', { detail: { index: 1 } })
    );
    expect(steps[1].getAttribute('aria-current')).toBe('step');
    document.dispatchEvent(
      new CustomEvent('specdown-walkthrough-step', { detail: { index: null } })
    );
    expect(steps[1].hasAttribute('aria-current')).toBe(false);
    steps[1].click();
    expect(window.getSelection().toString()).toContain('Accepted');
    button('Listen to walkthrough').click();
    expect(readAloudWalkthrough).toHaveBeenCalledWith(
      expect.arrayContaining([expect.stringContaining('Accepted')]),
      expect.stringContaining('Diagram')
    );
    button('New conversation').click();
    expect(rail().querySelector('select')).toBe(document.activeElement);
    expect(rail().querySelectorAll('ol button')).toHaveLength(2);
    expect(rail().querySelector('[aria-current]')).toBeNull();
    expect(askExplain).not.toHaveBeenCalled();
  });
});
