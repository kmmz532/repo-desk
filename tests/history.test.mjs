import test from 'node:test';
import assert from 'node:assert/strict';
import { copyHistory, planHistory } from '../assets/history.js';
import { historyCheckpoint } from '../assets/history-checkpoint.js';

const sha = (value) => value.toString(16).padStart(40, '0');
const root = sha(1),
  left = sha(2),
  right = sha(3),
  merge = sha(4);
const tree = sha(5),
  github = sha(6),
  workflow = sha(7),
  blob = sha(8);
const seed = sha(9),
  tag = sha(10);
const person = { name: 'Author', email: 'author@example.invalid', date: '2020-01-01T00:00:00Z' };
const source = { id: 1, full_name: 'a/source' };
const heads = [
  { name: 'main', sha: merge },
  { name: 'feature', sha: right },
];

function fixture({ badBlob = false, scopes = ['repo', 'workflow'] } = {}) {
  const commits = new Map([
    [root, []],
    [left, [root]],
    [right, [root]],
    [merge, [left, right]],
  ]);
  const trees = new Map([
    [tree, [{ path: '.github', type: 'tree', mode: '040000', sha: github }]],
    [github, [{ path: 'workflows', type: 'tree', mode: '040000', sha: workflow }]],
    [workflow, [{ path: 'ci.yml', type: 'blob', mode: '100644', size: 1, sha: blob }]],
  ]);
  const destination = { id: 2, full_name: 'a/copy', default_branch: 'main', visibility: 'private' };
  const refs = new Map([['heads/main', seed]]);
  const writes = [],
    saved = new Map();
  let created = false,
    disabled = false,
    creates = 0;
  const api = {
    scopes,
    async get(path) {
      if (path === '/repos/a/source/git/matching-refs/tags/')
        return [
          { ref: 'refs/tags/v1', object: { type: 'commit', sha: root } },
          { ref: 'refs/tags/v2', object: { type: 'tag', sha: tag } },
        ];
      if (path.startsWith('/repos/a/source/git/commits/')) {
        const id = path.split('/').at(-1);
        return {
          sha: id,
          tree: { sha: tree },
          message: 'commit ' + id,
          author: person,
          committer: person,
          parents: commits.get(id).map((sha) => ({ sha })),
        };
      }
      if (path.startsWith('/repos/a/source/git/trees/')) {
        const id = path.split('/').at(-1);
        return { sha: id, tree: trees.get(id), truncated: false };
      }
      if (path === '/repos/a/source/git/blobs/' + blob)
        return { sha: blob, encoding: 'base64', size: 1, content: 'YQ==' };
      if (path === '/repos/a/source/git/tags/' + tag)
        return {
          sha: tag,
          tag: 'v2',
          message: 'tag',
          tagger: person,
          object: { type: 'commit', sha: merge },
        };
      if (path === '/repos/a/copy') {
        if (!created) throw Object.assign(Error('not found'), { status: 404 });
        return { ...destination };
      }
      if (path === '/repos/a/copy/git/commits/' + seed)
        return { sha: seed, parents: [], message: 'Initial commit' };
      if (path.startsWith('/repos/a/copy/git/matching-refs/')) {
        const prefix = path.slice('/repos/a/copy/git/matching-refs/'.length);
        return [...refs]
          .filter(([ref]) => ref.startsWith(prefix))
          .map(([ref, sha]) => ({ ref: 'refs/' + ref, object: { sha } }));
      }
      if (path.startsWith('/repos/a/copy/git/ref/')) {
        const ref = path.slice('/repos/a/copy/git/ref/'.length);
        if (!refs.has(ref)) throw Object.assign(Error('not found'), { status: 404 });
        return { ref: 'refs/' + ref, object: { sha: refs.get(ref) } };
      }
      assert.fail('Unexpected GET ' + path);
    },
    async create(owner, login, body) {
      assert.equal(body.private, true);
      assert.equal(body.auto_init, true);
      created = true;
      creates++;
      destination.description = body.description;
      return { ...destination };
    },
    async request(path, method, body) {
      assert.ok(path.startsWith('/repos/a/copy'), 'never write to source');
      const endpoint = path.slice('/repos/a/copy'.length);
      if (endpoint === '/actions/permissions') {
        assert.equal(body.enabled, false);
        disabled = true;
        return { data: null };
      }
      if (endpoint === '/git/refs') {
        const ref = body.ref.slice(5);
        assert.ok(!refs.has(ref));
        refs.set(ref, body.sha);
        return { data: { ref: 'refs/' + ref, object: { sha: body.sha } } };
      }
      if (endpoint.startsWith('/git/refs/heads/') && method === 'PATCH') {
        const ref = endpoint.slice('/git/refs/'.length);
        assert.ok(ref.startsWith('heads/repodesk-progress-'));
        assert.equal(body.force, false);
        assert.ok(refs.has(ref));
        const original = [...saved].find(([, mapped]) => mapped === body.sha)[0];
        assert.ok(commits.get(original).some((parent) => saved.get(parent) === refs.get(ref)));
        refs.set(ref, body.sha);
        return { data: { ref: 'refs/' + ref, object: { sha: body.sha } } };
      }
      if (endpoint.startsWith('/git/refs/heads/') && method === 'DELETE') {
        const ref = endpoint.slice('/git/refs/'.length);
        assert.notEqual(ref, 'heads/' + destination.default_branch);
        if (ref.startsWith('heads/repodesk-progress-')) {
          assert.ok([...saved.values()].includes(refs.get(ref)));
          assert.ok(refs.has('heads/main'));
        } else assert.equal(refs.get(ref), seed);
        refs.delete(ref);
        return { data: null };
      }
      if (endpoint === '' && method === 'PATCH') {
        if (body.default_branch) {
          assert.ok(refs.has('heads/' + body.default_branch));
          destination.default_branch = body.default_branch;
        } else {
          assert.ok(disabled);
          if (body.private === false) destination.visibility = 'public';
          if (Object.hasOwn(body, 'description')) destination.description = body.description;
        }
        return { data: { ...destination } };
      }
      if (endpoint === '/git/blobs') {
        assert.ok(disabled);
        writes.push('blob');
        return { data: { sha: badBlob ? sha(999) : blob } };
      }
      if (endpoint === '/git/trees') {
        const original = [...trees].find(
          ([, value]) =>
            value.length === body.tree.length &&
            value.every((e, i) =>
              ['path', 'mode', 'type', 'sha'].every((key) => e[key] === body.tree[i][key]),
            ),
        );
        assert.ok(original, JSON.stringify(body.tree));
        writes.push('tree');
        return { data: { sha: original[0] } };
      }
      if (endpoint === '/git/commits') {
        const original = body.message.slice(7);
        if (saved.size) assert.ok([...refs.keys()].some((ref) => ref.includes('progress-')));
        assert.deepEqual(
          body.parents,
          commits.get(original).map((p) => saved.get(p)),
        );
        assert.deepEqual(body.author, person);
        assert.deepEqual(body.committer, person);
        assert.equal(body.tree, tree);
        const mapped = sha(100 + saved.size);
        saved.set(original, mapped);
        return { data: { sha: mapped } };
      }
      if (endpoint === '/git/tags') {
        assert.equal(body.object, saved.get(merge));
        assert.deepEqual(body.tagger, person);
        return { data: { sha: sha(200) } };
      }
      assert.fail('Unexpected mutation ' + endpoint);
    },
  };
  return { api, refs, destination, writes, saved, created: () => created, creates: () => creates };
}

test('history reconstructs merge parents, deduplicates objects and verifies refs before publication', async () => {
  const f = fixture();
  const counts = [];
  const result = await copyHistory(
    f.api,
    { login: 'a' },
    source,
    'a',
    'copy',
    heads,
    'main',
    true,
    'public',
    {
      pause: async () => {},
      batch: (label, done, total) => counts.push([done, total]),
    },
  );
  assert.equal(result.commits, 4);
  assert.equal(result.unchanged, 0);
  assert.equal(result.repo.visibility, 'public');
  assert.deepEqual(f.writes, ['blob', 'tree', 'tree', 'tree']);
  assert.equal(f.refs.get('heads/main'), f.saved.get(merge));
  assert.equal(f.refs.get('heads/feature'), f.saved.get(right));
  assert.equal(f.refs.get('tags/v1'), f.saved.get(root));
  assert.equal(f.refs.get('tags/v2'), sha(200));
  assert.ok([...f.refs.keys()].every((key) => !key.includes('bootstrap')));
  assert.deepEqual(counts, [
    [0, 4],
    [1, 4],
    [2, 4],
    [3, 4],
    [4, 4],
  ]);
});

test('missing workflow scope fails before creating destination', async () => {
  const f = fixture({ scopes: ['repo'] });
  await assert.rejects(() => planHistory(f.api, source, heads, false), /workflow権限/);
  assert.equal(f.created(), false);
});

test('mismatched blob SHA aborts without publishing', async () => {
  const f = fixture({ badBlob: true });
  await assert.rejects(
    () =>
      copyHistory(f.api, { login: 'a' }, source, 'a', 'copy', heads, 'main', false, 'public', {
        pause: async () => {},
      }),
    /Blob SHA/,
  );
  assert.equal(f.created(), true);
  assert.equal(f.destination.visibility, 'private');
  assert.equal(f.saved.size, 0);
});

test('preflight reports tree progress after commit discovery and visits shared trees once', async () => {
  const f = fixture();
  const messages = [];
  const paths = [];
  const get = f.api.get.bind(f.api);
  f.api.get = async (path) => {
    paths.push(path);
    return get(path);
  };
  const plan = await planHistory(f.api, source, heads, true, (message) => messages.push(message));
  assert.equal(plan.commits.size, 4);
  assert.equal(plan.trees.size, 3);
  assert.equal(paths.filter((path) => path.includes('/git/trees/')).length, 3);
  assert.ok(messages.some((message) => message.includes('コミットを調査中')));
  assert.ok(messages.some((message) => message.includes('Treeを調査中… 3 / 3件')));
  assert.equal(f.created(), false);
});

test('cancelled history preflight never creates a destination', async () => {
  const f = fixture();
  const controller = new AbortController();
  await assert.rejects(
    () =>
      copyHistory(f.api, { login: 'a' }, source, 'a', 'copy', heads, 'main', true, 'private', {
        signal: controller.signal,
        progress: (message) => {
          if (message.startsWith('Treeを調査中')) controller.abort(Error('cancelled'));
        },
      }),
    /cancelled/,
  );
  assert.equal(f.created(), false);
});

function storageFixture() {
  const values = new Map();
  return {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

const config = {
  source,
  owner: 'a',
  name: 'copy',
  heads,
  defaultBranch: 'main',
  includeTags: true,
  visibility: 'private',
  reuse: false,
};
const runCheckpoint = (f, store, state) =>
  copyHistory(f.api, { login: 'a' }, source, 'a', 'copy', heads, 'main', true, 'private', {
    checkpoint: { store, state },
    pause: async () => {},
  });

test('reload resumes recorded objects and the same destination without creating it twice', async () => {
  const f = fixture();
  const storage = storageFixture();
  const first = historyCheckpoint(storage, 'account');
  const job = first.begin(config);
  const request = f.api.request.bind(f.api);
  let interrupted = false;
  f.api.request = async (path, method, body) => {
    if (path.endsWith('/git/commits') && f.saved.size === 1 && !interrupted) {
      interrupted = true;
      throw Error('interrupted');
    }
    return request(path, method, body);
  };
  await assert.rejects(() => runCheckpoint(f, first, job), /interrupted/);
  const second = historyCheckpoint(storage, 'account');
  const state = second.read();
  assert.equal(state.destinationId, 2);
  assert.equal(state.objects.commits.length, 1);
  assert.equal(state.objects.blobs.length, 1);
  assert.ok([...f.refs.values()].includes(f.saved.get(root)));
  const copied = await runCheckpoint(f, second, state);
  assert.equal(copied.commits, 4);
  assert.equal(f.creates(), 1);
  assert.deepEqual(f.writes, ['blob', 'tree', 'tree', 'tree']);
  assert.equal(f.refs.size, 4);
  assert.equal(f.destination.description, '');
});

test('a lost create response recovers the private destination by its unique marker', async () => {
  const f = fixture();
  const store = historyCheckpoint(storageFixture(), 'account');
  const job = store.begin(config);
  const create = f.api.create.bind(f.api);
  f.api.create = async (...args) => {
    await create(...args);
    throw Error('response lost');
  };
  await assert.rejects(() => runCheckpoint(f, store, job), /response lost/);
  assert.equal(store.read().destinationId, undefined);
  await runCheckpoint(f, store, store.read());
  assert.equal(f.creates(), 1);
  assert.equal(f.refs.size, 4);
});

test('an existing unrelated repository is never adopted automatically', async () => {
  const f = fixture();
  await f.api.create('a', 'a', { private: true, auto_init: true, description: 'unrelated' });
  const store = historyCheckpoint(storageFixture(), 'account');
  await assert.rejects(() => runCheckpoint(f, store, store.begin(config)), /確認できない/);
  assert.equal(f.creates(), 1);
  assert.equal(f.refs.get('heads/main'), seed);
  assert.equal(f.writes.length, 0);
});

test('legacy bootstrap-only destination is reused only with explicit opt-in', async () => {
  const f = fixture();
  await f.api.create('a', 'a', { private: true, auto_init: true, description: 'old copy' });
  const bootstrap = 'repodesk-bootstrap-' + crypto.randomUUID();
  f.refs.delete('heads/main');
  f.refs.set('heads/' + bootstrap, seed);
  f.destination.default_branch = bootstrap;
  const store = historyCheckpoint(storageFixture(), 'account');
  await runCheckpoint(f, store, store.begin({ ...config, reuse: true }));
  assert.equal(f.creates(), 1);
  assert.equal(f.refs.size, 4);
  assert.equal(f.destination.description, 'old copy');
});

test('an interrupted anchor update is reconciled before transferring more commits', async () => {
  const f = fixture();
  const store = historyCheckpoint(storageFixture(), 'account');
  const job = store.begin(config);
  const request = f.api.request.bind(f.api);
  let lost = false;
  f.api.request = async (path, method, body) => {
    const result = await request(path, method, body);
    if (!lost && method === 'PATCH' && path.includes('/git/refs/heads/repodesk-progress-')) {
      lost = true;
      throw Error('anchor response lost');
    }
    return result;
  };
  await assert.rejects(() => runCheckpoint(f, store, job), /anchor response lost/);
  const pending = store.read().anchorPending;
  assert.equal(f.refs.get('heads/' + pending.name), pending.next);
  assert.equal(f.saved.size, 2);
  await runCheckpoint(f, store, store.read());
  assert.equal(f.saved.size, 4);
  assert.equal(f.refs.size, 4);
  assert.equal(f.creates(), 1);
});

test('successful anchor writes do not require a duplicate GET', async () => {
  const f = fixture();
  const store = historyCheckpoint(storageFixture(), 'account');
  const reads = [];
  const get = f.api.get.bind(f.api);
  f.api.get = async (path) => {
    if (path.includes('/git/ref/heads/repodesk-progress-')) reads.push(path);
    return get(path);
  };
  await runCheckpoint(f, store, store.begin(config));
  // Four checks before writes, plus two temporary branches checked during cleanup.
  assert.equal(reads.length, 6);
  assert.equal(f.refs.size, 4);
});
