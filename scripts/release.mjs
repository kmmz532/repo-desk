import { readdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const files = ['index.html', 'app.js', 'config.js', 'manifest.webmanifest', 'sw-pwa.js'];

async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = directory + '/' + entry.name;
    if (entry.isDirectory()) {
      if (entry.name !== 'vendor') await collect(path);
    } else if (/\.(js|css)$/.test(path)) files.push(path);
  }
}
await collect('assets');

const source = new Map(
  await Promise.all(files.map(async (path) => [path, await readFile(path, 'utf8')])),
);
const release = source.get('sw-pwa.js').match(/const cacheName = prefix \+ '(\d{8}-\d+)'/)?.[1];
if (!release) throw Error('Missing release identifier in Service Worker');

const display = (value) => value.replace(/^(\d{4})(\d{2})(\d{2})-/, '$1.$2.$3-');

if (process.argv.includes('--check')) {
  for (const [path, content] of source) {
    for (const match of content.matchAll(/\?v=(\d{8}-\d+)/g)) {
      if (match[1] !== release) throw Error(path + ': inconsistent asset release ' + match[1]);
    }
  }
  if (!source.get('index.html').includes('RepoOps for GitHub · ' + display(release)))
    throw Error('Inconsistent displayed release');

  // A push changing a public asset must also change the release identifier.
  // Docs and tests do not invalidate the application shell.
  const base = process.env.RELEASE_BASE;
  if (base && /^[a-f0-9]{40}$/.test(base) && !/^0+$/.test(base)) {
    const changed = execFileSync(
      'git',
      ['diff', '--name-only', base, 'HEAD', '--', ...files, 'assets/'],
      { encoding: 'utf8' },
    ).trim();
    if (changed) {
      const previous = execFileSync('git', ['show', base + ':sw-pwa.js'], { encoding: 'utf8' });
      if (previous.includes("const cacheName = prefix + '" + release + "'"))
        throw Error('Public assets changed without a release bump. Run npm run release.');
    }
  }
  console.log('Release consistent: ' + release);
} else {
  const today = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  const [date, sequence] = release.split('-');
  const next = today + '-' + (today === date ? Number(sequence) + 1 : 1);
  for (const [path, content] of source) {
    const updated = content.replaceAll(release, next).replaceAll(display(release), display(next));
    if (updated !== content) await writeFile(path, updated);
  }
  console.log('Release: ' + next);
}
