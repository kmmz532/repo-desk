import test from 'node:test';
import assert from 'node:assert/strict';
import { filterRepos, validName, bulkRun, GitHub } from '../assets/github.js';
test('filters and sorts without mutating source', () => {
  const a = {
      id: 1,
      full_name: 'a/foo',
      owner: { login: 'a' },
      visibility: 'private',
      archived: false,
      language: 'Java',
      stargazers_count: 2,
    },
    b = {
      id: 2,
      full_name: 'b/bar',
      owner: { login: 'b' },
      visibility: 'public',
      archived: true,
      stargazers_count: 5,
    };
  const list = [a, b];
  assert.deepEqual(filterRepos(list, { sort: 'stars' }), [b, a]);
  assert.deepEqual(filterRepos(list, { search: 'JAVA', visibility: 'private', state: 'active' }), [
    a,
  ]);
  assert.deepEqual(list, [a, b]);
});
test('names reject invalid paths', () => {
  assert.equal(validName('repo-1'), true);
  assert.equal(validName('x/y'), false);
  assert.equal(validName('..'), false);
});
test('bulk continues on failure', async () => {
  const calls = [];
  await bulkRun(
    [1, 2, 3],
    async (n) => {
      if (n === 2) throw Error('failure');
    },
    (n, ok) => calls.push([n, ok]),
  );
  assert.deepEqual(calls, [
    [1, true],
    [2, false],
    [3, true],
  ]);
});
test('API uses fixed host and disallows redirects', async () => {
  let call;
  const api = new GitHub('fake', async (url, opts) => {
    call = { url, opts };
    return new Response(JSON.stringify({ login: 'example' }), { status: 200 });
  });
  assert.deepEqual(await api.get('/user'), { login: 'example' });
  assert.equal(call.url, 'https://api.github.com/user');
  assert.equal(call.opts.redirect, 'error');
  await assert.rejects(() => api.get('//evil.example'));
});

import { parseTopics, changeTopics, validBranch, copyPlan } from '../assets/github.js';
test('topics preserve unrelated names', () => {
  assert.deepEqual(parseTopics('Java, web WEB'), ['java', 'web']);
  assert.deepEqual(changeTopics(['java', 'php'], ['web'], 'add'), ['java', 'php', 'web']);
  assert.deepEqual(changeTopics(['java', 'php'], ['java'], 'remove'), ['php']);
  assert.throws(() => parseTopics('bad/topic'));
});
test('branch validation', () => {
  assert.equal(validBranch('feature/foo'), true);
  for (const n of ['a..b', 'a/.bad', 'a.lock', 'a b', 'a@{b', 'a\\b'])
    assert.equal(validBranch(n), false);
});
test('copy plan rejects duplicate destinations', () => {
  assert.throws(() =>
    copyPlan(
      [
        { name: 'same', full_name: 'a/same' },
        { name: 'same', full_name: 'b/same' },
      ],
      'c',
      '',
      '-copy',
    ),
  );
  assert.equal(
    copyPlan([{ name: 'one', full_name: 'a/one' }], 'b', '', '-copy')[0].name,
    'one-copy',
  );
});
test('branch pagination', async () => {
  let calls = 0;
  const api = new GitHub('fake', async () => {
    calls++;
    return new Response(JSON.stringify([{ name: 'branch-' + calls }]), {
      headers: calls === 1 ? { Link: '<next>; rel="next"' } : {},
    });
  });
  assert.deepEqual(await api.branches({ full_name: 'a/b' }), [
    { name: 'branch-1' },
    { name: 'branch-2' },
  ]);
});

import { initAuth, configured, shared, validateOAuth } from '../assets/auth.js';
test('shared OAuth is enabled without network discovery', async () => {
  await initAuth();
  assert.equal(configured, true);
  assert.equal(shared, true);
  assert.throws(() =>
    validateOAuth({ clientId: 'example123', workerUrl: 'http://example.com' }, null),
  );
});

import {
  featurePatch,
  renamePlan,
  branchMerged,
  metadataBackup,
  restorePatch,
  gitCopyCommands,
} from '../assets/github.js';
test('features only change explicit booleans', () =>
  assert.deepEqual(
    featurePatch(
      { has_issues: true, has_wiki: false },
      { has_issues: true, has_wiki: true, has_discussions: '' },
    ),
    { has_wiki: true },
  ));
test('rename rejects collisions and uses literal replacement', () => {
  const a = { name: 'old-app', full_name: 'a/old-app', owner: { login: 'a' } },
    b = { name: 'new-app', full_name: 'a/new-app', owner: { login: 'a' } };
  assert.equal(renamePlan([a], 'old', 'new')[0].name, 'new-app');
  assert.throws(() => renamePlan([a, b], 'old', 'new'));
});
test('merged branch requires ancestry', () => {
  assert.equal(branchMerged({ status: 'behind', merge_base_commit: { sha: 'a' } }, 'a'), true);
  assert.equal(branchMerged({ status: 'diverged', merge_base_commit: { sha: 'a' } }, 'a'), false);
});
test('restore never changes visibility or owner', () => {
  const r = {
    id: 1,
    full_name: 'a/b',
    description: 'old',
    has_issues: true,
    visibility: 'private',
  };
  const backup = metadataBackup([r]).repositories[0];
  assert.deepEqual(restorePatch({ ...r, description: 'new', visibility: 'public' }, backup), {
    description: 'old',
  });
  assert.throws(() => restorePatch({ ...r, id: 2 }, backup));
});
test('history commands avoid mirror push and tokens', () => {
  const commands = gitCopyCommands('a/b', 'a/c', 'feature/foo');
  assert.match(commands, /refs\/heads\/feature\/foo:refs\/heads\/main/);
  assert.throws(() => gitCopyCommands('a/b', 'a/b'));
  assert.throws(() => gitCopyCommands('a/b', 'evil/invalid;command'));
});

test('default transport preserves native fetch receiver', async () => {
  const saved = globalThis.fetch;
  try {
    globalThis.fetch = function () {
      assert.equal(this, globalThis);
      return Promise.resolve(new Response(JSON.stringify({ login: 'ok' })));
    };
    assert.deepEqual(await new GitHub('test').get('/user'), { login: 'ok' });
  } finally {
    globalThis.fetch = saved;
  }
});

test('history copy can pin a selected commit', () => {
  const sha = 'a'.repeat(40);
  const command = gitCopyCommands('a/b', 'a/c', 'main', sha);
  assert.match(command, new RegExp(sha + ':refs/heads/main'));
  assert.match(command, /--single-branch --no-tags/);
  assert.match(command, /&&/);
  assert.throws(() => gitCopyCommands('a/b', 'a/c', 'main', 'invalid'));
});

test('API telemetry reports actual pending and completed requests without exposing credentials', async () => {
  let complete;
  const api = new GitHub('secret-token', () => new Promise((resolve) => (complete = resolve)));
  const events = [];
  const unsubscribe = api.observeRequests((event) => events.push(event));
  const request = api.get('/user');
  assert.equal(events[0].phase, 'start');
  complete(new Response('{"login":"example"}'));
  await request;
  assert.equal(events[1].phase, 'success');
  assert.equal(events[1].id, events[0].id);
  assert.ok(!JSON.stringify(events).includes('secret-token'));
  unsubscribe();
});

test('API cancellation aborts an in-flight GET and reports failure', async () => {
  const controller = new AbortController();
  const events = [];
  const api = new GitHub(
    'fake',
    (url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
  );
  api.observeRequests((event) => events.push(event.phase));
  const request = api.get('/user', { signal: controller.signal });
  controller.abort(Error('cancelled'));
  await assert.rejects(request, /cancelled/);
  assert.deepEqual(events, ['start', 'failure']);
});
