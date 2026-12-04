// @ts-check
import {
  bindDiagramWalk,
  describeDiagramWalk,
  resolveDiagramWalk,
} from './diagram-walk-graph.js';
import {
  askDiagramWalk,
  resetDiagramWalk,
} from '../platform/explain-provider.js';

/** @typedef {NonNullable<Awaited<ReturnType<typeof bindDiagramWalk>>>} WalkBinding */
/** @typedef {NonNullable<ReturnType<typeof describeDiagramWalk>>} WalkRoute */

let nextDiagramWalkSession = 0;
/** @type {WeakSet<SVGSVGElement>} */
const inlineWalkSVGs = new WeakSet();
/** Preserve Mermaid's accessible attributes when cloning into a static presentation or export.
 * @type {WeakMap<Element, (string|null)[]>} */
const walkOriginalAttributes = new WeakMap();
const walkButtonAttributes = [
  'role',
  'tabindex',
  'aria-label',
  'aria-pressed',
  'data-walk-node',
];

/** @template {SVGElement} T @param {T} svg @returns {T} */
export function cloneStaticDiagram(svg) {
  const clone = /** @type {T} */ (svg.cloneNode(true));
  const originals = svg.querySelectorAll('[data-walk-node]');
  clone.querySelectorAll('[data-walk-node]').forEach((node, index) => {
    const values = walkOriginalAttributes.get(originals[index]);
    if (!values) return;
    walkButtonAttributes.forEach((name, i) => {
      if (values[i] === null) node.removeAttribute(name);
      else node.setAttribute(name, values[i]);
    });
  });
  clone
    .querySelectorAll('[data-walk-active], [data-walk-edge]')
    .forEach((el) => {
      el.removeAttribute('data-walk-active');
      el.removeAttribute('data-walk-edge');
    });
  return clone;
}

/** Bind to the displayed SVG only. A drag or pinch must remain a pan/zoom gesture.
 * @param {SVGSVGElement} svg @param {WalkBinding} binding
 * @param {(nodeId:string)=>void} activate */
function wireWalkTargets(svg, binding, activate) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const labels = new Map(binding.graph.nodes.map((n) => [n.id, n.label]));
  for (const [id, target] of binding.nodeElements) {
    walkOriginalAttributes.set(
      target,
      walkButtonAttributes.map((name) => target.getAttribute(name))
    );
    target.setAttribute('data-walk-node', id);
    target.setAttribute('role', 'button');
    target.setAttribute('tabindex', '0');
    target.setAttribute('aria-label', 'Walk through ' + labels.get(id));
  }
  let x = 0,
    y = 0,
    dragged = false;
  svg.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isPrimary) {
        dragged = true;
        return;
      }
      dragged = false;
      x = event.clientX;
      y = event.clientY;
    },
    { ...options, capture: true }
  );
  svg.addEventListener(
    'pointermove',
    (event) => {
      if (event.buttons && Math.hypot(event.clientX - x, event.clientY - y) > 7)
        dragged = true;
    },
    options
  );
  svg.addEventListener(
    'pointercancel',
    () => {
      dragged = true;
    },
    options
  );
  svg.addEventListener(
    'click',
    (event) => {
      const id = binding.nodeAt(event.target);
      if (
        !id ||
        (event.target instanceof Element && event.target.closest('a[href]'))
      )
        return;
      event.stopPropagation();
      if (event.detail && dragged) return;
      activate(id);
    },
    options
  );
  svg.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const id = binding.nodeAt(event.target);
      if (
        !id ||
        (event.target instanceof Element && event.target.closest('a[href]'))
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) activate(id);
    },
    options
  );
  return () => controller.abort();
}

/** @param {SVGSVGElement} svg @param {(id:string)=>void} open */
export async function installInlineDiagramWalk(svg, open) {
  if (inlineWalkSVGs.has(svg)) return;
  inlineWalkSVGs.add(svg);
  const binding = await bindDiagramWalk(
    svg.getAttribute('data-mermaid-source') || '',
    svg
  );
  if (binding && svg.isConnected) wireWalkTargets(svg, binding, open);
}

/** @param {HTMLElement} overlay @param {SVGSVGElement} svg @param {WalkBinding} binding
 * @param {string | undefined} initialNode @param {()=>boolean} current
 * @param {(targets:Element[])=>void} reveal */
function renderWalkPanel(overlay, svg, binding, initialNode, current, reveal) {
  const panel = document.createElement('section');
  panel.className = 'diagram-walk-panel';
  panel.setAttribute('aria-label', 'Diagram walkthrough');
  const heading = document.createElement('strong');
  heading.className = 'diagram-walk-topic';
  heading.textContent = 'Tap a node to trace a path.';
  const actions = document.createElement('div');
  actions.className = 'diagram-walk-actions';
  const head = document.createElement('div');
  head.className = 'diagram-walk-header';
  head.append(heading, actions);
  const status = document.createElement('p');
  status.className = 'diagram-walk-answer';
  status.setAttribute('role', 'status');
  const form = document.createElement('form');
  form.className = 'diagram-walk-form';
  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'Ask about this path';
  input.setAttribute('aria-label', input.placeholder);
  input.maxLength = 500;
  input.enterKeyHint = 'send';
  const send = document.createElement('button');
  send.type = 'submit';
  send.textContent = 'Send';
  send.disabled = true;
  // A pointer tap on Send must not move focus away from a software keyboard.
  send.addEventListener('pointerdown', (event) => {
    if (document.activeElement === input) event.preventDefault();
  });
  form.append(input, send);
  panel.append(head, status, form);
  const diagramArea = overlay.querySelector('.fullscreen-diagram-wrapper');
  diagramArea?.after(panel);
  overlay.classList.add('diagram-walk-enabled');
  const labels = new Map(binding.graph.nodes.map((n) => [n.id, n.label]));
  for (const [edgeId, element] of binding.edgeElements)
    element.setAttribute('data-walk-edge', edgeId);
  let selected = '',
    session = '';
  /** @type {string[]} */
  let previousEdges = [];
  /** @type {AbortController | null} */
  let pending = null;
  /** @type {Element[]} */
  let highlighted = [];

  function updateControls() {
    actions.hidden = !selected;
    form.hidden = !selected;
    send.disabled = !!pending || !input.value.trim();
  }
  /** @param {WalkRoute | null} route */
  function showRoute(route) {
    for (const element of highlighted)
      element.removeAttribute('data-walk-active');
    const nodeIds = route?.nodeIds.length ? route.nodeIds : [selected];
    highlighted = [];
    for (const id of nodeIds) {
      const node = binding.nodeElements.get(id);
      if (!node) continue;
      node.setAttribute('data-walk-active', 'node');
      highlighted.push(node);
    }
    for (const id of route?.edgeIds || []) {
      const edge = binding.edgeElements.get(id);
      if (!edge) continue;
      edge.setAttribute('data-walk-active', 'edge');
      highlighted.push(edge);
    }
    previousEdges = route?.edgeIds || [];
    if (route) status.textContent = route.text;
    reveal(highlighted);
  }
  function cancelPending() {
    pending?.abort();
    pending = null;
  }
  /** @param {string} id */
  function selectNode(id) {
    if (!current() || !labels.has(id)) return;
    cancelPending();
    if (session) resetDiagramWalk(session);
    binding.nodeElements.get(selected)?.setAttribute('aria-pressed', 'false');
    selected = id;
    session = 'diagram-walk-' + Date.now() + '-' + ++nextDiagramWalkSession;
    binding.nodeElements.get(id)?.setAttribute('aria-pressed', 'true');
    heading.textContent = labels.get(id) || id;
    status.textContent = '';
    input.value = '';
    updateControls();
    showRoute(null);
  }
  for (const direction of /** @type {const} */ (['incoming', 'outgoing'])) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = direction === 'incoming' ? 'Incoming' : 'Outgoing';
    button.addEventListener('click', () => {
      if (!current()) return;
      cancelPending();
      const ids = binding.graph.edges
        .filter((e) => (direction === 'incoming' ? e.to : e.from) === selected)
        .map((e) => e.id);
      const route = describeDiagramWalk(
        binding.graph,
        selected,
        ids,
        direction
      );
      showRoute(route);
      if (!route)
        status.textContent =
          'No ' + direction + ' connection is available for this node.';
      updateControls();
    });
    actions.append(button);
  }
  input.addEventListener('input', updateControls);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || !current() || pending || !selected) return;
    const request = new AbortController();
    pending = request;
    input.value = '';
    updateControls();
    status.textContent = 'Tracing the path…';
    try {
      let route = resolveDiagramWalk(
        binding.graph,
        selected,
        question,
        previousEdges
      );
      if (!route) {
        const result = await askDiagramWalk(
          {
            sessionId: session,
            graph: binding.graph,
            question,
            selectedNodeId: selected,
            previousEdgeIds: previousEdges,
          },
          request.signal
        );
        if (!current() || request.signal.aborted) return;
        if (result)
          route = describeDiagramWalk(
            binding.graph,
            result.anchorNodeId,
            result.edgeIds,
            result.direction
          );
      }
      showRoute(route);
      if (!route)
        status.textContent =
          'Couldn’t trace a path for that question. This walkthrough shows how nodes connect. Try asking which step comes next.';
    } catch {
      if (!current() || request.signal.aborted) return;
      showRoute(null);
      status.textContent =
        'Couldn’t trace that path. Try Incoming or Outgoing.';
    } finally {
      if (pending === request) pending = null;
      updateControls();
    }
  });

  const unwire = wireWalkTargets(svg, binding, selectNode);
  const viewport = window.visualViewport;
  function fitViewport() {
    if (!viewport) return;
    overlay.classList.toggle('diagram-walk-short', viewport.height < 320);
    overlay.style.setProperty('--diagram-walk-top', viewport.offsetTop + 'px');
    overlay.style.setProperty(
      '--diagram-walk-left',
      viewport.offsetLeft + 'px'
    );
    overlay.style.setProperty('--diagram-walk-height', viewport.height + 'px');
    overlay.style.setProperty('--diagram-walk-width', viewport.width + 'px');
  }
  viewport?.addEventListener('resize', fitViewport);
  viewport?.addEventListener('scroll', fitViewport);
  fitViewport();
  updateControls();
  if (initialNode) selectNode(initialNode);
  return {
    refit: () => {
      if (highlighted.length) reveal(highlighted);
      return highlighted.length > 0;
    },
    dispose: () => {
      cancelPending();
      if (session) resetDiagramWalk(session);
      unwire();
      viewport?.removeEventListener('resize', fitViewport);
      viewport?.removeEventListener('scroll', fitViewport);
      overlay.classList.remove('diagram-walk-enabled', 'diagram-walk-short');
      for (const property of ['height', 'width', 'top', 'left'])
        overlay.style.removeProperty('--diagram-walk-' + property);
      panel.remove();
    },
  };
}

/** @param {HTMLElement} overlay @param {SVGSVGElement} svg @param {string|undefined} nodeId
 * @param {()=>boolean} current @param {(targets:Element[])=>void} reveal */
export async function openDiagramWalk(overlay, svg, nodeId, current, reveal) {
  const binding = await bindDiagramWalk(
    svg.getAttribute('data-mermaid-source') || '',
    svg
  );
  if (!binding || !current()) return;
  return renderWalkPanel(overlay, svg, binding, nodeId, current, reveal);
}
