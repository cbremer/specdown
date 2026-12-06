const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
jest.mock('node:child_process', () => ({
  spawn: jest.fn(),
  execFile: jest.fn(),
}));
jest.mock('node:fs', () => ({
  ...jest.requireActual('node:fs'),
  existsSync: jest.fn(),
}));
const { spawn, execFile } = require('node:child_process');
const { existsSync } = require('node:fs');
const { createPortableSpeech } = require('../../desktop/portable-speech');

const platformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');
const formerSystemRoot = process.env.SystemRoot;
const sample = {
  action: 'speak',
  sessionId: 'read1',
  sentenceId: 's1',
  text: 'Use “More” for $42 & notes.',
  rate: 1,
};
function fakeSpeechChild() {
  return Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    kill: jest.fn(),
  });
}
afterEach(() => {
  Object.defineProperty(process, 'platform', platformDescriptor);
  if (formerSystemRoot === undefined) delete process.env.SystemRoot;
  else process.env.SystemRoot = formerSystemRoot;
  jest.resetAllMocks();
});

it.each(['win32', 'linux'])(
  'passes UTF-8 over stdin and routes current events on %s',
  (platform) => {
    Object.defineProperty(process, 'platform', { value: platform });
    process.env.SystemRoot = 'C:\\Windows';
    existsSync.mockReturnValue(true);
    const child = fakeSpeechChild();
    spawn.mockReturnValue(child);
    const emit = jest.fn();
    const adapter = createPortableSpeech(emit);
    expect(adapter.speech(sample)).toBe(true);
    expect(child.stdin.read().toString('utf8')).toBe(sample.text);
    const [program, args, options] = spawn.mock.calls[0];
    expect(program).toMatch(
      platform === 'win32' ? /powershell\.exe$/ : /espeak-ng$/
    );
    expect(args.join(' ')).not.toContain(sample.text);
    expect(options.shell).toBe(false);
    if (platform === 'win32') child.stdout.write('ready');
    else child.emit('spawn');
    child.emit('close', 0);
    expect(emit.mock.calls.map(([event]) => event.type)).toEqual([
      'start',
      'end',
    ]);
  }
);

it('ignores stale stop and completion after replacement and reports a missing Linux engine', () => {
  Object.defineProperty(process, 'platform', { value: 'linux' });
  const emit = jest.fn();
  const adapter = createPortableSpeech(emit);
  existsSync.mockReturnValue(false);
  expect(adapter.speech(sample)).toBe(false);
  existsSync.mockReturnValue(true);
  const first = fakeSpeechChild(),
    second = fakeSpeechChild();
  spawn.mockReturnValueOnce(first).mockReturnValueOnce(second);
  adapter.speech(sample);
  adapter.speech({ ...sample, sessionId: 'read2' });
  adapter.speech({ ...sample, action: 'stop' });
  first.emit('close', 0);
  expect(first.kill).toHaveBeenCalledTimes(1);
  expect(second.kill).not.toHaveBeenCalled();
  expect(emit).not.toHaveBeenCalled();
  adapter.dispose();
  expect(second.kill).toHaveBeenCalledTimes(1);
});

const espeakVoices = [
  'Pty Language       Age/Gender VoiceName             File                  Other Languages',
  ' 5  en-us           --/M      English_(America)     gmw/en-US             (en 3)',
  ' 2  en-gb-scotland  --/M      English_(Scotland)    gmw/en-GB-scotland    (en 4)',
  ' 5  en-US           --/M      Duplicate             gmw/en-US',
  ' 5  en              --/M      Invalid               ../../tmp/voice',
].join('\n');

function setupList(platform, output) {
  Object.defineProperty(process, 'platform', { value: platform });
  process.env.SystemRoot = 'C:\\Windows';
  existsSync.mockReturnValue(true);
  execFile.mockImplementation((_file, _args, _options, done) =>
    done(null, output)
  );
}

it('lists native Windows IDs and sends the selected ID as data to the same speech script for preview and narration', async () => {
  const voice = {
    id: 'TTS_MS_FR-FR_HORTENSE_11.0',
    name: 'Microsoft Hortense',
    language: 'fr-FR',
  };
  setupList('win32', JSON.stringify([voice]));
  const reader = createPortableSpeech(jest.fn());
  expect(await reader.listVoices()).toEqual([{ ...voice, quality: 'default' }]);
  const [file, args] = execFile.mock.calls[0];
  expect(file).toMatch(/powershell\.exe$/);
  expect(args.at(-1)).toContain('$voice.GetInstalledVoices()');
  const preview = fakeSpeechChild(),
    read = fakeSpeechChild();
  spawn.mockReturnValueOnce(preview).mockReturnValueOnce(read);
  expect(
    reader.speech({ ...sample, action: 'preview', voiceId: voice.id })
  ).toBe(true);
  expect(preview.stdin.read().toString()).toBe(
    'This is how your document will sound in Read Aloud.'
  );
  expect(reader.speech({ ...sample, voiceId: voice.id })).toBe(true);
  expect(read.stdin.read().toString()).toBe(sample.text);
  for (const [, argv, options] of spawn.mock.calls) {
    expect(argv.join(' ')).not.toContain(voice.id);
    expect(options.env.SPECDOWN_SPEECH_VOICE).toBe(voice.id);
    expect(argv.at(-1)).toContain('$voice.SelectVoice($chosen.VoiceInfo.Name)');
  }
  expect(
    spawn.mock.calls.map(([, , options]) => options.env.SPECDOWN_SPEECH_PREVIEW)
  ).toEqual(['1', '0']);
});

it('parses eSpeak voices and preserves the exact chosen dialect for successive sentences', async () => {
  setupList('linux', espeakVoices);
  const reader = createPortableSpeech(jest.fn());
  const choices = await reader.listVoices();
  expect(choices).toEqual([
    {
      id: 'gmw/en-US',
      language: 'en-us',
      name: 'English (America)',
      quality: 'default',
    },
    {
      id: 'gmw/en-GB-scotland',
      language: 'en-gb-scotland',
      name: 'English (Scotland)',
      quality: 'default',
    },
  ]);
  const chosen = choices[1].id;
  spawn.mockImplementation(fakeSpeechChild);
  for (const sentenceId of ['first', 'second']) {
    expect(reader.speech({ ...sample, sentenceId, voiceId: chosen })).toBe(
      true
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(spawn.mock.lastCall[1].slice(-2)).toEqual(['-v', chosen]);
  }
  expect(execFile).toHaveBeenCalledTimes(2); // Picker, then one lookup for the whole read.
});

it('reads with Automatic when a stored Linux voice disappears and rejects previews of that voice', async () => {
  setupList('linux', espeakVoices);
  const emit = jest.fn(),
    reader = createPortableSpeech(emit);
  const child = fakeSpeechChild();
  spawn.mockReturnValue(child);
  reader.speech({ ...sample, voiceId: 'missing' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(spawn.mock.lastCall[1]).not.toContain('-v');
  reader.speech({
    ...sample,
    action: 'preview',
    voiceId: 'missing',
    sessionId: 'preview',
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(emit).toHaveBeenLastCalledWith({
    type: 'error',
    sessionId: 'preview',
    sentenceId: sample.sentenceId,
  });
  expect(reader.speech({ ...sample, voiceId: '../../tmp/config' })).toBe(false);
});

it('stopping a Linux preview during discovery prevents delayed speech', async () => {
  setupList('linux', espeakVoices);
  let finish;
  execFile.mockImplementation((_file, _args, _options, done) => {
    finish = done;
  });
  const reader = createPortableSpeech(jest.fn());
  reader.speech({ ...sample, action: 'preview', voiceId: 'gmw/en-US' });
  reader.speech({ ...sample, action: 'stop' });
  finish(null, espeakVoices);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(spawn).not.toHaveBeenCalled();
});
