const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { setTimeout: delay } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');

const [executable, resources, installer] = process.argv.slice(2);
const {
  CHANNEL: channel,
  RELEASE_VERSION: version,
  APP_REVISION: revision,
  BUILD_NUMBER: build,
} = process.env;
const beta = channel === 'beta';

async function debugPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve)
  );
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function until(check, label) {
  const deadline = Date.now() + 60000;
  do {
    const result = await check();
    if (result) return result;
    await delay(250);
  } while (Date.now() < deadline);
  throw new Error('Timed out waiting for ' + label);
}

// Observe the test runner's isolated PulseAudio sink, which is the default output
// for this installed application. Its monitor is quiet between utterances.
function linuxAudioMonitor() {
  if (process.platform !== 'linux') return null;
  const child = spawn(
    'parec',
    [
      '--device=specdown_test.monitor',
      '--raw',
      '--format=s16le',
      '--rate=16000',
      '--channels=1',
      '--latency-msec=30',
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] }
  );
  let audibleChunks = 0;
  child.stdout.on('data', (chunk) => {
    for (let offset = 0; offset + 1 < chunk.length; offset += 2) {
      if (Math.abs(chunk.readInt16LE(offset)) > 256) {
        audibleChunks++;
        break;
      }
    }
  });
  return {
    chunks: () => audibleChunks,
    stop: () => child.kill(),
  };
}

async function testReadingVoice(evaluate, expected, monitor) {
  await evaluate(`(() => {
    window.candidateSpeechEvents = [];
    window.specdown.onReaderSpeechEvent(({type, sessionId, sentenceId}) => {
      window.candidateSpeechEvents.push({type, sessionId, sentenceId});
    });
    document.getElementById('header-more-toggle').click();
    const entry = Array.from(document.querySelectorAll('[role=menuitem]'))
      .find(button => button.textContent.trim() === 'Settings' && button.getClientRects().length);
    if (!entry) throw new Error('Settings is absent from the open application menu');
    entry.click();
    document.querySelector('button[aria-label="Reading Voice"]').click();
  })()`);
  const catalog = () =>
    until(
      () =>
        evaluate(`(() => {
    const menu = document.getElementById('reading-voice-choice');
    if (!menu || menu.disabled) return null;
    return {selected:menu.value, voices:Array.from(menu.options, o=>({id:o.value, name:o.textContent}))};
  })()`),
      'installed voice catalog'
    );
  let choices;
  try {
    choices = await catalog();
  } catch (error) {
    const details = await evaluate(`(async()=>{
      const menu=document.getElementById('reading-voice-choice');
      let host; try {const v=await window.specdown.listReaderVoices();host={count:v?.length,first:v?.[0]};} catch(error){host=String(error)}
      return {host, status:document.querySelector('#reader-voice-dialog [role=status]')?.textContent,
        dialogs:Array.from(document.querySelectorAll('[role=dialog]'),d=>({id:d.id, hidden:d.hidden})), pickerExists:!!menu,
        options:menu?.options.length, languages:navigator.languages, language:navigator.language,
        webVoices:window.speechSynthesis?.getVoices().length, selected:window.specdown.getReadingVoice()};
    })()`);
    throw Error(error.message + ' ' + JSON.stringify(details));
  }
  assert.equal(
    choices.selected,
    expected?.id ?? '',
    'global preference survived app launch'
  );
  const native = choices.voices.filter((voice) =>
    voice.id.startsWith('native:')
  );
  assert(
    native.length,
    'Expected installed native voices: ' + JSON.stringify(choices.voices)
  );
  const english = native.filter((voice) =>
    /english|en-us|en-gb|david|zira|mark/i.test(voice.name + ' ' + voice.id)
  );
  const voice = expected ?? english[english.length - 1] ?? native[0];
  const select = JSON.stringify(voice.id);
  const previewStart = monitor?.chunks();
  await evaluate(`(() => {
    const menu = document.getElementById('reading-voice-choice');
    menu.value = ${select};
    menu.dispatchEvent(new Event('change', {bubbles:true}));
    const modal = document.getElementById('reader-voice-dialog');
    const preview = Array.from(modal.querySelectorAll('button')).find(b => b.textContent === 'Preview');
    preview.click();
  })()`);
  const preview = await terminalSpeechEvent(evaluate, 'sample');
  if (monitor)
    await until(
      () => monitor.chunks() > previewStart,
      'audio from the packaged preview'
    );
  const endpoint =
    preview === 'error' ? checkWindowsEndpoint(voice.id) : 'ready';
  assert(
    preview === 'end' || endpoint !== 'ready',
    'Packaged preview must complete with a usable output device'
  );
  const modalStatus = await evaluate(
    "document.querySelector('#reader-voice-dialog [role=status]').textContent"
  );
  if (preview === 'end') assert.equal(modalStatus, '');
  await evaluate(
    "document.querySelector('#reader-voice-dialog .reading-voice-use').click()"
  );
  await until(
    () => evaluate("!document.querySelector('#reader-voice-dialog')"),
    'saved voice preference'
  );
  assert.equal(await evaluate('window.specdown.getReadingVoice()'), voice.id);
  await evaluate(
    "document.querySelector('#ios-settings-dialog .sd-modal-close').click()"
  );
  const narrationStart = monitor?.chunks();
  await evaluate(
    "window.candidateSpeechEvents.length = 0; document.getElementById('overflow-toggle').click(); document.querySelector('[data-reader-action=read]').click()"
  );
  const narration = await terminalSpeechEvent(evaluate);
  if (monitor)
    await until(
      () => monitor.chunks() > narrationStart,
      'audio from the packaged document reader'
    );
  assert(
    narration === 'end' || endpoint !== 'ready',
    'Read Aloud must finish its sentence with the chosen voice'
  );
  await evaluate(
    "document.querySelector('.sd-transport button[aria-label=Stop]')?.click()"
  );
  return {
    id: voice.id,
    name: voice.name,
    nativeVoices: native.length,
    verifiedPreviewAndNarrationPCM: !!monitor,
    preview,
    narration,
    endpoint,
  };
}

async function terminalSpeechEvent(evaluate, sentence) {
  return until(
    () =>
      evaluate(`window.candidateSpeechEvents.find(event =>
    ${sentence ? 'event.sentenceId === ' + JSON.stringify(sentence) : "event.sentenceId !== 'sample'"} &&
    (event.type === 'error' || event.type === 'end'))?.type`),
    'native speech completion'
  );
}

function checkWindowsEndpoint(voiceId) {
  assert.equal(
    process.platform,
    'win32',
    'Linux virtual audio output is available'
  );
  const probe = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Speech',
    '$s=[System.Speech.Synthesis.SpeechSynthesizer]::new()',
    '$id=$env:SPECDOWN_TEST_VOICE_ID',
    '$v=$s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Id -ceq $id } | Select-Object -First 1',
    "if (!$v) { throw 'Could not verify the selected SAPI voice' }",
    '$s.SelectVoice($v.VoiceInfo.Name)',
    '$stream=[IO.MemoryStream]::new()',
    '$s.SetOutputToWaveStream($stream)',
    "$s.Speak('A clear sky.')",
    '$s.SetOutputToNull()',
    "if ($stream.Length -le 1000) { throw 'The selected SAPI voice produced no waveform' }",
    "try {$s.SetOutputToDefaultAudioDevice(); $s.Speak('Test.'); 'ready'} catch {'Windows default audio output failed; selected voice synthesized to WAV: ' + $_.Exception.GetBaseException().Message}",
    '$s.Dispose()',
  ].join('\n');
  return execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', probe],
    {
      encoding: 'utf8',
      timeout: 15000,
      windowsHide: true,
      env: {
        ...process.env,
        SPECDOWN_TEST_VOICE_ID: voiceId.slice('native:'.length),
      },
    }
  ).trim();
}

async function checkViewer(port, previousVoice, monitor) {
  const url = await until(async () => {
    const response = await fetch(
      'http://127.0.0.1:' + port + '/json/list'
    ).catch(() => null);
    if (!response?.ok) return;
    const targets = await response.json();
    return targets.find((t) => t.type === 'page' && /\/index\.html/.test(t.url))
      ?.webSocketDebuggerUrl;
  }, 'the packaged viewer');
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  async function evaluate(expression) {
    const request = ++id;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        socket.removeEventListener('message', receive);
        reject(new Error('The renderer did not respond to Runtime.evaluate'));
      }, 10000);
      function receive(event) {
        const reply = JSON.parse(event.data);
        if (reply.id !== request) return;
        clearTimeout(timeout);
        socket.removeEventListener('message', receive);
        if (reply.error || reply.result.exceptionDetails)
          reject(new Error(JSON.stringify(reply)));
        else resolve(reply.result.result.value);
      }
      socket.addEventListener('message', receive);
      socket.send(
        JSON.stringify({
          id: request,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true, awaitPromise: true },
        })
      );
    });
  }
  try {
    await until(
      () => evaluate("typeof window.loadFileContent === 'function'"),
      'viewer initialization'
    );
    const fixture = previousVoice ? 'Second document' : 'Release check';
    await evaluate(
      "window.loadFileContent('# Release check\\n\\nA lunar observation needs a clear sky.', 'Release check.md')".replaceAll(
        'Release check',
        fixture
      )
    );
    await until(
      () =>
        evaluate(
          "document.querySelector('#markdown-content h1')?.textContent === " +
            JSON.stringify(fixture)
        ),
      'the source document'
    );
    const readingVoice = await testReadingVoice(
      evaluate,
      previousVoice,
      monitor
    );
    await evaluate(
      "document.getElementById('overflow-toggle').click(); document.querySelector('[data-reader-action=explain]').click()"
    );
    await until(
      () =>
        evaluate(
          "document.querySelector('#explain-rail .explain-capability h3')?.textContent.includes('available')"
        ),
      'source-only Explain'
    );
    const reset = await evaluate(`(() => {
      const panel = document.getElementById('explain-rail');
      const picker = panel.querySelector('select');
      const source = picker.value;
      const button = panel.querySelector('button[aria-label="New conversation"]');
      if (!button || button.textContent !== '+' || button.title !== 'New conversation') return false;
      if (button?.disabled || !button?.getClientRects().length) return false;
      button.click();
      return picker.value === source && picker === document.activeElement &&
        panel.querySelector('.explain-conversation').childElementCount === 0 &&
        panel.querySelector('[role=status]').textContent === 'New conversation started.';
    })()`);
    assert.equal(
      reset,
      true,
      'New conversation resets the source-only panel and preserves the source'
    );
    await evaluate("document.querySelector('.sd-rail-close').click()");
    await evaluate(
      "document.getElementById('header-more-toggle').click(); document.getElementById('about-button').click()"
    );
    const about = await until(
      () =>
        evaluate(`(() => {
      const title = document.getElementById('about-title')?.textContent;
      const version = document.getElementById('about-version')?.textContent;
      return title && version && {title, version};
    })()`),
      'About dialog'
    );
    const userAgent = await evaluate('navigator.userAgent');
    return {
      readingVoice,
      about,
      electron: /Electron\/([\d.]+)/.exec(userAgent)?.[1],
    };
  } finally {
    socket.close();
  }
}

async function main() {
  const requireApp = createRequire(path.resolve('package.json'));
  const asar = await import(
    pathToFileURL(requireApp.resolve('@electron/asar')).href
  );
  const metadata = JSON.parse(
    asar.extractFile(path.join(resources, 'app.asar'), 'package.json')
  );
  assert.equal(metadata.version, version);
  assert.equal(metadata.specdownBuild, build);
  assert.equal(metadata.specdownSourceRevision, revision);
  assert.equal(
    metadata.name,
    beta ? 'specdown-desktop-beta' : requireApp('./package.json').name
  );
  assert.equal(metadata.specdownChannel, beta ? 'beta' : undefined);
  const hasUpdateFeed = fs.existsSync(path.join(resources, 'app-update.yml'));
  if (beta)
    assert.equal(
      hasUpdateFeed,
      false,
      'Beta must have no production update feed'
    );

  const profile = fs.mkdtempSync(
    path.join(os.tmpdir(), 'specdown-candidate-profile-')
  );
  async function launch(previousVoice) {
    const port = await debugPort();
    const args = [
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=' + port,
      '--user-data-dir=' + profile,
    ];
    if (process.platform === 'linux') args.push('--no-sandbox');
    const monitor = linuxAudioMonitor();
    const app = spawn(executable, args, {
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    try {
      return await checkViewer(port, previousVoice, monitor);
    } finally {
      monitor?.stop();
      if (app.exitCode === null && app.signalCode === null) {
        const exited = once(app, 'exit');
        app.kill();
        await exited;
      }
    }
  }
  const first = await launch();
  const { about, electron, readingVoice } = await launch(first.readingVoice);
  assert.equal(electron, requireApp('electron/package.json').version);
  assert.deepEqual(about, {
    title: beta ? 'SpecDown — Beta' : 'SpecDown',
    version: 'Version ' + version,
  });
  const sha256 = createHash('sha256')
    .update(fs.readFileSync(installer))
    .digest('hex');
  const evidence = {
    platform: process.platform,
    architecture: process.arch,
    channel,
    revision,
    version,
    build,
    testedNewConversation: true,
    readingVoice: {
      firstLaunch: first.readingVoice,
      afterRestart: readingVoice,
    },
    electron,
    packageName: metadata.name,
    packagedChannel: metadata.specdownChannel ?? 'production',
    about,
    hasUpdateFeed,
    installer: path.basename(installer),
    bytes: fs.statSync(installer).size,
    sha256,
  };
  fs.writeFileSync('candidate.json', JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify(evidence));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
