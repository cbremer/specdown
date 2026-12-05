const { loadHTML, loadApp } = require('../helpers/loadApp');

const voiceExamples = [
  { id: 'a', name: 'First', language: 'en-US', quality: 'default' },
  { id: 'b', name: 'Second', language: 'en-US', quality: 'enhanced' },
];
const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
const voiceDialog = () => document.getElementById('reader-voice-dialog');
function button(text, root = document) {
  return [...root.querySelectorAll('button')].find(
    (el) => el.textContent === text
  );
}
function pickVoice(id) {
  const field = voiceDialog().querySelector('select');
  field.value = id;
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

let post, saved, available;
beforeEach(() => {
  saved = 'a';
  available = voiceExamples;
  window.iosNative = true;
  post = jest.fn(({ action, data }) => {
    if (action !== 'readerVoice') return;
    if (data.action === 'select') saved = data.voiceId;
    window.specdownVoiceResult(data.requestId, {
      voices: available,
      selectedVoiceId: saved,
    });
  });
  window.webkit = { messageHandlers: { specdown: { postMessage: post } } };
  loadHTML(document);
  loadApp(document);
  createTab('Voice sample.md', '<p>Sentence one. Sentence two.</p>');
});
afterEach(() => {
  readAloudReset();
  delete window.webkit;
  delete window.iosNative;
  delete window.specdownVoiceResult;
});
const commands = () =>
  post.mock.calls.map(([packet]) => packet.command).filter(Boolean);

test('choosing and previewing are separate from saving a voice, including System Default', async () => {
  document.getElementById('ios-more-button').click();
  const menu = document.getElementById('ios-reading-voice');
  expect(menu.hidden).toBe(false);
  menu.click();
  await settle();
  expect(voiceDialog().querySelector('select').value).toBe('a');
  expect(voiceDialog().querySelector('optgroup').label).toMatch(/English/);
  pickVoice('b');
  expect(commands()).toEqual([]);
  button('Preview', voiceDialog()).click();
  const firstPreview = commands().at(-1);
  expect(firstPreview).toMatchObject({ action: 'preview', voiceId: 'b' });
  expect(firstPreview.text).toBeUndefined();
  expect(saved).toBe('a');
  pickVoice('');
  expect(commands().at(-1)).toMatchObject({
    action: 'stop',
    sessionId: firstPreview.sessionId,
  });
  button('Preview', voiceDialog()).click();
  const next = commands().at(-1);
  expect(next).toMatchObject({ action: 'preview', voiceId: '' });
  window.specdownSpeechEvent({ ...firstPreview, type: 'end' });
  await settle();
  expect(button('Stop preview', voiceDialog())).toBeTruthy();
  window.specdownSpeechEvent({ ...next, type: 'end' });
  await settle();
  expect(button('Preview', voiceDialog())).toBeTruthy();
  button('Use voice', voiceDialog()).click();
  await settle();
  expect(voiceDialog()).toBeNull();
  expect(saved).toBe('');
  expect(commands().some((c) => c.action === 'speak')).toBe(false);
  openReadingVoice(menu);
  await settle();
  expect(voiceDialog().querySelector('select').value).toBe('');
});

test('cancel resumes the same playing sentence with the saved voice, and respects a previously paused session', async () => {
  readAloudStart();
  const initial = commands().at(-1);
  const entry = button('Voice', document.querySelector('.sd-transport'));
  entry.click();
  await settle();
  expect(commands().at(-1)).toMatchObject({
    action: 'stop',
    sentenceId: initial.sentenceId,
  });
  pickVoice('b');
  button('Preview', voiceDialog()).click();
  voiceDialog().querySelector('[aria-label="Close"]').click();
  expect(voiceDialog()).toBeNull();
  expect(saved).toBe('a');
  expect(commands().at(-1)).toMatchObject({
    action: 'speak',
    sessionId: initial.sessionId,
    text: initial.text,
  });
  readAloudPause();
  entry.click();
  await settle();
  pickVoice('b');
  button('Use voice', voiceDialog()).click();
  await settle();
  expect(saved).toBe('b');
  expect(commands().at(-1).action).toBe('stop');
  expect(document.activeElement).toBe(entry);
});

test('compact rail layout changes preserve the modal, and replacing the document stops the sample', async () => {
  const original = window.matchMedia;
  window.matchMedia = () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  try {
    openSideRail('explain');
    readAloudListen('Answer.');
    const voice = button('Voice', document.querySelector('.sd-rail-header'));
    expect(voice.hidden).toBe(false);
    voice.click();
    await settle();
    window.dispatchEvent(new Event('resize'));
    expect(voiceDialog().closest('[inert]')).toBeNull();
    button('Preview', voiceDialog()).click();
    const preview = commands().at(-1);
    readAloudReset();
    expect(voiceDialog()).toBeNull();
    expect(commands().at(-1)).toMatchObject({
      action: 'stop',
      sessionId: preview.sessionId,
    });
  } finally {
    closeSideRail();
    window.matchMedia = original;
  }
});

test('picker is withheld on the web and handles a missing or empty native catalog', async () => {
  available = [];
  openReadingVoice(null);
  await settle();
  expect(button('Preview', voiceDialog()).disabled).toBe(true);
  expect(voiceDialog().querySelector('[role=status]').textContent).toMatch(
    /Add a voice/
  );
  voiceDialog().querySelector('[aria-label="Close"]').click();
  delete window.iosNative;
  openReadingVoice(null);
  expect(voiceDialog()).toBeNull();
});
