const { loadApp, loadHTML } = require('../helpers/loadApp');

const input = {
  excerpts: [{ id: 'b1', text: 'The client retries twice.' }],
  question: 'How many retries?',
  history: [],
};

beforeEach(() => {
  loadHTML(document);
  loadApp(document);
});
afterEach(() => {
  delete window.iosNative;
  delete window.webkit;
  delete window.specdown;
  delete window.specdownExplainResult;
});

it('displays the Mac model availability reason and rejects an out-of-scope citation', async () => {
  window.specdown = {
    explainAvailable: async () => ({
      available: false,
      reason: 'The model is downloading.',
    }),
    askExplain: async () => ({ text: 'A claim.', sourceIds: ['wrong'] }),
  };
  expect(await explainAvailable()).toBe(false);
  expect(explainUnavailableReason()).toBe('The model is downloading.');
  await expect(askExplain(input, new AbortController().signal)).rejects.toThrow(
    'matched'
  );
});

it('discards ungrounded answer text for a zero-evidence response', async () => {
  window.specdown = {
    askExplain: async () => ({ text: 'Unknown claim', sourceIds: [] }),
  };
  const reply = await askExplain(input, new AbortController().signal);
  expect(reply.text).toMatch(/does not answer/);
  expect(reply.sourceIds).toEqual([]);
});

it('identifies an absent subject without displaying unverified model prose', async () => {
  window.specdown = {
    askExplain: async () => ({
      text: 'An old answer.',
      sourceIds: [],
      missingSubject: 'Zephyr',
    }),
  };
  const question = { ...input, question: 'What is Zephyr?' };
  await expect(
    askExplain(question, new AbortController().signal)
  ).resolves.toEqual({
    text: 'The selected passages do not mention “Zephyr”.',
    sourceIds: [],
    missingSubject: 'Zephyr',
  });
  await expect(
    askExplain(
      { ...input, question: 'What is Harbor?' },
      new AbortController().signal
    )
  ).resolves.toEqual({
    text: 'The selected source does not answer this question.',
    sourceIds: [],
  });
});

it('asks for clarification without displaying an unsupported statement', async () => {
  window.specdown = {
    askExplain: async () => ({
      text: 'An invented claim',
      sourceIds: [],
      needsClarification: true,
    }),
  };
  const reply = await askExplain(input, new AbortController().signal);
  expect(reply).toEqual({
    text: 'Which part of the previous answer or which source do you mean?',
    sourceIds: [],
    needsClarification: true,
  });
});

it('cancels a pending iOS request and ignores its late answer', async () => {
  window.iosNative = true;
  const postMessage = jest.fn();
  window.webkit = { messageHandlers: { specdown: { postMessage } } };
  const controller = new AbortController();
  const answer = askExplain(input, controller.signal);
  const id = postMessage.mock.calls[0][0].data.requestId;
  controller.abort();
  await expect(answer).rejects.toMatchObject({ name: 'AbortError' });
  expect(postMessage).toHaveBeenCalledWith({
    action: 'cancelExplain',
    data: { requestId: id },
  });
  const next = askExplain(input, new AbortController().signal);
  const nextId = postMessage.mock.lastCall[0].data.requestId;
  expect(id).not.toBe(nextId);
  window.specdownExplainResult(id, { text: 'Stale', sourceIds: ['b1'] });
  window.specdownExplainResult(nextId, { text: 'Twice.', sourceIds: ['b1'] });
  await expect(next).resolves.toEqual({ text: 'Twice.', sourceIds: ['b1'] });
});

it.each([
  'The source and conversation exceed the model’s context window. Select a shorter passage.',
  'The selected source or conversation exceeds the limits for a local explanation. Try a shorter selection.',
  'The on-device model does not support this language.',
  'The on-device model timed out.',
  'The on-device model is getting ready. Try again after its download completes.',
])('keeps the app-defined iOS explanation failure: %s', async (message) => {
  window.iosNative = true;
  window.webkit = {
    messageHandlers: {
      specdown: {
        postMessage: ({ data }) =>
          window.specdownExplainResult(data.requestId, { error: message }),
      },
    },
  };
  await expect(
    askExplain(input, new AbortController().signal).catch(explainFailureMessage)
  ).resolves.toBe(message);
});

it('recognizes only exact public messages inside the Electron request error', () => {
  const prefix = "Error invoking remote method 'ask-explain': Error: ";
  const known = 'The local explanation timed out.';
  expect(explainFailureMessage(new Error(prefix + known))).toBe(known);
  expect(
    explainFailureMessage(new Error(prefix + known + ' Debug details'))
  ).toBe('The on-device explanation could not be completed. Try again.');
});

it.each(['Mac', 'iOS'])(
  'sends only selected passage data and origin, and returns verified IDs in citation order on %s',
  async (platform) => {
    const web = {
      id: 'web-1',
      kind: 'web',
      text: 'Quartz holds reservations for 47 minutes.',
      url: 'https://atlas.org/guide',
      publisher: 'Atlas Press',
      title: 'Guide',
    };
    const previous = {
      role: 'assistant',
      text: 'Quartz.',
      sourceIds: ['web-1', 'b1'],
    };
    const mixed = {
      ...input,
      excerpts: [
        { ...input.excerpts[0], kind: 'document', reveal: () => {} },
        web,
      ],
      history: [{ ...previous, url: web.url }],
    };
    const respond = jest.fn(() => ({
      text: 'The two sources give different times.',
      sourceIds: ['web-1', 'b1', 'web-1'],
      url: 'https://unverified.org',
    }));
    const capture = jest.fn();
    if (platform === 'Mac') {
      window.specdown = {
        askExplain: async (request) => {
          capture(request);
          return respond();
        },
      };
    } else {
      window.iosNative = true;
      window.webkit = {
        messageHandlers: {
          specdown: {
            postMessage: ({ data }) => {
              capture(data);
              window.specdownExplainResult(data.requestId, respond());
            },
          },
        },
      };
    }
    const actual = await askExplain(mixed, new AbortController().signal);
    expect(capture.mock.lastCall[0]).toEqual({
      requestId: expect.any(String),
      question: input.question,
      excerpts: [
        input.excerpts[0],
        { id: web.id, text: web.text, kind: 'web' },
      ],
      history: [previous],
    });
    expect(actual).toEqual({
      text: 'The two sources give different times.',
      sourceIds: ['web-1', 'b1'],
    });
  }
);

it('rejects an ambiguous passage ID and an unknown source kind before sending', async () => {
  window.specdown = { askExplain: jest.fn() };
  const doc = input.excerpts[0];
  for (const excerpts of [
    [doc, { ...doc, kind: 'web' }],
    [{ ...doc, kind: 'unknown' }],
  ]) {
    await expect(
      askExplain({ ...input, excerpts }, new AbortController().signal)
    ).rejects.toThrow('selected sources');
  }
  expect(window.specdown.askExplain).not.toHaveBeenCalled();
});

it('rejects citations to unchecked web passages', async () => {
  window.specdown = {
    askExplain: async () => ({ text: 'A claim.', sourceIds: ['unused-web'] }),
  };
  const mixed = {
    ...input,
    excerpts: [
      ...input.excerpts,
      { id: 'selected-web', text: 'Evidence.', kind: 'web' },
    ],
  };
  await expect(askExplain(mixed, new AbortController().signal)).rejects.toThrow(
    'matched to the selected sources'
  );
});

const nativeWalkInput = {
  sessionId: 'testchart',
  selectedNodeId: 'source',
  question: 'Which path comes next?',
  graph: {
    nodes: ['source', 'middle', 'target'].map((id) => ({ id, label: id })),
    edges: [
      { id: 'first', from: 'source', to: 'middle', label: 'hit' },
      { id: 'second', from: 'middle', to: 'target', label: '' },
    ],
  },
};

it('accepts a verified ordered path and rejects reversed, incomplete or foreign tool replies', async () => {
  const ask = jest.fn();
  window.specdown = { askDiagramWalk: ask };
  const signal = new AbortController().signal;
  const valid = {
    direction: 'path',
    anchorNodeId: 'source',
    edgeIds: ['first', 'second'],
  };
  ask.mockResolvedValueOnce(valid);
  expect(await askDiagramWalk(nativeWalkInput, signal)).toEqual(valid);
  for (const invalid of [
    { ...valid, edgeIds: ['second', 'first'] },
    { ...valid, edgeIds: ['first', 'alien'] },
    { ...valid, anchorNodeId: 'middle', edgeIds: ['second'] },
    { ...valid, direction: 'incoming' },
    { ...valid, edgeIds: [] },
    {},
  ]) {
    ask.mockResolvedValueOnce(invalid);
    expect(await askDiagramWalk(nativeWalkInput, signal)).toBeNull();
  }
});
