const { TextDecoder } = require('node:util');
const { ReadableStream } = require('node:stream/web');
const { loadApp, loadHTML } = require('../helpers/loadApp');

function webTestBody(value, type, declared) {
  const bytes = Buffer.from(value);
  return {
    ok: true,
    headers: {
      get: (name) =>
        ({ 'content-type': type, 'content-length': declared })[name],
    },
    body: new ReadableStream({
      start(c) {
        c.enqueue(bytes);
        c.close();
      },
    }),
  };
}

beforeEach(() => {
  global.TextDecoder = TextDecoder;
  localStorage.setItem('visualTheme', 'default');
  loadHTML(document);
  loadApp(document);
  fetch.mockClear();
});

test('sends just the confirmed search and returns ranked, revision-pinned article extracts', async () => {
  const shown = '  Mercury & orbit?  ';
  const page = {
    title: 'Mercury',
    lastrevid: 701,
    index: 2,
    extract: 'Mercury orbits the Sun.',
  };
  fetch.mockResolvedValueOnce(
    webTestBody(
      JSON.stringify({
        query: {
          pages: [
            page,
            { ...page, title: 'Mercury orbit', index: 1, lastrevid: 702 },
            {
              ...page,
              lastrevid: 'not a revision',
              fullurl: 'https://example.com',
            },
          ],
        },
      }),
      'application/json; charset=utf-8'
    )
  );
  const hits = await searchExplainWeb(shown, {
    signal: new AbortController().signal,
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  const [raw, request] = fetch.mock.calls[0];
  const url = new URL(raw);
  expect(url.origin).toBe('https://en.wikipedia.org');
  expect(url.searchParams.get('gsrsearch')).toBe(shown.trim());
  expect(request).toMatchObject({
    method: 'GET',
    credentials: 'omit',
    mode: 'cors',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  });
  expect(request.body).toBeUndefined();
  expect(hits.map((h) => h.url)).toEqual([
    'https://en.wikipedia.org/w/index.php?oldid=702',
    'https://en.wikipedia.org/w/index.php?oldid=701',
  ]);
  expect(hits[1]).toMatchObject({
    publisher: 'Wikipedia',
    title: 'Mercury',
    text: 'Mercury orbits the Sun.',
  });
});

test('empty, invalid, and canceled searches never contact Wikipedia', async () => {
  const ctrl = new AbortController();
  for (const query of ['   ', 'x'.repeat(241)]) {
    await expect(
      searchExplainWeb(query, { signal: ctrl.signal })
    ).rejects.toThrow();
  }
  ctrl.abort();
  await expect(
    searchExplainWeb('Private draft', { signal: ctrl.signal })
  ).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

test('distinguishes an empty result from an unavailable search provider', async () => {
  const options = { signal: new AbortController().signal };
  fetch.mockResolvedValueOnce(
    webTestBody('{"batchcomplete":true}', 'application/json')
  );
  await expect(searchExplainWeb('unusualword', options)).resolves.toEqual([]);
  fetch.mockResolvedValueOnce(
    webTestBody('{"error":{"code":"maxlag"}}', 'application/json')
  );
  await expect(searchExplainWeb('term', options)).rejects.toThrow('Wikipedia');
});

test('a supplied page is read in isolation, ranked with the local draft, and never rendered', async () => {
  const address = 'https://example.org/guide';
  const markup =
    '<title>Planet guide</title><nav><p>hidden menu</p></nav><article><p>One planet.</p><p>Another planet.</p><p>Third planet.</p><p>Jupiter has rings.</p><p hidden>Hidden planet.</p><script>window.ragInjected=true;</script><img src="https://example.org/media.png"></article>';
  fetch.mockResolvedValueOnce(webTestBody(markup, 'text/html'));
  const hits = await readExplainWebPage(address, {
    signal: new AbortController().signal,
    question: 'Private question about Jupiter rings',
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe(address);
  expect(JSON.stringify(fetch.mock.calls)).not.toContain('Private question');
  expect(hits).toHaveLength(3);
  expect(hits[0]).toMatchObject({
    publisher: 'example.org',
    title: 'Planet guide',
    url: address,
    text: 'Jupiter has rings.',
  });
  expect(hits.map((h) => h.text)).toEqual([
    'Jupiter has rings.',
    'One planet.',
    'Another planet.',
  ]);
  expect(window.ragInjected).toBeUndefined();
  expect(
    document.querySelector('img[src="https://example.org/media.png"]')
  ).toBeNull();
});

test('rejects unsupported sources and unsafe addresses before or during streaming', async () => {
  const options = { signal: new AbortController().signal };
  for (const address of [
    'http://example.org',
    'file:///a',
    'https://secret@example.org',
    'https://127.0.0.1',
    'https://[::1]',
    'https://office.local',
    'https://example.org:123',
    'https://localhost',
  ]) {
    expect(explainWebPageHost(address)).toBe('');
    await expect(readExplainWebPage(address, options)).rejects.toThrow(
      'public HTTPS'
    );
  }
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(webTestBody('data', 'image/png'));
  await expect(
    readExplainWebPage('https://example.org/a', options)
  ).rejects.toThrow('file type');
  fetch.mockResolvedValueOnce(
    webTestBody('x'.repeat(1024 * 1024 + 1), 'text/plain', '1')
  );
  await expect(
    readExplainWebPage('https://example.org/a', options)
  ).rejects.toThrow('too large');
});
