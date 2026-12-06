const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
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

async function checkViewer(port) {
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
          params: { expression, returnByValue: true },
        })
      );
    });
  }
  try {
    await until(
      () => evaluate("typeof window.loadFileContent === 'function'"),
      'viewer initialization'
    );
    await evaluate(
      "window.loadFileContent('# Release check\\n\\nA lunar observation needs a clear sky.', 'Release check.md')"
    );
    await until(
      () =>
        evaluate(
          "document.querySelector('#markdown-content h1')?.textContent === 'Release check'"
        ),
      'the source document'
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
    return { about, electron: /Electron\/([\d.]+)/.exec(userAgent)?.[1] };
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

  const port = await debugPort();
  const profile = fs.mkdtempSync(
    path.join(os.tmpdir(), 'specdown-candidate-profile-')
  );
  const args = [
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
  ];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const app = spawn(executable, args, {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  try {
    const { about, electron } = await checkViewer(port);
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
      electron,
      packageName: metadata.name,
      packagedChannel: metadata.specdownChannel ?? 'production',
      about,
      hasUpdateFeed,
      installer: path.basename(installer),
      bytes: fs.statSync(installer).size,
      sha256,
    };
    fs.writeFileSync(
      'candidate.json',
      JSON.stringify(evidence, null, 2) + '\n'
    );
    console.log(JSON.stringify(evidence));
  } finally {
    app.kill();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
