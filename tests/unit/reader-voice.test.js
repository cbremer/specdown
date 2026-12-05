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
const appSettings = () => document.getElementById('ios-settings-dialog');
function openSettingsFromHeader() {
  document.getElementById('header-more-toggle').click();
  document.getElementById('ios-app-settings-menu-item').click();
}
async function openVoiceSettings() {
  if (!appSettings()) openSettingsFromHeader();
  const row = appSettings().querySelector('[aria-label="Reading Voice"]');
  row.click();
  await settle();
  return row;
}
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

test('choosing and previewing are separate from saving a voice, including Automatic', async () => {
  await openVoiceSettings();
  expect(voiceDialog().querySelector('select').value).toBe('a');
  expect(voiceDialog().querySelector('option[value=""]').textContent).toBe(
    'Automatic'
  );
  const help = voiceDialog().querySelector('#reading-voice-automatic-help');
  expect(help.hidden).toBe(true);
  expect(voiceDialog().querySelector('optgroup').label).toMatch(/English/);
  pickVoice('b');
  expect(commands()).toEqual([]);
  button('Preview', voiceDialog()).click();
  const firstPreview = commands().at(-1);
  expect(firstPreview).toMatchObject({ action: 'preview', voiceId: 'b' });
  expect(firstPreview.text).toBeUndefined();
  expect(saved).toBe('a');
  pickVoice('');
  expect(help.hidden).toBe(false);
  expect(help.textContent).toMatch(/Siri.*same language/);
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
  await openVoiceSettings();
  expect(voiceDialog().querySelector('select').value).toBe('');
});

test('app Settings preserves the saved voice across documents and restores focus after cancellation', async () => {
  openSettingsFromHeader();
  await settle();
  const settings = document.getElementById('ios-settings-dialog');
  const row = settings.querySelector('[aria-label="Reading Voice"]');
  const current = row.querySelector('span');
  expect(current.textContent).toBe('First');
  row.click();
  await settle();
  expect(settings.hidden).toBe(true);
  expect(voiceDialog().querySelector('select').value).toBe('a');
  pickVoice('b');
  button('Use voice', voiceDialog()).click();
  await settle();
  expect(settings.hidden).toBe(false);
  expect(current.textContent).toBe('Second');
  expect(document.activeElement).toBe(row);
  row.click();
  await settle();
  pickVoice('');
  voiceDialog().querySelector('[aria-label="Close"]').click();
  await settle();
  expect(saved).toBe('b');
  expect(current.textContent).toBe('Second');
  settings.querySelector('[aria-label="Close"]').click();
  createTab('Another document.md', '<p>Another document.</p>');
  readAloudStart();
  expect(commands().at(-1)).toMatchObject({
    action: 'speak',
    text: 'Another document.',
  });
  await openVoiceSettings();
  expect(voiceDialog().querySelector('select').value).toBe('b');
});

test('opening the picker immediately keeps delayed Settings replies separate from the saved selection', async () => {
  const requests = [];
  post.mockImplementation(({ action, data }) => {
    if (action === 'readerVoice') requests.push(data);
  });
  const reply = (index, voiceId) =>
    window.specdownVoiceResult(requests[index].requestId, {
      voices: voiceExamples,
      selectedVoiceId: voiceId,
    });
  openSettingsFromHeader();
  const settings = document.getElementById('ios-settings-dialog');
  settings.querySelector('[aria-label="Reading Voice"]').click();
  reply(1, 'a');
  await settle();
  pickVoice('b');
  button('Use voice', voiceDialog()).click();
  reply(2, 'b');
  await settle();
  reply(3, 'b');
  reply(0, 'a');
  await settle();
  expect(settings.querySelector('.ios-settings-value').textContent).toBe(
    'Second'
  );
});

test('cancel resumes the same playing sentence with the saved voice, and respects a previously paused session', async () => {
  readAloudStart();
  const initial = commands().at(-1);
  const entry = await openVoiceSettings();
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
  let compact = false;
  document.body.classList.add('ios-pad');
  window.matchMedia = () => ({
    matches: compact,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  try {
    openSideRail('explain');
    readAloudListen('Answer.');
    const header = document.querySelector('.sd-rail-header');
    await openVoiceSettings();
    compact = true;
    window.dispatchEvent(new Event('resize'));
    expect(header.querySelector('#rail-playback-chip').hidden).toBe(false);
    expect(button('Voice', header)).toBeUndefined();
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
    document.body.classList.remove('ios-pad');
    window.matchMedia = original;
  }
});

test('picker is withheld on the web and handles a missing or empty native catalog', async () => {
  available = [];
  await openVoiceSettings();
  expect(button('Preview', voiceDialog()).disabled).toBe(true);
  expect(voiceDialog().querySelector('[role=status]').textContent).toMatch(
    /Add a voice/
  );
  voiceDialog().querySelector('[aria-label="Close"]').click();
  appSettings().querySelector('[aria-label="Close"]').click();
  delete window.iosNative;
  openSettingsFromHeader();
  expect(appSettings()).toBeNull();
  expect(voiceDialog()).toBeNull();
});

test('document menus and the playing transport have no voice-setting entry on iOS', () => {
  document.getElementById('ios-more-button').click();
  expect(document.querySelector('#ios-action-sheet').textContent).not.toMatch(
    /reading voice/i
  );
  closeIOSActionSheet();
  openOverflowMenu();
  expect(document.querySelector('.overflow-menu').textContent).not.toMatch(
    /reading voice/i
  );
  closeOverflowMenu();
  readAloudStart();
  const transport = document.querySelector('.sd-transport');
  expect(button('Voice', transport)).toBeUndefined();
  expect(transport.querySelector('[aria-label="Stop"]')).toBeTruthy();
});
