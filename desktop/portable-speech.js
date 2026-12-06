// Local speech fallback for packaged Windows and Linux viewers without a
// working Chromium voice. Each viewer owns its child process and cancellation.
const { execFile, spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');

const previewText = 'This is how your document will sound in Read Aloud.';
const windowsSetup = [
  "$ErrorActionPreference = 'Stop'",
  '[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)',
  '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)',
  'Add-Type -AssemblyName System.Speech',
  '$voice = [System.Speech.Synthesis.SpeechSynthesizer]::new()',
];
const windowsVoiceList = [
  ...windowsSetup,
  'try {',
  '  $voices = @(foreach ($entry in $voice.GetInstalledVoices()) {',
  '    if ($entry.Enabled) {',
  '      $info = $entry.VoiceInfo',
  '      @{id=$info.Id; name=$info.Name; language=$info.Culture.Name}',
  '    }',
  '  })',
  '  [Console]::Out.Write((ConvertTo-Json -Compress -InputObject $voices))',
  '} finally { $voice.Dispose() }',
].join('\n');
const windowsSpeechScript = [
  ...windowsSetup,
  'try {',
  '  $text = [Console]::In.ReadToEnd()',
  '  if ($env:SPECDOWN_SPEECH_VOICE) {',
  '    $chosen = $voice.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Id -ceq $env:SPECDOWN_SPEECH_VOICE } | Select-Object -First 1',
  '    if ($chosen) {',
  '      $voice.SelectVoice($chosen.VoiceInfo.Name)',
  "      if ($voice.Voice.Id -cne $chosen.VoiceInfo.Id) { throw 'Voice unavailable' }",
  "    } elseif ($env:SPECDOWN_SPEECH_PREVIEW -eq '1') { throw 'Voice unavailable' }",
  '  }',
  '  $voice.SetOutputToDefaultAudioDevice()',
  '  $voice.Rate = [int]$env:SPECDOWN_SPEECH_RATE',
  "  [Console]::Out.WriteLine('ready')",
  '  $voice.Speak($text)',
  '} finally { $voice.Dispose() }',
].join('\n');

function speechExecutable() {
  if (process.platform === 'win32') {
    const root = process.env.SystemRoot;
    return root
      ? path.win32.join(
          root,
          'System32',
          'WindowsPowerShell',
          'v1.0',
          'powershell.exe'
        )
      : null;
  }
  if (process.platform !== 'linux') return null;
  return [
    '/usr/bin/espeak-ng',
    '/usr/bin/espeak',
    '/usr/local/bin/espeak-ng',
    '/usr/local/bin/espeak',
  ].find(existsSync);
}

function powershellArgs(script) {
  return ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script];
}

function portableVoiceId(id) {
  if (typeof id !== 'string' || id.length > 512 || id.includes('\0'))
    return false;
  if (process.platform === 'win32') return true;
  // eSpeak interprets -v as a name inside its voice data directory. Only
  // accept ordinary identifier components, including family names like gmw/en.
  return /^[a-z0-9_][a-z0-9_-]*(\/[a-z0-9_][a-z0-9_-]*)*$/i.test(id);
}

async function listVoices() {
  const file = speechExecutable();
  if (!file) return [];
  const windows = process.platform === 'win32';
  const args = windows ? powershellArgs(windowsVoiceList) : ['--voices'];
  const options = {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 5000,
    maxBuffer: 512 * 1024,
  };
  const stdout = await new Promise((resolve, reject) => {
    execFile(file, args, options, (error, output) => {
      if (error) reject(error);
      else resolve(output);
    });
  });
  let entries;
  if (windows) {
    entries = JSON.parse(stdout.trim());
  } else {
    entries = [];
    for (const line of stdout.split('\n')) {
      // eSpeak prints priority, language, age/gender, name, identifier, then aliases.
      const row = /^\s*\d+\s+(\S+)\s+\S+\s+(\S+)\s+(\S+)/.exec(line);
      if (row)
        entries.push({
          language: row[1],
          name: row[2].replaceAll('_', ' '),
          id: row[3],
        });
    }
  }
  const voices = [];
  const seen = new Set();
  for (const entry of entries) {
    if (
      !entry?.id ||
      !portableVoiceId(entry.id) ||
      seen.has(entry.id) ||
      typeof entry.name !== 'string' ||
      !entry.name ||
      typeof entry.language !== 'string'
    )
      continue;
    seen.add(entry.id);
    voices.push({
      id: entry.id,
      name: entry.name,
      language: entry.language || 'und',
      quality: 'default',
    });
  }
  return voices;
}

function createPortableSpeech(emit) {
  let active = null;
  let linuxSessionId;
  let linuxCatalog;
  function stop() {
    const record = active;
    active = null;
    record?.child?.kill();
  }
  function speech(command) {
    if (
      !command ||
      typeof command.sessionId !== 'string' ||
      typeof command.sentenceId !== 'string'
    )
      return false;
    if (command.action === 'stop') {
      if (
        active?.sessionId === command.sessionId &&
        active.sentenceId === command.sentenceId
      )
        stop();
      return true;
    }
    const preview = command.action === 'preview';
    if (!preview && command.action !== 'speak') return false;
    const text = preview ? previewText : command.text;
    if (typeof text !== 'string' || !text.trim() || text.length > 16384)
      return false;
    const voiceId =
      command.voiceId === undefined && !preview ? '' : command.voiceId;
    if (voiceId !== '' && !portableVoiceId(voiceId)) return false;
    const rate = command.rate ?? 1;
    if (!Number.isFinite(rate) || rate < 0.25 || rate > 4) return false;
    const file = speechExecutable();
    if (!file) return false;
    const windows = process.platform === 'win32';
    stop();
    const { sessionId, sentenceId } = command;
    const record = { child: null, sessionId, sentenceId };
    active = record;
    const notify = (type) => {
      if (active !== record) return;
      if (type === 'end' || type === 'error') active = null;
      emit({ type, sessionId, sentenceId });
    };
    function start(chosenId) {
      if (active !== record) return;
      const args = windows
        ? powershellArgs(windowsSpeechScript)
        : ['--stdin', '-b', '1', '-s', String(Math.round(175 * rate))];
      if (!windows && chosenId) args.push('-v', chosenId);
      const child = spawn(file, args, {
        env: windows
          ? {
              ...process.env,
              SPECDOWN_SPEECH_RATE: String(Math.round(5 * Math.log2(rate))),
              SPECDOWN_SPEECH_VOICE: chosenId,
              SPECDOWN_SPEECH_PREVIEW: preview ? '1' : '0',
            }
          : process.env,
        windowsHide: true,
        shell: false,
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      record.child = child;
      if (windows) {
        child.stdout.once('data', () => notify('start'));
      } else {
        child.once('spawn', () => notify('start'));
      }
      child.once('error', () => notify('error'));
      child.once('close', (code) => notify(code === 0 ? 'end' : 'error'));
      child.stdin.on('error', () => {
        if (active === record) {
          notify('error');
          child.kill();
        }
      });
      // The document never appears in a shell command or process argument.
      child.stdin.end(text, 'utf8');
    }
    if (!windows && voiceId) {
      // A selected voice can disappear between reading sessions. Discover once
      // per session, then reuse its installed identifiers for subsequent sentences.
      if (sessionId !== linuxSessionId) {
        linuxSessionId = sessionId;
        linuxCatalog = listVoices();
      }
      linuxCatalog
        .then((voices) => {
          if (voices.some((voice) => voice.id === voiceId)) start(voiceId);
          else if (preview) notify('error');
          else start('');
        })
        .catch(() => notify('error'));
    } else {
      start(voiceId);
    }
    return true;
  }
  return { listVoices, speech, dispose: stop };
}
module.exports = { createPortableSpeech };
