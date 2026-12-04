// @ts-check
import {
  bridgeAskExplain,
  bridgeAskDiagramWalk,
  bridgeResetDiagramWalk,
  bridgeCancelExplain,
  bridgeExplainAvailable,
} from './bridge.js';

/** @typedef {NonNullable<NonNullable<Window['specdown']>['askExplain']>} DesktopAsk */
/** @typedef {Parameters<DesktopAsk>[0]} NativeExplainRequest */
/** @typedef {Awaited<ReturnType<DesktopAsk>>} NativeExplainReply */
/** @type {Map<string, (reply: NativeExplainReply) => void>} */
const pendingIOSExplain = new Map();

// Only messages defined by the reader may be shown. A bridge exception can
// contain implementation details or text from the document.
const explainPublicErrors = new Set([
  'The explanation could not be verified against the selected sources. Try again.',
  'This answer couldn’t be matched to the document.',
  'This answer couldn’t be matched to the selected sources.',
  'The local answer could not be verified.',
  'The selected source or conversation exceeds the limits for a local explanation. Try a shorter selection.',
  'The source and conversation exceed the model’s context window. Select a shorter passage.',
  'The on-device model does not support this language.',
  'The on-device model could not complete this explanation. Try a shorter passage or a new question.',
  'The on-device model timed out.',
  'The local explanation timed out.',
  'This device does not support Apple Intelligence.',
  'Enable Apple Intelligence in Settings to use local explanations.',
  'The on-device model is getting ready. Try again after its download completes.',
  'The on-device language model is currently unavailable.',
  'Local explanations require iOS, iPadOS or macOS 26 or later.',
  "This build does not include Apple's on-device language model.",
  'On-device explanations are unavailable.',
  'Local explanations are unavailable.',
  'The local Mac reader is unavailable.',
  'An explanation is already in progress.',
]);

/** @param {unknown} error */
export function explainFailureMessage(error) {
  const message =
    error instanceof Error
      ? error.message.replace(
          /^Error invoking remote method 'ask-explain': Error: /,
          ''
        )
      : '';
  return explainPublicErrors.has(message)
    ? message
    : 'The on-device explanation could not be completed. Try again.';
}

/** @param {'explainAvailable'|'askExplain'|'askDiagramWalk'} action
 * @param {{requestId:string} | NativeExplainRequest} data
 * @param {AbortSignal} [signal]
 * @returns {Promise<NativeExplainReply>}
 */
function requestIOSExplain(action, data, signal) {
  const handler = window.webkit?.messageHandlers?.specdown;
  if (!handler)
    return Promise.reject(new Error('On-device explanations are unavailable.'));
  window.specdownExplainResult = (id, reply) =>
    pendingIOSExplain.get(id)?.(reply);
  return new Promise((resolve, reject) => {
    const cancel = () => {
      finish();
      try {
        handler.postMessage({
          action: 'cancelExplain',
          data: { requestId: data.requestId },
        });
      } finally {
        reject(
          signal?.aborted
            ? new DOMException('Stopped', 'AbortError')
            : new Error('The on-device model timed out.')
        );
      }
    };
    const timer = window.setTimeout(
      cancel,
      action === 'explainAvailable' ? 3500 : 120000
    );
    const finish = () => {
      clearTimeout(timer);
      pendingIOSExplain.delete(data.requestId);
      signal?.removeEventListener('abort', cancel);
    };
    if (signal?.aborted) {
      cancel();
      return;
    }
    signal?.addEventListener('abort', cancel, { once: true });
    pendingIOSExplain.set(data.requestId, (reply) => {
      finish();
      resolve(reply);
    });
    try {
      handler.postMessage({ action, data });
    } catch (error) {
      finish();
      reject(error);
    }
  });
}

let explainReason = '';
let explainRequestCounter = 0;

// Some WKWebView custom-scheme origins do not expose randomUUID.
function nextExplainRequestId() {
  return (
    crypto.randomUUID?.() ?? `explain-${Date.now()}-${++explainRequestCounter}`
  );
}

export function explainUnavailableReason() {
  return explainReason;
}

export async function explainAvailable() {
  explainReason = '';
  try {
    const reply = window.iosNative
      ? await requestIOSExplain('explainAvailable', {
          requestId: nextExplainRequestId(),
        })
      : await bridgeExplainAvailable();
    if (reply?.reason) explainReason = reply.reason;
    return reply?.available === true;
  } catch {
    return false;
  }
}

/** @param {Omit<NativeExplainRequest,'requestId'>} input
 * @param {AbortSignal} signal
 * @returns {Promise<{text:string, sourceIds:string[], needsClarification?:boolean, missingSubject?:string}>}
 */
export async function askExplain(input, signal) {
  signal.throwIfAborted();
  const requestId = nextExplainRequestId();
  // Only selected evidence, its origin, and the conversation enter the local model.
  // The native reader matches publisher labels locally. Link targets stay in the renderer.
  /** @type {NativeExplainRequest['excerpts']} */
  const excerpts = input.excerpts.map(
    ({ id, text, kind, format, diagramId, publisherLabel }) => {
      if (kind !== undefined && kind !== 'web' && kind !== 'document')
        throw new Error(
          'This answer couldn’t be matched to the selected sources.'
        );
      if (kind === 'web')
        return {
          id,
          text,
          kind,
          ...(publisherLabel ? { publisherLabel } : {}),
        };
      return format === 'mermaid-flowchart'
        ? { id, text, format, diagramId }
        : { id, text };
    }
  );
  const ids = new Set(excerpts.map(({ id }) => id));
  if (ids.size !== excerpts.length)
    throw new Error('This answer couldn’t be matched to the selected sources.');
  const request = {
    requestId,
    question: input.question,
    excerpts,
    history: input.history.map(({ role, text, sourceIds }) => ({
      role,
      text,
      ...(sourceIds ? { sourceIds: [...sourceIds] } : {}),
    })),
  };
  const cancel = () => bridgeCancelExplain(requestId);
  if (!window.iosNative)
    signal.addEventListener('abort', cancel, { once: true });
  try {
    const reply = window.iosNative
      ? await requestIOSExplain('askExplain', request, signal)
      : await bridgeAskExplain(request);
    signal.throwIfAborted();
    if (
      !reply ||
      reply.error ||
      !reply.text?.trim() ||
      !Array.isArray(reply.sourceIds)
    ) {
      throw new Error(reply?.error || 'The on-device model could not answer.');
    }
    if (reply.sourceIds.some((id) => !ids.has(id)))
      throw new Error(
        excerpts.some(({ kind }) => kind === 'web')
          ? 'This answer couldn’t be matched to the selected sources.'
          : 'This answer couldn’t be matched to the document.'
      );
    if (
      !reply.sourceIds.length &&
      typeof reply.missingSubject === 'string' &&
      reply.missingSubject.length > 0 &&
      reply.missingSubject.length <= 80 &&
      input.question.includes(reply.missingSubject)
    ) {
      return {
        text: `The selected passages do not mention “${reply.missingSubject}”.`,
        sourceIds: [],
        missingSubject: reply.missingSubject,
      };
    }
    if (!reply.sourceIds.length && reply.needsClarification === true)
      return {
        text: 'Which part of the previous answer or which source do you mean?',
        sourceIds: [],
        needsClarification: true,
      };
    if (!reply.sourceIds.length)
      return {
        text: 'The selected source does not answer this question.',
        sourceIds: [],
      };
    return { text: reply.text, sourceIds: [...new Set(reply.sourceIds)] };
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

/** A verified arrow can answer a relationship question, but it cannot prove a
 * duration, price, definition or other fact. Before asking the model to
 * interpret a paraphrase, require a request for a graph relationship. Literal
 * branches (including numbers and units) have already been tried by the viewer.
 * @param {string} question */
function asksForDiagramRelationship(question) {
  const text = question
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/[?.!]+$/, '')
    .replace(/\s+/g, ' ')
    .replace(/^(?:and |please |(?:can|could|would) you )+/, '')
    .replace(/^tell me /, '');
  if (
    /[?!;]/.test(text) ||
    /\b(?:and|or|but) (?:what|why|how|where|which|who|when)\b/.test(text) ||
    /\b(?:how (?:many|much|long|often|fast|quickly|expensive)|(?:the )?(?:most|least|fastest|slowest|cheapest|priciest))\b/.test(
      text
    )
  )
    return false;
  return [
    // "Where do arrivals come from?" and "Where does it end up on failure?"
    /^where\b.*\b(?:go|goes|going|come from|comes from|send|sent|leads?|connects?|flows?|routed?|ends? up|arrives?|originates?)\b/,
    // "Which connection would handle a failed lookup?"
    /^(?:which|what) (?:other |next )?(?:connections?|branches|branch|paths?|routes?|arrows?|steps?|nodes?|destinations?|sources?) (?:would |could |will |can |does |do )?(?:it |this |that |we )?(?:handles?|takes?|leads?|receives?|feeds?|provides?|supplies|follows?|precedes?|comes?|connects?|sends?|go(?:es)?|reaches?|links?|points?|is next|are next)\b/,
    /^(?:what|who) (?:directly )?(?:feeds?|sends?|receives?|follows?|precedes?|connects? to|points? to|leads? (?:in)?to|comes? (?:after|before|next))\b/,
    /^what (?:happens|comes) (?:after|before|next|from there)\b/,
    /^how\b.*\b(?:connect(?:s|ed)?|reach(?:es)?|get(?:s)? (?:to|from)|flow(?:s)? (?:to|from|through))\b/,
    /^(?:trace|follow|show(?: me)?|walk me through) (?:the |a |an |this |that |its |next |other )*(?:connections?|branches|branch|paths?|routes?|arrows?|steps?|inputs?|outputs?)\b/,
  ].some((pattern) => pattern.test(text));
}

/** Run a graph-only question. A missing or invalid result leaves the shared reader in control.
 * @param {Omit<Parameters<NonNullable<NonNullable<Window['specdown']>['askDiagramWalk']>>[0], 'requestId'>} input @param {AbortSignal} signal
 * @returns {Promise<{edgeIds:string[],anchorNodeId:string,direction:'incoming'|'outgoing'|'path'}|null>}
 */
export async function askDiagramWalk(input, signal) {
  signal.throwIfAborted();
  if (!asksForDiagramRelationship(input.question)) return null;
  const requestId = nextExplainRequestId();
  const request = {
    requestId,
    sessionId: input.sessionId,
    selectedNodeId: input.selectedNodeId,
    question: input.question,
    previousEdgeIds: input.previousEdgeIds || [],
    graph: {
      nodes: input.graph.nodes.map(({ id, label }) => ({ id, label })),
      edges: input.graph.edges.map(({ id, from, to, label }) => ({
        id,
        from,
        to,
        label,
      })),
    },
  };
  const cancel = () => bridgeCancelExplain(requestId);
  if (!window.iosNative)
    signal.addEventListener('abort', cancel, { once: true });
  try {
    const reply = window.iosNative
      ? await requestIOSExplain('askDiagramWalk', request, signal)
      : await bridgeAskDiagramWalk(request);
    signal.throwIfAborted();
    if (
      !reply?.direction ||
      !['incoming', 'outgoing', 'path'].includes(reply.direction) ||
      !Array.isArray(reply.edgeIds) ||
      !reply.edgeIds.length ||
      reply.edgeIds.length > 24 ||
      new Set(reply.edgeIds).size !== reply.edgeIds.length
    )
      return null;
    const allowed = new Set([input.selectedNodeId]);
    for (const e of input.graph.edges)
      if (request.previousEdgeIds.includes(e.id)) {
        allowed.add(e.from);
        allowed.add(e.to);
      }
    if (!reply.anchorNodeId || !allowed.has(reply.anchorNodeId)) return null;
    const edges = new Map(input.graph.edges.map((e) => [e.id, e]));
    let cursor = reply.anchorNodeId;
    for (const id of reply.edgeIds) {
      const e = edges.get(id);
      if (!e || (reply.direction === 'incoming' ? e.to : e.from) !== cursor)
        return null;
      if (reply.direction === 'path') cursor = e.to;
    }
    return {
      edgeIds: reply.edgeIds,
      anchorNodeId: reply.anchorNodeId,
      direction: reply.direction,
    };
  } catch {
    signal.throwIfAborted();
    return null;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

/** @param {string} sessionId */
export function resetDiagramWalk(sessionId) {
  if (window.iosNative)
    window.webkit?.messageHandlers?.specdown?.postMessage({
      action: 'resetDiagramWalk',
      data: { requestId: nextExplainRequestId(), sessionId },
    });
  else bridgeResetDiagramWalk(sessionId);
}
