import { readLimitedTextResponse } from '../core/document-limits.js';

/** @typedef {{title:string, publisher:string, url:string, text:string}} ExplainWebResult */
const explainWebPassageChars = 800;

/** Parse only reader-entered HTTPS addresses with a public-looking DNS name.
 * Fetch stays in the renderer, subject to ordinary browser network controls.
 * @param {string} input */
function parseExplainWebPage(input) {
  try {
    const value = input.trim();
    if (
      value.length > 2048 ||
      !/^https:\/\//i.test(value) ||
      /[\\\s]/.test(value)
    )
      return null;
    const url = new URL(value);
    const host = url.hostname;
    if (
      url.username ||
      url.password ||
      url.port ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]+$/i.test(host) ||
      /\.(?:localhost|local|internal|intranet|lan|home|arpa|onion|test|invalid)$/i.test(
        host
      )
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

/** @param {string} address */
export function explainWebPageHost(address) {
  return parseExplainWebPage(address)?.hostname || '';
}

/** @param {URL} url @param {AbortSignal} signal @param {string[]} allowedTypes
 * @param {number} byteLimit @param {Record<string,string>} [headers] */
async function fetchExplainWebText(
  url,
  signal,
  allowedTypes,
  byteLimit,
  headers = {}
) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.throwIfAborted();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 15000);
  try {
    const response = await fetch(url.href, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: { Accept: allowedTypes.join(', '), ...headers },
      signal: controller.signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('The source could not be retrieved.');
    }
    const type = (response.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!allowedTypes.includes(type)) {
      await response.body?.cancel();
      throw new Error('The source returned an unsupported file type.');
    }
    const body = await readLimitedTextResponse(
      response,
      byteLimit,
      'The source is too large to use in Explain.'
    );
    return { body, type };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

/** Return only characters present in the source, ending on a word when possible.
 * @param {string} input */
function explainWebPassage(input) {
  const clean = input.replace(/\s+/g, ' ').trim();
  if (clean.length <= explainWebPassageChars) return clean;
  const edge = clean.lastIndexOf(' ', explainWebPassageChars);
  return clean.slice(
    0,
    edge > explainWebPassageChars / 2 ? edge : explainWebPassageChars
  );
}

/** Rank windows using only the draft already on this device. Source order
 * breaks ties, including when the reader hasn't typed a question yet.
 * @param {string[]} paragraphs @param {string} question */
function rankExplainWebParagraphs(paragraphs, question) {
  const terms = [
    ...new Set(
      question
        .slice(0, 1000)
        .toLowerCase()
        .match(/[\p{L}\p{N}]{3,}/gu) || []
    ),
  ];
  /** @type {Map<string, number>} */
  const scores = new Map();
  for (const paragraph of paragraphs) {
    const clean = paragraph.replace(/\s+/g, ' ').trim();
    for (let offset = 0; offset < clean.length;) {
      const candidate = explainWebPassage(
        clean.slice(offset, offset + explainWebPassageChars + 1)
      );
      if (!candidate) break;
      const words = new Set(
        candidate.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
      );
      scores.set(candidate, terms.filter((term) => words.has(term)).length);
      offset += candidate.length;
      while (clean[offset] === ' ') offset++;
    }
  }
  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([passage]) => passage);
}

/** Only the text typed and submitted in the Wikipedia field enters this request.
 * @param {string} input @param {{signal:AbortSignal}} options @returns {Promise<ExplainWebResult[]>} */
export async function searchExplainWeb(input, { signal }) {
  const query = input.trim();
  if (!query || query.length > 240)
    throw new Error('Enter a search of 1 to 240 characters.');
  const api = new URL('https://en.wikipedia.org/w/api.php');
  api.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '0',
    gsrlimit: '3',
    prop: 'extracts|info',
    explaintext: '1',
    exintro: '1',
    exchars: '800',
    exlimit: '3',
  }).toString();
  const { body } = await fetchExplainWebText(
    api,
    signal,
    ['application/json'],
    96 * 1024,
    { 'Api-User-Agent': 'SpecDown/1.0 (https://github.com/cbremer/specdown)' }
  );
  const response = JSON.parse(body);
  if (
    !response ||
    response.error ||
    (!response.query && !response.batchcomplete)
  ) {
    throw new Error('Wikipedia could not complete this search.');
  }
  if (!response.query) return [];
  if (!Array.isArray(response.query.pages))
    throw new Error('Wikipedia returned an unreadable response.');
  /** @type {Array<{index:number,result:ExplainWebResult}>} */
  const hits = [];
  for (const page of response.query.pages.slice(0, 3)) {
    if (
      !page ||
      !Number.isSafeInteger(page.lastrevid) ||
      page.lastrevid <= 0 ||
      typeof page.title !== 'string' ||
      !page.title.trim() ||
      typeof page.extract !== 'string'
    )
      continue;
    const text = explainWebPassage(page.extract);
    if (!text) continue;
    hits.push({
      index: Number.isSafeInteger(page.index) ? page.index : hits.length + 1,
      result: {
        publisher: 'Wikipedia',
        title: page.title.trim().slice(0, 220),
        url: 'https://en.wikipedia.org/w/index.php?oldid=' + page.lastrevid,
        text,
      },
    });
  }
  return hits.sort((a, b) => a.index - b.index).map((hit) => hit.result);
}

/** Fetch a single address without forwarding the document, conversation, or search.
 * A template's inert document prevents parsed images and frames from loading.
 * @param {string} address @param {{signal:AbortSignal,question?:string}} options @returns {Promise<ExplainWebResult[]>} */
export async function readExplainWebPage(address, { signal, question = '' }) {
  const url = parseExplainWebPage(address);
  if (!url) throw new Error('Enter a public HTTPS page address.');
  const { body, type } = await fetchExplainWebText(
    url,
    signal,
    ['text/html', 'text/plain', 'text/markdown'],
    1024 * 1024
  );
  let title = url.hostname;
  let paragraphs;
  if (type === 'text/html') {
    const template = document.createElement('template');
    template.innerHTML = body;
    const content = template.content;
    title = content.querySelector('title')?.textContent?.trim() || title;
    content
      .querySelectorAll(
        'title,script,style,template,noscript,iframe,svg,nav,footer,header,aside,form,[hidden],[aria-hidden="true"]'
      )
      .forEach((node) => node.remove());
    const article =
      content.querySelector('article') ||
      content.querySelector('main') ||
      content;
    const blocks = article.querySelectorAll('p,li,blockquote,pre');
    paragraphs = blocks.length
      ? [...blocks]
          .filter((node) => !node.querySelector('p,li,blockquote,pre'))
          .map((node) => node.textContent || '')
      : [article.textContent || ''];
  } else {
    paragraphs = body.split(/\r?\n\s*\r?\n/);
  }
  return rankExplainWebParagraphs(paragraphs, question).map((text) => ({
    title: title.slice(0, 220),
    publisher: url.hostname,
    url: url.href,
    text,
  }));
}
