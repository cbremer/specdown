import { DOCUMENT_MAX_DIAGRAM_CHARS } from '../core/document-limits.js';
import { loadMermaid } from '../core/render-config.js';

/** @typedef {{id:string,label:string}} WalkGraphNode */
/** @typedef {{id:string,from:string,to:string,label:string}} WalkGraphEdge */
/** @typedef {{nodes:WalkGraphNode[],edges:WalkGraphEdge[]}} WalkGraph */
/** @typedef {{text:string,nodeIds:string[],edgeIds:string[]}} WalkGraphAnswer */
/** @typedef {'incoming'|'outgoing'|'path'} WalkDirection */

const walkGraphMaxId = 200;
/** @param {unknown} value */
function walkGraphValidId(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= walkGraphMaxId
  );
}

/** Use the displayed text, including HTML labels after the viewer's normal sanitization.
 * @param {Element} element */
function walkGraphLabel(element) {
  // In SVG text mode each wrapped line is an adjacent tspan. textContent
  // alone would join the last and first words across those lines.
  const lines = Array.from(element.querySelectorAll('tspan.text-outer-tspan'));
  const text = lines.length
    ? lines.map((line) => line.textContent).join(' ')
    : element.textContent;
  return (text || '').replace(/\s+/gu, ' ').trim();
}

/** Index only SVG elements in this rendering. Labels may contain arbitrary HTML.
 * Duplicate IDs cannot identify a single screen element.
 * @param {SVGSVGElement} svg @param {string} selector @param {string} attribute */
function walkGraphElements(svg, selector, attribute) {
  /** @type {Map<string,Element|null>} */
  const elements = new Map();
  for (const element of svg.querySelectorAll(selector)) {
    if (
      !(element instanceof SVGElement) ||
      element.ownerSVGElement !== svg ||
      element.closest('foreignObject')
    )
      continue;
    const id = element.getAttribute(attribute);
    if (id) elements.set(id, elements.has(id) ? null : element);
  }
  return elements;
}

/** Reconcile Mermaid's own layout graph with its post-sanitization SVG. Parse the
 * original source using its installed parser: syntax, quoted labels, arrow direction
 * and parallel-edge identities must agree with what the reader can actually tap.
 * Unsupported shapes/layouts and unrepresentable graphs keep their normal viewer.
 * @param {string} source @param {SVGSVGElement} svg */
export async function bindDiagramWalk(source, svg) {
  if (
    !source ||
    source.length > DOCUMENT_MAX_DIAGRAM_CHARS ||
    !/^flowchart(?:-v2)?$/.test(svg.getAttribute('aria-roledescription') || '')
  )
    return null;
  try {
    const mermaid = await loadMermaid();
    const parsed = await mermaid.mermaidAPI.getDiagramFromText(source);
    if (!['flowchart', 'flowchart-v2'].includes(parsed.type)) return null;
    const data = parsed.db.getData();
    if (
      !Array.isArray(data.nodes) ||
      !Array.isArray(data.edges) ||
      data.nodes.length > 120 ||
      !data.edges.length ||
      data.edges.length > 240
    )
      return null;
    const nodeDOM = walkGraphElements(svg, 'g.node[id]', 'id');
    const edgeDOM = walkGraphElements(
      svg,
      'path[data-edge="true"][data-id]',
      'data-id'
    );
    const labelDOM = walkGraphElements(
      svg,
      'g.edgeLabel g.label[data-id]',
      'data-id'
    );
    /** @type {Map<string,Element>} */
    const nodeElements = new Map();
    /** @type {Map<Element,string>} */
    const nodeIds = new Map();
    /** @type {Map<string,Element>} */
    const edgeElements = new Map();
    /** @type {WalkGraph} */
    const graph = { nodes: [], edges: [] };
    for (const node of data.nodes) {
      // The layout database also holds subgraph containers, which cannot act as
      // individual path nodes. Edges to a cluster are checked below.
      if (node.isGroup) continue;
      if (
        !walkGraphValidId(node.id) ||
        !node.domId ||
        nodeElements.has(node.id)
      )
        return null;
      // Mermaid 12 namespaces a node's layout DOM ID with the root SVG's ID.
      const scopedId = svg.id + '-' + node.domId;
      const element = nodeDOM.get(
        nodeDOM.has(scopedId) ? scopedId : node.domId
      );
      if (!element || nodeIds.has(element)) return null;
      const label = walkGraphLabel(
        element.querySelector('.nodeLabel') || element
      );
      if (!label || label.length > 200) return null;
      nodeElements.set(node.id, element);
      nodeIds.set(element, node.id);
      graph.nodes.push({ id: node.id, label });
    }
    for (const edge of data.edges) {
      if (edge.thickness === 'invisible') continue; // layout constraint only
      if (edge.arrowTypeStart !== 'none' || edge.arrowTypeEnd !== 'arrow_point')
        return null;
      const element = edgeDOM.get(edge.id);
      if (
        !element ||
        !walkGraphValidId(edge.id) ||
        edgeElements.has(edge.id) ||
        !nodeElements.has(edge.start) ||
        !nodeElements.has(edge.end)
      )
        return null;
      const labelEl = labelDOM.get(edge.id);
      if (edge.label && !labelEl) return null;
      const label = labelEl ? walkGraphLabel(labelEl) : '';
      if (label.length > 200) return null;
      graph.edges.push({ id: edge.id, from: edge.start, to: edge.end, label });
      edgeElements.set(edge.id, element);
    }
    if (!graph.edges.length) return null;
    return {
      graph,
      nodeElements,
      edgeElements,
      /** @param {EventTarget|null} target */
      nodeAt(target) {
        const group =
          target instanceof Element ? target.closest('g.node') : null;
        return group ? nodeIds.get(group) || null : null;
      },
    };
  } catch {
    // A differently configured engine, unrendered graph or unsupported diagram
    // cannot safely bind proof to visible arrows.
    return null;
  }
}

/** Only draw edges proved by this graph and by the selected direction. Use the
 * actual oriented endpoints to write the answer; a generated sentence is never
 * allowed to describe a different path from the one on screen.
 * @param {WalkGraph} graph @param {string} nodeId @param {string[]} edgeIds @param {WalkDirection} direction
 * @returns {WalkGraphAnswer|null} */
export function describeDiagramWalk(graph, nodeId, edgeIds, direction) {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n.label]));
  if (
    !nodes.has(nodeId) ||
    !['incoming', 'outgoing', 'path'].includes(direction) ||
    !Array.isArray(edgeIds) ||
    !edgeIds.length ||
    edgeIds.length > graph.edges.length ||
    new Set(edgeIds).size !== edgeIds.length
  )
    return null;
  const byId = new Map(graph.edges.map((e) => [e.id, e]));
  const touched = new Set([nodeId]);
  let current = nodeId;
  const segments = [];
  for (const id of edgeIds) {
    const edge = byId.get(id);
    if (!edge || !nodes.has(edge.from) || !nodes.has(edge.to)) return null;
    if (
      direction === 'incoming'
        ? edge.to !== nodeId
        : edge.from !== (direction === 'path' ? current : nodeId)
    )
      return null;
    touched.add(edge.from);
    touched.add(edge.to);
    current = edge.to;
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    segments.push(
      edge.label ? `${from} → ${to} (${edge.label})` : `${from} → ${to}`
    );
  }
  return {
    text: segments.join('\n'),
    nodeIds: [...touched],
    edgeIds: edgeIds.slice(),
  };
}

/** A document may contain several simple directed routes to the same node. Find
 * one using BFS and exclude each of its edges in turn to check uniqueness. This
 * remains bounded on cyclic graphs without enumerating exponentially many paths.
 * @param {WalkGraph} graph @param {string} start @param {string} end */
function walkGraphUniquePath(graph, start, end) {
  if (start === end) return null;
  /** @param {string|null} excluded */
  function route(excluded) {
    const queue = [start];
    /** @type {Map<string,WalkGraphEdge>} */
    const arrivals = new Map();
    for (let i = 0; i < queue.length; i++) {
      const from = queue[i];
      for (const edge of graph.edges) {
        if (
          edge.from !== from ||
          edge.id === excluded ||
          edge.to === start ||
          arrivals.has(edge.to)
        )
          continue;
        arrivals.set(edge.to, edge);
        if (edge.to === end) {
          const ids = [edge.id];
          let back = edge.from;
          while (back !== start) {
            const previous = arrivals.get(back);
            if (!previous) return null;
            ids.unshift(previous.id);
            back = previous.from;
          }
          return ids;
        }
        queue.push(edge.to);
      }
    }
    return null;
  }
  const path = route(null);
  return path && !path.some((id) => route(id) !== null) ? path : null;
}

/** @param {string} text */
function walkGraphWords(text) {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Common inflections for branch names; values are matched only against a real
 * edge label or a decision label with literal yes/no branches.
 * @param {string} text */
function walkGraphBranch(text) {
  return walkGraphWords(text)
    .replace(/^(?:the |a |an |it |this |that |there is |we get )+/, '')
    .replace(/\b(?:is |gets )/g, '')
    .replace(/\s+instead$/, '')
    .replace(/\s+(?:branch|route|path)$/, '')
    .replace(/\bmiss(?:es|ed)?\b/g, 'miss')
    .replace(/\bhits?\b/g, 'hit')
    .replace(/\bfail(?:s|ed|ure)?\b/g, 'fail')
    .replace(/\bsucce(?:eds?|eded|ss(?:ful)?)\b/g, 'success')
    .replace(/\bapprov(?:e[ds]?|al)\b/g, 'approve')
    .replace(/\breject(?:s|ed|ion)?\b/g, 'reject')
    .trim();
}

/** Form the third person of a displayed English action, as in "it retries".
 * Apply this only to a predicate with an explicit subject, never to a bare label.
 * @param {string} label */
function walkGraphThirdPerson(label) {
  return label.replace(/^[a-z]+\b/, (verb) => {
    if (verb === 'have') return 'has';
    if (/[^aeiou]y$/.test(verb)) return verb.slice(0, -1) + 'ies';
    if (/(?:s|sh|ch|x|z|o)$/.test(verb)) return verb + 'es';
    return verb + 's';
  });
}

/** Translate the selected decision's literal question to its yes/no arrow.
 * Restrict opposite predicates to the same subject or an implicit pronoun.
 * @param {WalkGraphNode} node @param {string} condition */
function walkGraphDecision(node, condition) {
  if (!node.label.trimEnd().endsWith('?')) return null;
  const predicate = walkGraphBranch(node.label);
  if (condition === predicate) return 'yes';
  const terms = predicate.split(' ');
  const last = terms.pop();
  for (const pair of [
    ['hit', 'miss'],
    ['success', 'fail'],
    ['approve', 'reject'],
  ]) {
    if (!last || !pair.includes(last)) continue;
    if (condition === last) return 'yes';
    const opposite = pair.find((word) => word !== last);
    if (condition === opposite || condition === [...terms, opposite].join(' '))
      return 'no';
  }
  return null;
}

/** Deterministic entry points for ordinary traversal. Open-ended paraphrases
 * can be interpreted by the native read-only diagram tool. Never pick the first
 * of several matching branches, or guess a path from the spelling of node IDs.
 * @param {WalkGraph} graph @param {string} nodeId @param {string} question @param {string[]} [previousEdgeIds]
 * @returns {WalkGraphAnswer|null} */
export function resolveDiagramWalk(
  graph,
  nodeId,
  question,
  previousEdgeIds = []
) {
  const node = graph.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const q = walkGraphWords(question);
  const incoming = graph.edges.filter((e) => e.to === nodeId);
  const outgoing = graph.edges.filter((e) => e.from === nodeId);
  /** @param {WalkGraphEdge[]} edges @param {WalkDirection} dir @param {string} [anchor] */
  const describe = (edges, dir, anchor = nodeId) =>
    describeDiagramWalk(
      graph,
      anchor,
      edges.map((e) => e.id),
      dir
    );
  const goal =
    /^(?:show (?:me )?(?:the |a )?(?:path|route) to|(?:how (?:does|can) (?:it|this) (?:reach|get to))|(?:trace|follow) (?:the )?(?:path|route) to) (.+)$/.exec(
      q
    );
  if (goal) {
    const targets = graph.nodes.filter(
      (n) => walkGraphWords(n.label) === goal[1]
    );
    const path =
      targets.length === 1 && walkGraphUniquePath(graph, nodeId, targets[0].id);
    if (!path)
      return {
        text: 'There is no single matching path. Choose a branch or tap a more specific node.',
        nodeIds: [],
        edgeIds: [],
      };
    return describeDiagramWalk(graph, nodeId, path, 'path');
  }
  if (
    /^(?:what (?:feeds|enters|reaches|leads (?:in)?to|comes (?:before|into)) (?:it|this|here|this node)|where does (?:it|this) (?:come from|get (?:its )?(?:input|data|requests) from)|(?:show )?(?:incoming|inputs|predecessors)(?: (?:paths|routes|arrows|nodes))?)$/.test(
      q
    )
  ) {
    return (
      describe(incoming, 'incoming') || {
        text: `No incoming arrows reach ${node.label} in this diagram.`,
        nodeIds: [nodeId],
        edgeIds: [],
      }
    );
  }
  if (
    /^(?:what happens next|what s next|and then|then what|what happens (?:after (?:that|this|it gets there)|from there|then)|(?:and )?after that|where does it go from there)$/.test(
      q
    ) &&
    previousEdgeIds.length
  ) {
    const previous = graph.edges.filter((e) => previousEdgeIds.includes(e.id));
    const destinations = previous
      .filter((e) => !previous.some((other) => other.from === e.to))
      .map((e) => e.to);
    const ends = [...new Set(destinations)];
    if (ends.length !== 1)
      return {
        text: 'Which branch should I follow next? Tap a destination node.',
        nodeIds: [],
        edgeIds: [],
      };
    const next = graph.edges.filter((e) => e.from === ends[0]);
    return (
      describe(next, 'outgoing', ends[0]) || {
        text: `The path ends at ${graph.nodes.find((n) => n.id === ends[0])?.label}.`,
        nodeIds: ends,
        edgeIds: [],
      }
    );
  }
  if (
    /^(?:and )?(?:what (?:happens|comes) next|what s next|what (?:follows|comes after) (?:it|this|here)|where (?:does|can) (?:it|this) (?:go(?: next)?|(?:send|route|forward)(?: (?:its |the )?(?:requests?|data|traffic|messages?|results?|outputs?))?|connect to)|(?:show )?(?:outgoing|outputs|successors)(?: (?:paths|routes|arrows|nodes))?)$/.test(
      q
    )
  ) {
    return (
      describe(outgoing, 'outgoing') || {
        text: `No outgoing arrows leave ${node.label} in this diagram.`,
        nodeIds: [nodeId],
        edgeIds: [],
      }
    );
  }
  if (
    /^(?:what about |show (?:me )?|follow |take )?(?:the )?other (?:one|branch|route|path)$/.test(
      q
    )
  ) {
    const rest = outgoing.filter((e) => !previousEdgeIds.includes(e.id));
    if (rest.length === 1 && rest.length < outgoing.length)
      return describe(rest, 'outgoing');
    return {
      text: 'Which branch do you mean? Ask for its label or tap its destination.',
      nodeIds: [],
      edgeIds: [],
    };
  }
  // Keep the routing phrase anchored. A known branch name elsewhere in a
  // question about timing or cost is not a request to trace that branch.
  const onBranch =
    /^(?:and )?(?:(?:which|what) (?:path|branch|route) (?:does|can) (?:it|this) take |take (?:the |a )?(?:path|branch|route) |where (?:does|can) (?:it|this) go |what happens )?on (.+)$/.exec(
      q
    );
  const branch =
    onBranch ||
    /^(?:and )?(?:(?:what happens |where does it go |what )?(?:if|when)|what about|follow|show(?: me)?|switch to|take) (.+)$/.exec(
      q
    );
  if (!branch) return null;
  const wanted = walkGraphBranch(branch[1]);
  const predicate = /^(?:it|this) /.test(branch[1]);
  let match = outgoing.filter((edge) => {
    if (!edge.label) return false;
    const label = walkGraphBranch(edge.label);
    return (
      label === wanted || (predicate && walkGraphThirdPerson(label) === wanted)
    );
  });
  if (!match.length) {
    const decision = walkGraphDecision(node, wanted);
    if (decision)
      match = outgoing.filter((e) => walkGraphWords(e.label) === decision);
  }
  if (match.length === 1) return describe(match, 'outgoing');
  if (match.length > 1)
    return {
      text: 'Several outgoing arrows have that label. Tap the destination you mean.',
      nodeIds: [],
      edgeIds: [],
    };
  return null;
}
