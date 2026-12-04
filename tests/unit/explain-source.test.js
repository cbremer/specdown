const { loadHTML, loadApp } = require('../helpers/loadApp');

const timeoutDiagram = `sequenceDiagram
    participant C as Client
    participant A as API
    actor W as Worker
    C->>A: Submit job
    A->>W: Run job
    alt Job completes
        W-->>A: Result
        A-->>C: Response
    else Worker times out
        A->>W: Cancel job
        A-->>C: Response
    end`;

let root;
function diagram(source, labels = []) {
  root.innerHTML =
    '<div class="diagram-container"><button>Expand</button><div class="diagram-wrapper"><svg></svg></div></div>';
  const svg = root.querySelector('svg');
  svg.setAttribute('data-mermaid-source', source);
  for (const label of labels) {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('class', 'messageText');
    text.textContent = label;
    svg.appendChild(text);
  }
  return root.querySelector('button');
}

beforeEach(() => {
  localStorage.setItem('visualTheme', 'default');
  loadHTML(document);
  loadApp(document);
  root = document.getElementById('markdown-content');
  window.getSelection().removeAllRanges();
});

test('source spans distinguish identical messages in different branches and retain actor aliases', () => {
  const steps = parseExplainSequence(timeoutDiagram);
  expect(
    steps.map((s) => [s.sender, s.recipient, s.message, s.branches])
  ).toEqual([
    ['Client', 'API', 'Submit job', []],
    ['API', 'Worker', 'Run job', []],
    ['Worker', 'API', 'Result', ['Job completes']],
    ['API', 'Client', 'Response', ['Job completes']],
    ['API', 'Worker', 'Cancel job', ['Worker times out']],
    ['API', 'Client', 'Response', ['Worker times out']],
  ]);
  expect(steps[3].start).toBeLessThan(steps[5].start);
  expect(steps[5].line).toBe(12);
  expect(timeoutDiagram.slice(steps[5].start, steps[5].end)).toBe(
    '        A-->>C: Response'
  );
});

test('a nested else retains its enclosing branch, then end restores unconditional delivery', () => {
  const steps = parseExplainSequence(
    'sequenceDiagram\nalt outer\nalt inner\nA->>B: Send\nelse other\nA->>B: Send\nend\nend\nA->>B: Send'
  );
  expect(steps.map((s) => s.branches)).toEqual([
    ['outer', 'inner'],
    ['outer', 'other'],
    [],
  ]);
});

test.each([
  'flowchart TD\nA-->B',
  'sequenceDiagram\nalt Timeout\nA->>B: Cancel',
  'sequenceDiagram\nelse Timeout\nA->>B: Cancel\nend',
  'sequenceDiagram\nloop Until ready\nA->>B: Retry\nend',
  'sequenceDiagram\nA->>B: First; B->>C: Second',
])(
  'unsupported Mermaid offers source instead of a misleading partial walkthrough',
  (source) => {
    const [scope] = captureExplainScopes(null, diagram(source));
    expect(scope.walkthrough).toBeUndefined();
    expect(scope.fallback).toMatch(/diagram source/i);
    expect(scope.excerpts.map((e) => e.text).join('')).toBe(source);
  }
);

test('only Mermaid flowchart lines carry diagram semantics into a model request', () => {
  const line = '    C -->|no| DB[(PostgreSQL)]';
  const [flowchart] = captureExplainScopes(null, diagram('graph TD\n' + line));
  const payload = prepareExplainEvidence(flowchart.excerpts, [], []).excerpts;
  expect(payload.find((item) => item.text === line)).toMatchObject({
    text: line,
    format: 'mermaid-flowchart',
  });
  root.replaceChildren(document.createElement('p'));
  root.firstChild.textContent = line;
  const [prose] = captureExplainScopes(null);
  expect(
    prepareExplainEvidence(prose.excerpts, [], []).excerpts[0].format
  ).toBeUndefined();
});

test('SVG citations match the label occurrence and preserve the reading DOM', () => {
  const button = diagram(timeoutDiagram, [
    'Submit job',
    'Run job',
    'Result',
    'Response',
    'Cancel job',
    'Response',
  ]);
  const before = root.innerHTML;
  const [scope] = captureExplainScopes(null, button);
  expect(scope.kind).toBe('diagram');
  expect(scope.walkthrough[5].sourceId).not.toBe(scope.walkthrough[3].sourceId);
  scope.walkthrough[5].reveal();
  expect(window.getSelection().getRangeAt(0).startContainer).toBe(
    root.querySelectorAll('.messageText')[5]
  );
  expect(root.querySelector('.citation-reveal')).toBe(
    root.querySelectorAll('.messageText')[5]
  );
  scope.walkthrough[3].reveal();
  expect(root.querySelectorAll('.citation-reveal')).toHaveLength(1);
  expect(root.querySelector('.citation-reveal')).toBe(
    root.querySelectorAll('.messageText')[3]
  );
  clearExplainMarks();
  expect(root.innerHTML).toBe(before);
});

test('a missing SVG mapping opens the original line with neighboring source and closes on invalidation', () => {
  const [scope] = captureExplainScopes(
    null,
    diagram(timeoutDiagram, ['Response'])
  );
  scope.walkthrough[5].reveal();
  const dialog = document.querySelector('.sd-modal');
  expect(dialog.querySelector('h2').textContent).toContain('Line 12');
  const mark = dialog.querySelector('mark');
  expect(mark.textContent.trim()).toBe('A-->>C: Response');
  expect(mark.previousSibling.textContent).toContain('else Worker times out');
  expect(mark.nextSibling.textContent).toBe('\n    end');
  invalidateDocumentContext();
  closeExplainSource();
  scope.walkthrough[3].reveal();
  expect(document.querySelector('.sd-modal')).toBeNull();
});

test('a cross-block selection preserves exact partial offsets and selected inline markup', () => {
  root.innerHTML =
    '<h2>Policy</h2><p>First <em>retry twice</em> here.</p><p>First <b>retry twice</b> here.</p><h2>Other</h2><p>Never include.</p>';
  const first = root.querySelector('em').firstChild;
  const second = root.querySelector('b').firstChild;
  const range = document.createRange();
  range.setStart(first, 2);
  range.setEnd(second, 4);
  const [selection, section, documentScope] = captureExplainScopes(range);
  expect(selection.label).toBe('Selection · Policy');
  expect(selection.excerpts.map((e) => e.text)).toEqual([
    'try twice here.',
    'First retr',
  ]);
  expect(section.excerpts.map((e) => e.text)).toEqual([
    'Policy',
    'First retry twice here.',
    'First retry twice here.',
  ]);
  expect(documentScope.excerpts.at(-1).text).toBe('Never include.');
  selection.excerpts[1].reveal();
  expect(window.getSelection().toString()).toBe('First retr');
  expect(window.getSelection().getRangeAt(0).endContainer).toBe(second);
  expect(window.getSelection().getRangeAt(0).endOffset).toBe(4);
  expect(captureExplainScopes(range)[0].excerpts[0].id).toBe(
    selection.excerpts[0].id
  );
  range.setStart(first, 3);
  expect(captureExplainScopes(range)[0].excerpts[0].id).not.toBe(
    selection.excerpts[0].id
  );
});

test('the containing section includes lower rank headings and excludes control labels', () => {
  root.innerHTML =
    '<h1>Top</h1><h2>Outer<span class="annotation-badge">1</span></h2><pre><code>a\n<span>b</span> = c</code><button class="code-copy-btn">Copy</button></pre><h3>Inner</h3><p>Child.</p><h2>Next</h2>';
  const [code, section, whole] = captureExplainScopes(
    null,
    root.querySelector('button')
  );
  expect(code.excerpts.map((e) => e.text)).toEqual(['a\n', 'b = c']);
  code.excerpts[1].reveal();
  expect(window.getSelection().getRangeAt(0).startContainer).toBe(
    root.querySelector('code span').firstChild
  );
  expect(section.label).toBe('Section · Outer');
  expect(section.excerpts.map((e) => e.text)).toEqual([
    'Outer',
    'a\n',
    'b = c',
    'Inner',
    'Child.',
  ]);
  expect(whole.excerpts.at(-1).text).toBe('Next');
});

test('the visible section is based on the reading viewport and a headingless document remains reachable', () => {
  root.innerHTML = '<h2>One</h2><p>Earlier</p><h2>Two</h2><p>Later</p>';
  for (const [i, el] of [...root.children].entries())
    el.getBoundingClientRect = () => ({
      height: 20,
      bottom: (i - 2) * 40 + 20,
    });
  expect(captureExplainScopes(null, null)[0].label).toBe('Section · Two');
  root.innerHTML = '<p>Read this<br>and this.</p>';
  expect(captureExplainScopes(null, null).map((s) => s.kind)).toEqual([
    'document',
  ]);
  expect(
    captureExplainScopes(null, null)[0].excerpts.map((e) => e.text)
  ).toEqual(['Read this', 'and this.']);
});

test('limits cite contiguous coverage and preserve long diagram step navigation', () => {
  root.innerHTML =
    '<h2>Long section</h2><p>' + 'x'.repeat(7500) + '</p><h2>Last section</h2>';
  const whole = captureExplainScopes(null, null).at(-1);
  expect(whole.excerpts.every((e) => e.text.length <= 1000)).toBe(true);
  expect(
    whole.excerpts.reduce((n, e) => n + e.text.length, 0)
  ).toBeLessThanOrEqual(6000);
  expect(whole.coverage).toContain(
    'Coverage stops before the next passage in “Long section”'
  );
  const [longDiagram] = captureExplainScopes(
    null,
    diagram('sequenceDiagram\n' + 'A->>B: Again\n'.repeat(45))
  );
  expect(longDiagram.excerpts).toHaveLength(24);
  expect(longDiagram.walkthrough).toHaveLength(45);
  longDiagram.walkthrough.at(-1).reveal();
  expect(document.querySelector('.sd-modal h2').textContent).toContain(
    'Line 46'
  );
});

test('a citation for an earlier revision cannot select the replacement document', () => {
  root.innerHTML = '<p>Repeated text</p>';
  const [scope] = captureExplainScopes();
  invalidateDocumentContext();
  root.innerHTML = '<p>Repeated text</p>';
  scope.excerpts[0].reveal();
  expect(window.getSelection().rangeCount).toBe(0);
});

test('the picker exposes neighboring diagrams and code as lazy, distinctly named scopes', () => {
  diagram(timeoutDiagram);
  const figure = root.firstElementChild;
  figure.insertAdjacentHTML('beforebegin', '<h2>Worker lifecycle</h2>');
  root.append(figure.cloneNode(true));
  root.insertAdjacentHTML('beforeend', '<pre><code>let a = 7;</code></pre>');
  const parse = jest.spyOn(global, 'parseExplainSequence');
  try {
    const scopes = captureExplainScopes(null, null);
    expect(scopes.map((s) => s.label)).toEqual([
      'Section · Worker lifecycle',
      'Diagram · Worker lifecycle (1)',
      'Diagram · Worker lifecycle (2)',
      'Code block · Worker lifecycle',
      'Whole document',
    ]);
    expect(parse).not.toHaveBeenCalled();
    const second = scopes[2];
    expect(second.walkthrough).toHaveLength(6);
    expect(second.excerpts).toHaveLength(6);
    expect(parse).toHaveBeenCalledTimes(1);
    const [preferred] = captureExplainScopes(
      null,
      root.querySelectorAll('button')[1]
    );
    expect(preferred.key).toBe(second.key);
    expect(preferred.key).not.toBe(scopes[1].key);
    expect(parse).toHaveBeenCalledTimes(1);
    preferred.walkthrough[5].reveal();
    expect(document.querySelector('.sd-modal h2').textContent).toContain(
      'Line 12'
    );
  } finally {
    parse.mockRestore();
  }
});

test('an unfocused headingless document stays first even with identifiable diagrams and code', () => {
  diagram(timeoutDiagram);
  root.insertAdjacentHTML('beforeend', '<pre><code>x</code></pre>');
  expect(captureExplainScopes(null, null).map((s) => s.kind)).toEqual([
    'document',
    'diagram',
    'code',
  ]);
});

test('selection keys include the end boundary even beyond the provider budget', () => {
  root.innerHTML = '<p>' + 'x'.repeat(8000) + '</p>';
  const text = root.firstElementChild.firstChild;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, 7000);
  const [first] = captureExplainScopes(range);
  range.setEnd(text, 8000);
  const [second] = captureExplainScopes(range);
  expect(first.excerpts.map((e) => e.id)).toEqual(
    second.excerpts.map((e) => e.id)
  );
  expect(first.key).not.toBe(second.key);
});

test('a partial scope mark uses exact offsets without splitting source nodes, even across inline marks', () => {
  root.innerHTML = '<h2>Plan</h2><p>Read <b>these</b> words.</p>';
  const range = document.createRange();
  range.setStart(root.querySelector('b').firstChild, 1);
  range.setEnd(root.querySelector('p').lastChild, 3);
  const [scope, section, whole] = captureExplainScopes(range);
  const css = window.CSS;
  const highlight = window.Highlight;
  class FakeHighlight {
    constructor(...ranges) {
      this.ranges = ranges;
    }
  }
  try {
    window.CSS = { highlights: new Map() };
    window.Highlight = FakeHighlight;
    const html = root.innerHTML;
    scope.mark();
    const mark = window.CSS.highlights.get('explain-scope').ranges[0];
    expect(mark.toString()).toBe('hese wo');
    expect(mark.startContainer).toBe(range.startContainer);
    expect(root.innerHTML).toBe(html);
    expect(scope.excerpts[0].label).toBe('Plan, ¶1');
    expect(scope.excerpts[0].ariaLabel).toBe('Plan, paragraph 1');
    section.mark();
    expect(window.CSS.highlights.size).toBe(0);
    expect(root.querySelector('p').classList.contains('scope-mark')).toBe(true);
    whole.mark();
    expect(root.classList.contains('scope-mark')).toBe(true);
    clearExplainMarks();
    expect(root.innerHTML).toBe(html);
    expect(root.classList.contains('scope-mark')).toBe(false);
  } finally {
    window.CSS = css;
    window.Highlight = highlight;
  }
});

test('citation outlines cover only clipped range fragments and move on subsequent citations', () => {
  root.innerHTML = '<h2>Retry policy</h2><p>Again.</p><p>Again.</p>';
  const previous = Range.prototype.getClientRects;
  try {
    root.getBoundingClientRect = () => ({
      left: 10,
      right: 100,
      top: 10,
      bottom: 100,
    });
    Range.prototype.getClientRects = () => [
      { left: 0, right: 30, top: 10, bottom: 30 },
      { left: 30, right: 46, top: 10, bottom: 30 },
      { left: 30, right: 46, top: 10, bottom: 30 },
      { left: 46, right: 60, top: 10, bottom: 30 },
      { left: 40, right: 66, top: 40, bottom: 60 },
    ];
    const [section] = captureExplainScopes();
    const second = section.excerpts[2];
    expect(second.label).toBe('Retry policy, ¶2');
    second.reveal();
    const fragment = document.querySelector(
      '.explain-mark-layer .citation-reveal'
    );
    expect(
      document.querySelectorAll('.explain-mark-layer .citation-reveal')
    ).toHaveLength(2);
    expect(fragment.style.width).toBe('50px');
    expect(fragment.style.left).toBe('10px');
    expect(window.getSelection().getRangeAt(0).startContainer).toBe(
      root.lastElementChild.firstChild
    );
    section.excerpts[1].reveal();
    expect(fragment.isConnected).toBe(false);
    expect(document.querySelectorAll('.explain-mark-layer')).toHaveLength(1);
    clearExplainMarks();
    expect(document.querySelector('.explain-mark-layer')).toBeNull();
  } finally {
    Range.prototype.getClientRects = previous;
  }
});

test('citation cards preserve code line numbers in a selection and distinguish repeated branches', () => {
  root.innerHTML =
    '<h2>Worker lifecycle</h2><pre><code>line one\n<span>line two\nline three</span></code></pre>';
  const range = document.createRange();
  const text = root.querySelector('span').firstChild;
  range.setStart(text, 11);
  range.setEnd(text, text.length);
  const [selected] = captureExplainScopes(range);
  expect(selected.excerpts[0].ariaLabel).toBe('Worker lifecycle, line 3');
  const button = diagram(timeoutDiagram);
  root.insertAdjacentHTML('afterbegin', '<h2>Worker lifecycle</h2>');
  const [scope] = captureExplainScopes(null, button);
  expect(scope.walkthrough[3].branchLabel).toBe('If Job completes');
  expect(scope.walkthrough[5].branchLabel).toBe('Otherwise, Worker times out');
  expect(scope.walkthrough[5].label).toBe('API → Client · Response');
  expect(scope.excerpts[5].ariaLabel).toBe('Worker lifecycle, step 6');
});

test('widening selects the actual containing section including the opening passage or a sibling branch', () => {
  root.innerHTML =
    '<p>Intro.</p><h1>Requirements</h1><h2>Retry policy</h2><p>Wait.</p><h2>Worker</h2><pre><code>send()</code></pre>';
  const range = document.createRange();
  range.selectNodeContents(root.firstElementChild);
  const scopes = captureExplainScopes(range);
  expect(scopes[0].containingSection.label).toBe('Section · Opening text');
  expect(scopes[0].sectionKey).toBe(scopes[1].key);
  expect(scopes[1].excerpts.map((e) => e.text)).toEqual(['Intro.']);
  const code = scopes.find((s) => s.kind === 'code');
  expect(code.containingSection.label).toBe('Section · Worker');
  expect(code.containingSection.excerpts.map((e) => e.text)).toEqual([
    'Worker',
    'send()',
  ]);
  range.setStart(root.querySelector('h2'), 0);
  range.setEndAfter(root.querySelector('code'));
  expect(captureExplainScopes(range)[0].containingSection.label).toBe(
    'Section · Requirements'
  );
  range.setStart(root.firstElementChild, 0);
  expect(captureExplainScopes(range)[0].containingSection).toBeUndefined();
});

test('web sources retain public page metadata and acquire separate local identities', () => {
  const page = {
    id: 'd1',
    url: 'https://en.wikipedia.org/w/index.php?oldid=12',
    title: 'Cedar',
    publisher: 'Wikipedia',
    text: 'Cedar holds the reservation for 12 minutes.',
  };
  const [first, second] = createExplainWebSources([
    { ...page, url: 'javascript:void(0)' },
    { ...page, url: 'https://user@publisher.org/path' },
    { ...page, url: 'https://localhost/private' },
    page,
    page,
    { ...page, text: 'A different passage at the same address.' },
  ]);
  expect(first).toMatchObject({
    url: page.url,
    domain: 'en.wikipedia.org',
    publisher: 'Wikipedia',
    title: 'Cedar',
    text: page.text,
    kind: 'web',
  });
  expect(second.id).not.toBe(first.id);
  expect(first.id).not.toBe(page.id);
  expect(createExplainWebSources([page])[0].id).not.toBe(first.id);
  const bounded = createExplainWebSources(
    [1, 2, 3, 4].map((i) => ({
      ...page,
      url: 'https://publisher.org/' + i,
      title: '',
      publisher: '',
      text: 'x'.repeat(999) + '🌲',
    }))
  );
  expect(bounded).toHaveLength(3);
  expect(bounded[0]).toMatchObject({
    text: 'x'.repeat(999),
    title: 'publisher.org',
    publisher: 'publisher.org',
  });
});

test('mixes only selected web passages with the document and preserves the last displayed citation order', () => {
  const docs = Array.from({ length: 6 }, (_, i) => ({
    id: 'd' + i,
    text: 'd'.repeat(1000),
    reveal: jest.fn(),
  }));
  const [web, unchecked] = createExplainWebSources(
    ['w', 'n'].map((letter) => ({
      id: 'd0',
      title: 'Guide',
      publisher: 'Atlas Press',
      text: letter.repeat(1000),
      url: 'https://atlas.org/guide',
    }))
  );
  const history = [
    { role: 'assistant', text: 'My sources.', sourceIds: [web.id, 'd5', 'd0'] },
  ];
  const result = prepareExplainEvidence(docs, [web], history);
  expect(result.documentLimited).toBe(true);
  expect(result.sources).toEqual([
    docs[0],
    docs[1],
    docs[2],
    docs[3],
    docs[5],
    web,
  ]);
  expect(result.history).toEqual(history);
  expect(result.excerpts.reduce((sum, { text }) => sum + text.length, 0)).toBe(
    6000
  );
  expect(result.excerpts.map(({ id }) => id)).not.toContain(unchecked.id);
  expect(result.excerpts[0]).toEqual({ id: 'd0', text: docs[0].text });
  expect(result.excerpts.at(-1)).toEqual({
    id: web.id,
    text: web.text,
    kind: 'web',
    publisherLabel: 'Atlas Press',
  });
});

test('removing a web passage drops the history using it and preserves complete newer source mappings', () => {
  const doc = { id: 'd1', text: 'Cedar.' };
  const [web] = createExplainWebSources([
    { url: 'https://atlas.org/cedar', title: 'Cedar', text: 'Quartz.' },
  ]);
  const history = [
    { role: 'user', text: 'Compare these.' },
    { role: 'assistant', text: 'One and two.', sourceIds: [web.id, doc.id] },
    { role: 'user', text: 'Which tree is in the document?' },
    { role: 'assistant', text: 'Cedar.', sourceIds: [doc.id] },
  ];
  const result = prepareExplainEvidence([doc], [], history);
  expect(result).toEqual({
    sources: [doc],
    excerpts: [doc],
    history: history.slice(2),
    documentLimited: false,
  });
});

test('reserves the combined passage-count budget for confirmed web sources and valid prior badges', () => {
  const docs = Array.from({ length: 24 }, (_, i) => ({
    id: 'd' + i,
    text: 'Document ' + i,
  }));
  const webs = createExplainWebSources(
    [1, 2, 3].map((i) => ({
      url: 'https://atlas.org/item/' + i,
      title: 'Page',
      text: 'Web ' + i,
    }))
  );
  const result = prepareExplainEvidence(docs, webs, [
    { role: 'assistant', text: 'From the end.', sourceIds: ['d23'] },
  ]);
  expect(result.excerpts).toHaveLength(24);
  expect(result.sources.slice(-3)).toEqual(webs);
  expect(result.sources).toContain(docs[23]);
  expect(result.documentLimited).toBe(true);
});
