import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectFork, scanForks } from '../assets/forks.js';

const base = 'a'.repeat(40);
const head = 'b'.repeat(40);
const fork = {
  id: 1,
  full_name: 'me/fork',
  fork: true,
  owner: { login: 'me' },
  permissions: { admin: true },
  parent: { id: 2, full_name: 'other/original' },
  default_branch: 'main',
};
const parent = { id: 2, full_name: 'other/original', default_branch: 'main' };
const branch = (name, sha) => ({ name, commit: { sha } });
function apiFor({ extra = false, diverged = false, tag = false, unavailable = false } = {}) {
  return {
    async get(path) {
      if (path === '/repos/me/fork') return fork;
      if (path === '/repos/other/original') {
        if (unavailable) throw Object.assign(Error('not found'), { status: 404 });
        return parent;
      }
      if (path === '/repos/me/fork/git/matching-refs/tags/')
        return tag ? [{ ref: 'refs/tags/v1', object: { sha: base, type: 'commit' } }] : [];
      if (path === '/repos/other/original/git/matching-refs/tags/') return [];
      assert.fail(path);
    },
    async branches(repo) {
      return repo.id === 1
        ? [branch('main', base), ...(extra ? [branch('work', base)] : [])]
        : [branch('main', head)];
    },
    async compare(repo, from, to) {
      assert.equal(repo.id, 2);
      assert.equal(from, base);
      assert.equal(to, head);
      return {
        status: diverged ? 'diverged' : 'ahead',
        behind_by: diverged ? 1 : 0,
        base_commit: { sha: base },
        merge_base_commit: { sha: base },
      };
    },
  };
}
test('fork behind upstream is a candidate, but extra branches or tags and diverged history are not', async () => {
  assert.equal(await inspectFork(apiFor(), fork, 'me'), true);
  for (const options of [{ extra: true }, { diverged: true }, { tag: true }])
    assert.equal(await inspectFork(apiFor(options), fork, 'me'), false);
});
test('unavailable parent is not a candidate and foreign ownership is excluded', async () => {
  const result = await scanForks(
    apiFor({ unavailable: true }),
    [
      fork,
      {
        ...fork,
        id: 3,
        owner: { login: 'team' },
      },
    ],
    'me',
  );
  assert.equal(result.candidates.size, 0);
  assert.equal(result.total, 1);
  assert.equal(result.unknown, 1);
});
