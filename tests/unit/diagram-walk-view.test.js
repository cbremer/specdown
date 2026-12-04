const { loadApp, loadHTML } = require('../helpers/loadApp');

const routeNodes = [
  { id: 'G', label: 'Gate' },
  { id: 'H', label: 'Hit' },
  { id: 'M', label: 'Miss' },
  { id: 'R', label: 'Response' },
];
const routeEdges = [
  { id: 'a', start: 'G', end: 'H', label: 'hit' },
  { id: 'b', start: 'G', end: 'M', label: 'miss' },
  { id: 'c', start: 'M', end: 'R', label: '' },
];

async function settledWalk() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function loadWalkFixture(edges = routeEdges) {
  jest.spyOn(global, 'loadMermaid').mockResolvedValue({
    mermaidAPI: {
      getDiagramFromText: async () => ({
        type: 'flowchart-v2',
        db: {
          getData: () => ({
            nodes: routeNodes.map((n) => ({ ...n, domId: 'node-' + n.id })),
            edges: edges.map((e) => ({
              ...e,
              arrowTypeStart: 'none',
              arrowTypeEnd: 'arrow_point',
            })),
          }),
        },
      }),
    },
  });
  const nodes = routeNodes
    .map(
      ({ id, label }) =>
        `<g class="node" id="node-${id}"><rect/><text class="nodeLabel">${label}</text></g>`
    )
    .join('');
  const paths = edges
    .map(
      ({ id, label }) =>
        `<path data-edge="true" data-id="${id}"/><g class="edgeLabel"><g class="label" data-id="${id}"><text>${label}</text></g></g>`
    )
    .join('');
  const container = createDiagramContainer(
    `<svg id="walk-demo" aria-roledescription="flowchart-v2" viewBox="0 0 300 200">${nodes}${paths}</svg>`,
    'demo',
    'flowchart LR\n' +
      edges
        .map(
          (e) => e.start + '-->' + (e.label ? '|' + e.label + '|' : '') + e.end
        )
        .join('\n')
  );
  document.getElementById('markdown-content').append(container);
  initializeInlineDiagram('demo');
  await settledWalk();
  return container;
}

function walkTap(root, id) {
  root
    .querySelector(`[data-walk-node="${id}"] rect`)
    .dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
}

function sendWalkQuestion(overlay, text) {
  const input = overlay.querySelector('.diagram-walk-form input');
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  overlay.querySelector('.diagram-walk-form button').click();
}

describe('flowchart walkthrough interaction', () => {
  beforeEach(() => {
    localStorage.setItem('visualTheme', 'default');
    window.iosNative = true;
    window.webkit = {
      messageHandlers: { specdown: { postMessage: jest.fn() } },
    };
    loadHTML(document);
    loadApp(document);
  });
  afterEach(() => {
    closeFullscreen({ restoreFocus: false });
    delete window.iosNative;
    delete window.webkit;
    for (const name of ['loadMermaid', 'askDiagramWalk', 'resetDiagramWalk'])
      global[name].mockRestore?.();
  });

  test('direct node tap opens its composer, highlights the asked branch and follows its endpoint', async () => {
    const container = await loadWalkFixture();
    const native = jest.spyOn(global, 'askDiagramWalk');
    walkTap(container, 'G');
    await settledWalk();
    const overlay = document.getElementById('fullscreen-overlay');
    expect(overlay.querySelector('.diagram-walk-topic').textContent).toBe(
      'Gate'
    );
    expect(
      overlay.querySelector('[data-walk-node="G"]').getAttribute('aria-pressed')
    ).toBe('true');
    expect(overlay.querySelector('.diagram-walk-form').hidden).toBe(false);
    const status = overlay.querySelector('.diagram-walk-answer');
    sendWalkQuestion(overlay, 'What if it misses instead?');
    expect(status.textContent).toBe('Gate → Miss (miss)');
    expect(
      overlay.querySelector('[data-walk-active="edge"]').dataset.walkEdge
    ).toBe('b');
    expect(
      overlay.querySelector('[data-walk-node="H"]').dataset.walkActive
    ).toBeUndefined();

    sendWalkQuestion(overlay, 'Then what?');
    expect(status.textContent).toBe('Miss → Response');
    expect(
      overlay.querySelector('[data-walk-active="edge"]').dataset.walkEdge
    ).toBe('c');
    expect(
      overlay.querySelector('[data-walk-edge="b"]').dataset.walkActive
    ).toBeUndefined();
    expect(
      overlay.querySelector('[data-walk-node="G"]').dataset.walkActive
    ).toBeUndefined();
    expect(native).not.toHaveBeenCalled();

    const staticSvg = cloneStaticDiagram(
      container.querySelector('.diagram-wrapper svg')
    );
    expect(
      staticSvg.querySelector('[role="button"],[data-walk-node]')
    ).toBeNull();
    expect(staticSvg.querySelectorAll('g.node')).toHaveLength(4);
  });

  test('a model returning valid but irrelevant arrows cannot answer factual questions', async () => {
    const container = await loadWalkFixture([
      { ...routeEdges[0], label: '15 minutes' },
      ...routeEdges.slice(1),
    ]);
    walkTap(container, 'G');
    await settledWalk();
    const overlay = document.getElementById('fullscreen-overlay');
    const visibleEdges = () =>
      [...overlay.querySelectorAll('[data-walk-active="edge"]')].map(
        (e) => e.dataset.walkEdge
      );
    // Model the observed iPhone failure: the provider offers both real branches for every question.
    const ask = jest.fn(() => ({
      anchorNodeId: 'G',
      direction: 'outgoing',
      edgeIds: ['a', 'b'],
    }));
    window.webkit.messageHandlers.specdown.postMessage.mockImplementation(
      ({ action, data }) => {
        if (action === 'askDiagramWalk')
          window.specdownExplainResult(data.requestId, ask());
      }
    );
    sendWalkQuestion(overlay, 'Which connections would handle the lookup?');
    await settledWalk();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(visibleEdges()).toEqual(['a', 'b']);

    for (const q of [
      'How many minutes does it take?',
      'How much does that route cost?',
      'What is the fee for following this path?',
      'Which route is fastest?',
      'Which connection handles the most traffic?',
      'Where does it go and what is the fee?',
      'What is this node made of?',
    ]) {
      sendWalkQuestion(overlay, q);
      await settledWalk();
      expect(visibleEdges()).toEqual([]);
      expect(
        overlay.querySelector('.diagram-walk-answer').textContent
      ).toContain('how nodes connect');
    }
    expect(ask).toHaveBeenCalledTimes(1);
    sendWalkQuestion(overlay, 'What happens on 15 minutes?');
    await settledWalk();
    expect(visibleEdges()).toEqual(['a']);
    expect(overlay.querySelector('.diagram-walk-answer').textContent).toBe(
      'Gate → Hit (15 minutes)'
    );
    expect(ask).toHaveBeenCalledTimes(1);
  });

  test('switching nodes and replacing the document discard pending answers', async () => {
    const container = await loadWalkFixture();
    container
      .querySelector('[data-walk-node="G"]')
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
    await settledWalk();
    const overlay = document.getElementById('fullscreen-overlay');
    const reset = jest
      .spyOn(global, 'resetDiagramWalk')
      .mockImplementation(() => {});
    let complete;
    const native = jest.spyOn(global, 'askDiagramWalk').mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        })
    );
    sendWalkQuestion(
      overlay,
      'Which connection would handle a cache lookup failing?'
    );
    const [request, signal] = native.mock.calls[0];
    expect(request.selectedNodeId).toBe('G');
    walkTap(overlay, 'M');
    expect(signal.aborted).toBe(true);
    expect(reset).toHaveBeenCalledWith(request.sessionId);
    complete({ anchorNodeId: 'G', edgeIds: ['a'], direction: 'outgoing' });
    await settledWalk();
    expect(overlay.querySelector('.diagram-walk-topic').textContent).toBe(
      'Miss'
    );
    expect(overlay.querySelector('[data-walk-active="edge"]')).toBeNull();

    sendWalkQuestion(overlay, 'Which connection would handle this lookup?');
    expect(native.mock.calls[1][0].sessionId).not.toBe(request.sessionId);
    invalidateDocumentContext();
    complete({ anchorNodeId: 'M', edgeIds: ['c'], direction: 'outgoing' });
    await settledWalk();
    expect(overlay.querySelector('.diagram-walk-panel')).toBeNull();
    expect(native.mock.calls[1][1].aborted).toBe(true);
  });

  test('unverified model edges cannot appear as a highlighted route', async () => {
    const container = await loadWalkFixture();
    walkTap(container, 'G');
    await settledWalk();
    const overlay = document.getElementById('fullscreen-overlay');
    jest.spyOn(global, 'askDiagramWalk').mockResolvedValue({
      anchorNodeId: 'G',
      edgeIds: ['c'],
      direction: 'outgoing',
    });
    sendWalkQuestion(overlay, 'Which connection would handle a failed lookup?');
    await settledWalk();
    expect(overlay.querySelector('[data-walk-active="edge"]')).toBeNull();
    expect(overlay.querySelector('.diagram-walk-answer').textContent).toContain(
      'Couldn’t trace'
    );
  });
});
