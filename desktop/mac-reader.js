// One helper per trusted viewer page. Disposing the page kills both the speech
// synthesizer and local inference, including outstanding replies to old frames.
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');

const validId = (id) =>
  typeof id === 'string' &&
  id.length > 0 &&
  id.length <= 128 &&
  !/[^A-Za-z0-9_.:-]/.test(id);
const boundedText = (text, limit) =>
  typeof text === 'string' && text.length <= limit;
const unavailable = () => ({
  available: false,
  reason: 'The local Mac reader is unavailable.',
});

function explanationData(input) {
  if (
    !validId(input?.requestId) ||
    !Array.isArray(input.excerpts) ||
    input.excerpts.length < 1 ||
    input.excerpts.length > 24
  )
    return null;
  const excerpts = [];
  const ids = new Set();
  let total = 0;
  for (const entry of input.excerpts) {
    if (
      !validId(entry?.id) ||
      ids.has(entry.id) ||
      (entry.kind !== undefined &&
        entry.kind !== 'document' &&
        entry.kind !== 'web') ||
      (entry.publisherLabel !== undefined &&
        (entry.kind !== 'web' ||
          !boundedText(entry.publisherLabel, 120) ||
          !entry.publisherLabel.trim())) ||
      (entry.format !== undefined &&
        (entry.format !== 'mermaid-flowchart' ||
          entry.kind === 'web' ||
          !validId(entry.diagramId))) ||
      !boundedText(entry.text, 1000) ||
      !entry.text.trim()
    )
      return null;
    total += entry.text.length;
    if (total > 6000) return null;
    ids.add(entry.id);
    excerpts.push({
      id: entry.id,
      text: entry.text,
      ...(entry.kind ? { kind: entry.kind } : {}),
      ...(entry.publisherLabel ? { publisherLabel: entry.publisherLabel } : {}),
      ...(entry.format
        ? { format: entry.format, diagramId: entry.diagramId }
        : {}),
    });
  }
  const question = input.question ?? '';
  const history = input.history ?? [];
  if (
    !boundedText(question, 1000) ||
    !Array.isArray(history) ||
    history.length > 6 ||
    !history.every(
      (turn) =>
        ['user', 'assistant'].includes(turn?.role) &&
        boundedText(turn.text, 1000) &&
        (turn.sourceIds === undefined ||
          (turn.role === 'assistant' &&
            Array.isArray(turn.sourceIds) &&
            turn.sourceIds.length <= 24 &&
            new Set(turn.sourceIds).size === turn.sourceIds.length &&
            turn.sourceIds.every((id) => ids.has(id))))
    )
  )
    return null;
  return {
    excerpts,
    question,
    history: history.map(({ role, text, sourceIds }) => ({
      role,
      text,
      ...(sourceIds ? { sourceIds: [...sourceIds] } : {}),
    })),
  };
}

function diagramWalkData(input) {
  const graph = input?.graph;
  if (
    !validId(input?.requestId) ||
    !validId(input.sessionId) ||
    !boundedText(input.question, 1000) ||
    !input.question.trim() ||
    !Array.isArray(graph?.nodes) ||
    !graph.nodes.length ||
    graph.nodes.length > 120 ||
    !Array.isArray(graph.edges) ||
    !graph.edges.length ||
    graph.edges.length > 240
  )
    return null;
  let size = 0;
  const check = (value, allowEmpty = false) => {
    if (!boundedText(value, 200) || (!allowEmpty && !value.length))
      return false;
    size += value.length;
    return true;
  };
  const nodes = [],
    edges = [],
    nodeIds = new Set(),
    edgeIds = new Set();
  for (const node of graph.nodes) {
    if (!check(node?.id) || !check(node.label) || nodeIds.has(node.id))
      return null;
    nodes.push({ id: node.id, label: node.label });
    nodeIds.add(node.id);
  }
  for (const edge of graph.edges) {
    if (
      !check(edge?.id) ||
      !check(edge.from) ||
      !check(edge.to) ||
      !check(edge.label, true) ||
      !nodeIds.has(edge.from) ||
      !nodeIds.has(edge.to) ||
      edgeIds.has(edge.id)
    )
      return null;
    edges.push({
      id: edge.id,
      from: edge.from,
      to: edge.to,
      label: edge.label,
    });
    edgeIds.add(edge.id);
  }
  const previous = input.previousEdgeIds ?? [];
  if (
    size > 48000 ||
    !nodeIds.has(input.selectedNodeId) ||
    !Array.isArray(previous) ||
    previous.length > 24 ||
    !previous.every((id) => edgeIds.has(id))
  )
    return null;
  return {
    graph: { nodes, edges },
    selectedNodeId: input.selectedNodeId,
    previousEdgeIds: [...previous],
    sessionId: input.sessionId,
    question: input.question,
  };
}

function createMacReader(executable, emit, spawnHelper = spawn) {
  let child;
  let activeSpeech;
  let inquiry;
  let availability;
  let voiceCatalog;
  let disposed = false;

  function settle(request, result, error) {
    if (!request) return;
    clearTimeout(request.timer);
    if (request === inquiry) inquiry = null;
    if (request === availability) availability = null;
    if (request === voiceCatalog) voiceCatalog = null;
    if (error) request.reject(new Error(error));
    else request.resolve(result);
  }

  function closeHelper() {
    const previous = child;
    child = null;
    previous?.kill();
    if (activeSpeech) {
      const last = activeSpeech;
      activeSpeech = null;
      if (!disposed) emit({ ...last, type: 'error' });
    }
    settle(availability, unavailable());
    settle(voiceCatalog, null, 'The local Mac voices are unavailable.');
    settle(inquiry, null, 'The local Mac reader is unavailable.');
  }

  function receive(message) {
    const event = message?.event;
    if (
      event &&
      activeSpeech &&
      activeSpeech.sessionId === event.sessionId &&
      activeSpeech?.sentenceId === event.sentenceId &&
      ['start', 'end', 'interrupted', 'error'].includes(event.type)
    ) {
      const current = activeSpeech;
      if (event.type !== 'start') activeSpeech = null;
      const noVoice = event.type === 'error' && event.reason === 'no-voice';
      emit({
        ...current,
        type: event.type,
        ...(noVoice ? { reason: 'no-voice' } : {}),
      });
    }
    const result = message?.result;
    if (!result || !validId(message.requestId)) return;
    if (message.requestId === availability?.id) {
      settle(availability, {
        available: result.available === true,
        ...(boundedText(result.reason, 500) ? { reason: result.reason } : {}),
      });
    } else if (message.requestId === voiceCatalog?.id) {
      const voices = result.voices;
      const valid =
        Array.isArray(voices) &&
        voices.every(
          (voice) =>
            boundedText(voice?.id, 512) &&
            voice.id.length > 0 &&
            boundedText(voice.name, 256) &&
            boundedText(voice.language, 128) &&
            ['default', 'enhanced', 'premium'].includes(voice.quality)
        );
      if (valid)
        settle(
          voiceCatalog,
          voices.map(({ id, name, language, quality }) => ({
            id,
            name,
            language,
            quality,
          }))
        );
      else
        settle(
          voiceCatalog,
          null,
          'The local Mac voice list could not be read.'
        );
    } else if (message.requestId === inquiry?.id) {
      if (boundedText(result.error, 500) && result.error)
        settle(inquiry, null, result.error);
      else if (inquiry.walkEdges) {
        const ids = result.edgeIds;
        const valid =
          Array.isArray(ids) &&
          ids.length > 0 &&
          ids.length <= 24 &&
          ids.every((id) => inquiry.walkEdges.has(id)) &&
          inquiry.anchors.has(result.anchorNodeId) &&
          ['incoming', 'outgoing', 'path'].includes(result.direction);
        settle(
          inquiry,
          valid
            ? {
                edgeIds: ids,
                anchorNodeId: result.anchorNodeId,
                direction: result.direction,
              }
            : {}
        );
      } else if (
        boundedText(result.text, 4000) &&
        result.text.trim() &&
        Array.isArray(result.sourceIds) &&
        result.sourceIds.length <= 24 &&
        result.sourceIds.every((id) => inquiry.sourceIds.has(id))
      ) {
        settle(inquiry, {
          text: result.text,
          sourceIds: result.sourceIds,
          ...(!result.sourceIds.length &&
          typeof result.missingSubject === 'string' &&
          boundedText(result.missingSubject, 80)
            ? { missingSubject: result.missingSubject }
            : {}),
          ...(!result.sourceIds.length && result.needsClarification === true
            ? { needsClarification: true }
            : {}),
        });
      } else settle(inquiry, null, 'The local answer could not be verified.');
    }
  }

  function openHelper() {
    if (disposed) throw new Error('The reader has closed.');
    if (child) return child;
    const proc = spawnHelper(executable, [], {
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    child = proc;
    // Broken stdin can emit a separate EPIPE after exit. A late error from an
    // old process must never clear a newer request or become an uncaught event.
    const failed = () => {
      if (child === proc) closeHelper();
    };
    proc.on('error', failed);
    proc.on('close', failed);
    proc.stdin.on('error', failed);
    proc.stdout.on('error', failed);
    let buffer = '';
    proc.stdout.setEncoding('utf8').on('data', (chunk) => {
      if (child !== proc) return;
      buffer += chunk;
      let end;
      try {
        while ((end = buffer.indexOf('\n')) !== -1) {
          if (end > 128 * 1024) throw new Error('Oversize response.');
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 1);
          receive(JSON.parse(line));
        }
        if (buffer.length > 128 * 1024) failed();
      } catch {
        failed();
      }
    });
    return proc;
  }

  function write(action, data) {
    const proc = openHelper();
    if (proc.stdin.writableLength > 128 * 1024)
      throw new Error('The local Mac reader is busy.');
    // Foundation's async lines parser also recognizes Unicode line separators.
    const line = JSON.stringify({ action, data }).replace(
      /[\u0085\u2028\u2029]/g,
      (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')
    );
    proc.stdin.write(line + '\n');
  }

  function speech(input) {
    if (!validId(input?.sessionId) || !validId(input.sentenceId)) return false;
    const ids = { sessionId: input.sessionId, sentenceId: input.sentenceId };
    if (input.action === 'stop') {
      if (
        activeSpeech?.sessionId !== ids.sessionId ||
        activeSpeech.sentenceId !== ids.sentenceId
      )
        return true;
      activeSpeech = null;
      try {
        write('speech', { action: 'stop', ...ids });
      } catch {
        closeHelper();
      }
      return true;
    }
    const rate = input.rate ?? 1;
    if (
      !['speak', 'preview'].includes(input.action) ||
      (input.action === 'speak' &&
        (!boundedText(input.text, 500) || !input.text.trim())) ||
      ((input.action === 'preview' || input.voiceId !== undefined) &&
        !boundedText(input.voiceId, 512)) ||
      !Number.isFinite(rate) ||
      rate < 0.75 ||
      rate > 2
    )
      return false;
    activeSpeech = ids;
    try {
      write('speech', {
        action: input.action,
        ...ids,
        rate,
        ...(input.action === 'speak' ? { text: input.text } : {}),
        ...(input.voiceId !== undefined ? { voiceId: input.voiceId } : {}),
      });
      return true;
    } catch {
      closeHelper();
      return false;
    }
  }

  function request(action, data, clientId) {
    const id = randomUUID();
    const pending = {
      ...Promise.withResolvers(),
      id,
      clientId,
      sourceIds: new Set(data.excerpts?.map((e) => e.id)),
    };
    if (action === 'askDiagramWalk') {
      pending.walkSession = data.sessionId;
      pending.walkEdges = new Set(data.graph.edges.map((e) => e.id));
      pending.anchors = new Set(data.graph.nodes.map((n) => n.id));
    }
    if (action === 'explainAvailable') availability = pending;
    else if (action === 'listVoices') voiceCatalog = pending;
    else inquiry = pending;
    pending.timer = setTimeout(
      () => {
        if (pending === inquiry) {
          settle(pending, null, 'The local explanation timed out.');
          try {
            write('cancelExplain', { requestId: id });
          } catch {
            closeHelper();
          }
        } else if (pending === voiceCatalog) {
          settle(pending, null, 'The local Mac voice list timed out.');
        } else settle(pending, unavailable());
      },
      pending === inquiry ? 120000 : 10000
    );
    try {
      write(action, { ...data, requestId: id });
    } catch {
      closeHelper();
    }
    return pending.promise;
  }

  return {
    speech,
    listVoices: () => voiceCatalog?.promise || request('listVoices', {}),
    explainAvailable: () =>
      availability?.promise || request('explainAvailable', {}),
    askExplain(input) {
      const data = explanationData(input);
      if (!data)
        return Promise.reject(new Error('Invalid explanation request.'));
      if (inquiry)
        return Promise.reject(
          new Error('An explanation is already in progress.')
        );
      return request('askExplain', data, input.requestId);
    },
    askDiagramWalk(input) {
      const data = diagramWalkData(input);
      if (!data || inquiry) return Promise.resolve({});
      return request('askDiagramWalk', data, input.requestId);
    },
    resetDiagramWalk(sessionId) {
      if (!validId(sessionId) || !child) return false;
      if (inquiry?.walkSession === sessionId) settle(inquiry, {});
      try {
        write('resetDiagramWalk', { requestId: randomUUID(), sessionId });
        return true;
      } catch {
        closeHelper();
        return false;
      }
    },
    cancelExplain(clientId) {
      if (!inquiry || inquiry.clientId !== clientId) return false;
      const id = inquiry.id;
      settle(inquiry, null, 'Explanation cancelled.');
      try {
        write('cancelExplain', { requestId: id });
      } catch {
        closeHelper();
      }
      return true;
    },
    dispose() {
      disposed = true;
      closeHelper();
    },
  };
}

module.exports = { createMacReader };
