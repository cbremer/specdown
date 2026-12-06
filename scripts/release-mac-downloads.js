// Used only by the signed direct-release job. Electron Builder awaits this hook
// before giving the DMG event to the publisher that writes latest-mac.yml.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { notarize } = require('@electron/notarize');
const {
  createBlockmap,
} = require('app-builder-lib/out/targets/differentialUpdateInfoBuilder');
const {
  buildBlockMap,
} = require('app-builder-lib/out/targets/blockmap/blockmap');
const yaml = require('js-yaml');

async function notarizeDmg(file) {
  execFileSync('codesign', [
    '--verify',
    '--strict',
    '-R=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists',
    file,
  ]);
  console.log('Notarizing and stapling ' + path.basename(file));
  // The pinned notarizer submits the signed DMG, waits for Accepted, then
  // staples the ticket. Apple's rejection stops this build.
  await notarize({
    appPath: path.resolve(file),
    appleId: process.env.APPLE_ID,
    appleIdPassword: process.env.APPLE_APP_SPECIFIC_PASSWORD,
    teamId: process.env.APPLE_TEAM_ID,
  });
  execFileSync('xcrun', ['stapler', 'validate', file], { stdio: 'inherit' });
}

async function artifactBuildCompleted(event, finishDmg = notarizeDmg) {
  // createBlockmap emits another completion event for the .dmg.blockmap.
  if (!event.file.endsWith('.dmg')) return;
  assert.equal(
    event.isWriteUpdateInfo,
    false,
    'Disable dmg.writeUpdateInfo until after the notarization ticket is stapled'
  );
  await finishDmg(event.file);
  event.updateInfo = await createBlockmap(
    event.file,
    event.target,
    event.packager,
    event.safeArtifactName
  );
  event.isWriteUpdateInfo = true;
}

async function verifyUpdateFiles(dir, version) {
  const feed = yaml.load(
    await fs.readFile(path.join(dir, 'latest-mac.yml'), 'utf8')
  );
  const stem = 'Specdown-Desktop-' + version + '-universal';
  const zip = stem + '.zip';
  assert.equal(feed.version, version);
  assert.deepEqual(feed.files.map((entry) => entry.url).sort(), [
    stem + '.dmg',
    zip,
  ]);
  assert.equal(feed.path, zip);
  const scratch = await fs.mkdtemp(
    path.join(os.tmpdir(), 'specdown-release-map-')
  );
  try {
    for (const entry of feed.files) {
      const artifact = path.join(dir, entry.url);
      const regenerated = path.join(scratch, entry.url + '.blockmap');
      const { sha512, size } = await buildBlockMap(
        artifact,
        'gzip',
        regenerated
      );
      assert.equal(entry.sha512, sha512, entry.url + ' SHA-512');
      assert.equal(entry.size, size, entry.url + ' size');
      if (entry.url === zip)
        assert.equal(feed.sha512, sha512, 'legacy ZIP SHA-512');
      assert.ok(
        (await fs.readFile(artifact + '.blockmap')).equals(
          await fs.readFile(regenerated)
        ),
        entry.url + ' blockmap must match the final download'
      );
    }
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

exports.artifactBuildCompleted = artifactBuildCompleted;
exports.verifyUpdateFiles = verifyUpdateFiles;

if (require.main === module) {
  verifyUpdateFiles('dist', require('../package.json').version).catch(
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    }
  );
}
