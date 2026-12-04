const { loadApp, loadHTML } = require('../helpers/loadApp');

const graph = {
  nodes: [
    { id: 's', label: 'Sorter' },
    { id: 'b', label: 'Buffer' },
    { id: 'd', label: 'Depot' },
    { id: 'm', label: 'Motor' },
  ],
  edges: [
    { id: 'overnight', from: 's', to: 'b', label: 'Air' },
    { id: 'freight', from: 's', to: 'b', label: 'Ground' },
    { id: 'transfer', from: 'b', to: 'd', label: '' },
    { id: 'intake', from: 'm', to: 's', label: 'Feed' },
  ],
};

beforeEach(() => {
  loadHTML(document);
  loadApp(document);
});

describe('diagram walkthrough evidence', () => {
  test('parallel labeled arrows retain their renderer identities across follow-ups', () => {
    const air = resolveDiagramWalk(graph, 's', 'Follow the air branch');
    expect(air).toEqual({
      text: 'Sorter → Buffer (Air)',
      nodeIds: ['s', 'b'],
      edgeIds: ['overnight'],
    });
    const ground = resolveDiagramWalk(
      graph,
      's',
      'What about the other route?',
      air.edgeIds
    );
    expect(ground.edgeIds).toEqual(['freight']);
    expect(
      resolveDiagramWalk(graph, 's', 'Then what?', ground.edgeIds).edgeIds
    ).toEqual(['transfer']);
    expect(resolveDiagramWalk(graph, 's', 'What feeds this?').edgeIds).toEqual([
      'intake',
    ]);
  });

  test('follows the named branch across explicit switches without inferring it from unrelated questions', () => {
    const air = resolveDiagramWalk(graph, 's', 'Where does it go on air?');
    expect(air.edgeIds).toEqual(['overnight']);
    for (const q of [
      'And on ground instead?',
      'Which route does it take on ground?',
      'Take the path on ground.',
      'Switch to the ground branch.',
    ]) {
      expect(resolveDiagramWalk(graph, 's', q, air.edgeIds).edgeIds).toEqual([
        'freight',
      ]);
    }
    for (const q of [
      'Where does it go on rail?',
      'How long does it take on ground?',
      'How much does ground cost?',
      'Where does it send the delivery invoice?',
    ]) {
      expect(resolveDiagramWalk(graph, 's', q, air.edgeIds)).toBeNull();
    }
    expect(
      resolveDiagramWalk(graph, 'b', 'And where does it route its outputs?', [
        'freight',
      ]).edgeIds
    ).toEqual(['transfer']);
  });

  test('resolves third-person conditions to displayed verbs only when the match is unique', () => {
    const actions = {
      ...graph,
      edges: [
        { id: 'one', from: 's', to: 'b', label: 'publish' },
        { id: 'two', from: 's', to: 'b', label: 'copy' },
        { id: 'three', from: 's', to: 'b', label: 'archive' },
      ],
    };
    expect(
      resolveDiagramWalk(actions, 's', 'What if it publishes instead?').edgeIds
    ).toEqual(['one']);
    expect(
      resolveDiagramWalk(actions, 's', 'What happens if it copies?').edgeIds
    ).toEqual(['two']);
    expect(
      resolveDiagramWalk(actions, 's', 'What if it archives?').edgeIds
    ).toEqual(['three']);
    expect(resolveDiagramWalk(actions, 's', 'What if it reports?')).toBeNull();
    const ambiguous = {
      ...actions,
      edges: [
        ...actions.edges,
        { id: 'four', from: 's', to: 'm', label: 'publish' },
      ],
    };
    expect(
      resolveDiagramWalk(ambiguous, 's', 'What if it publishes?').edgeIds
    ).toEqual([]);
  });

  test('a route must be unique even when competing branches are parallel or have different lengths', () => {
    expect(
      resolveDiagramWalk(graph, 's', 'Show the path to Depot').edgeIds
    ).toEqual([]);
    const single = {
      ...graph,
      edges: graph.edges.filter((e) => e.id !== 'overnight'),
    };
    expect(
      resolveDiagramWalk(single, 'm', 'How does it reach Depot?').edgeIds
    ).toEqual(['intake', 'freight', 'transfer']);
    const shortcut = {
      ...single,
      edges: [...single.edges, { id: 'direct', from: 's', to: 'd', label: '' }],
    };
    expect(
      resolveDiagramWalk(shortcut, 'm', 'Show the route to Depot').edgeIds
    ).toEqual([]);
    const cycle = {
      ...single,
      edges: [...single.edges, { id: 'return', from: 'b', to: 's', label: '' }],
    };
    expect(
      resolveDiagramWalk(cycle, 's', 'Show the route to Depot').edgeIds
    ).toEqual(['freight', 'transfer']);
    const duplicateLabel = {
      ...single,
      nodes: [...single.nodes, { id: 'd2', label: 'Depot' }],
    };
    expect(
      resolveDiagramWalk(duplicateLabel, 'm', 'Show the route to Depot').edgeIds
    ).toEqual([]);
  });

  test('terminal nodes and branching follow-ups report ambiguity without inventing arrows', () => {
    expect(resolveDiagramWalk(graph, 'd', 'What happens next?')).toMatchObject({
      nodeIds: ['d'],
      edgeIds: [],
    });
    const fork = {
      ...graph,
      edges: [
        ...graph.edges,
        { id: 'return', from: 's', to: 'm', label: 'Ground' },
      ],
    };
    expect(resolveDiagramWalk(fork, 's', 'What if ground?').edgeIds).toEqual(
      []
    );
    expect(
      resolveDiagramWalk(fork, 's', 'Then what?', ['return', 'freight']).edgeIds
    ).toEqual([]);
    expect(
      resolveDiagramWalk(graph, 'missing', 'What happens next?')
    ).toBeNull();
  });

  test('a yes/no decision follows the selected question, including its negative case', () => {
    const choice = {
      nodes: [
        { id: 'C', label: 'Cache hit?' },
        { id: 'R', label: 'Redis' },
        { id: 'D', label: 'PostgreSQL' },
      ],
      edges: [
        { id: 'yes-path', from: 'C', to: 'R', label: 'yes' },
        { id: 'no-path', from: 'C', to: 'D', label: 'no' },
      ],
    };
    expect(
      resolveDiagramWalk(choice, 'C', 'What if the cache hits?').text
    ).toContain('Redis (yes)');
    expect(
      resolveDiagramWalk(choice, 'C', 'What if it misses instead?').text
    ).toContain('PostgreSQL (no)');
    expect(
      resolveDiagramWalk(choice, 'C', 'What if the delivery misses?')
    ).toBeNull();
    expect(
      resolveDiagramWalk(choice, 'C', 'What does PostgreSQL cost?')
    ).toBeNull();
  });

  test.each([
    ['missing', ['freight'], 'path'],
    ['s', ['made-up'], 'outgoing'],
    ['s', ['transfer'], 'outgoing'],
    ['s', ['transfer', 'intake'], 'path'],
    ['s', ['freight', 'intake'], 'path'],
    ['s', ['freight'], 'incoming'],
    ['s', ['freight', 'freight'], 'outgoing'],
    ['s', [], 'path'],
    ['s', ['freight'], 'sideways'],
  ])(
    'rejects an unproved native result anchored at %s with %j (%s)',
    (id, ids, direction) => {
      expect(describeDiagramWalk(graph, id, ids, direction)).toBeNull();
    }
  );
});

function renderedFixture() {
  const data = {
    nodes: [
      { id: 'item-a', domId: 'flowchart-item-a-8' },
      { id: 'D', domId: 'flowchart-D-9' },
    ],
    edges: [
      {
        id: 'custom.edge',
        start: 'item-a',
        end: 'D',
        label: 'on time',
        arrowTypeStart: 'none',
        arrowTypeEnd: 'arrow_point',
      },
      {
        id: 'L_item-a_D_2',
        start: 'item-a',
        end: 'D',
        label: 'delayed',
        arrowTypeStart: 'none',
        arrowTypeEnd: 'arrow_point',
      },
    ],
  };
  const parse = jest
    .fn()
    .mockResolvedValue({ type: 'flowchart-v2', db: { getData: () => data } });
  jest
    .spyOn(global, 'loadMermaid')
    .mockResolvedValue({ mermaidAPI: { getDiagramFromText: parse } });
  const holder = document.createElement('div');
  holder.innerHTML =
    '<svg id="chart" aria-roledescription="flowchart-v2"><g class="node" id="chart-flowchart-item-a-8"><text class="nodeLabel"><tspan class="text-outer-tspan">Scheduled</tspan><tspan class="text-outer-tspan">Pickup</tspan></text></g><g class="node" id="chart-flowchart-D-9"><text>Gate</text></g><path data-edge="true" data-id="custom.edge"/><path data-edge="true" data-id="L_item-a_D_2"/><g class="edgeLabel"><g class="label" data-id="L_item-a_D_2"><text>delayed</text></g><g class="label" data-id="custom.edge"><text>on time</text></g></g></svg>';
  return { svg: holder.firstElementChild, data, parse };
}

describe('diagram walkthrough renderer binding', () => {
  test('binds parser IDs, labels, nested text taps and custom arrows to one SVG rendering', async () => {
    const { svg, parse } = renderedFixture();
    const clone = svg.cloneNode(true);
    const original = await bindDiagramWalk('graph LR', svg);
    const other = await bindDiagramWalk('graph LR', clone);
    expect(parse).toHaveBeenCalledWith('graph LR');
    expect(original.graph.nodes[0]).toEqual({
      id: 'item-a',
      label: 'Scheduled Pickup',
    });
    expect(original.nodeAt(svg.querySelector('tspan'))).toBe('item-a');
    expect(other.nodeAt(svg.querySelector('tspan'))).toBeNull();
    expect(other.nodeAt(clone.querySelector('tspan'))).toBe('item-a');
    expect(original.edgeElements.get('custom.edge')).toBe(
      svg.querySelector('path')
    );
    expect(original.graph.edges.map((e) => e.label)).toEqual([
      'on time',
      'delayed',
    ]);
  });

  test.each([
    'duplicate arrow',
    'duplicate node',
    'missing arrow',
    'missing label',
    'undirected',
    'nested SVG only',
    'HTML label only',
  ])('skips an ambiguous or unsupported rendering (%s)', async (mode) => {
    const { svg, data } = renderedFixture();
    if (mode === 'duplicate arrow')
      svg.append(svg.querySelector('path').cloneNode(true));
    if (mode === 'duplicate node')
      svg.append(svg.querySelector('g.node').cloneNode(true));
    if (mode === 'missing arrow') svg.querySelector('path').remove();
    if (mode === 'missing label') svg.querySelector('g.label').remove();
    if (mode === 'undirected') data.edges[0].arrowTypeEnd = 'none';
    if (mode === 'nested SVG only' || mode === 'HTML label only') {
      const parent = document.createElementNS(
        'http://www.w3.org/2000/svg',
        mode === 'nested SVG only' ? 'svg' : 'foreignObject'
      );
      svg.append(parent);
      parent.append(svg.querySelector('g.node'));
    }
    expect(await bindDiagramWalk('graph LR', svg)).toBeNull();
  });
});
