import test from 'node:test';
import assert from 'node:assert/strict';
import { visibilityPatch, verifyRepository, snapshot } from '../assets/operations.js';
const repo = { id: 1, full_name: 'a/b', visibility: 'private', permissions: { admin: true } };
test('visibility requires confirmation and rejects stale state', () => {
  assert.deepEqual(visibilityPatch(repo, repo, 'public', 'PUBLIC'), { private: false });
  assert.deepEqual(visibilityPatch(repo, repo, 'private', ''), {});
  assert.throws(() => visibilityPatch(repo, repo, 'public', 'wrong'));
  assert.throws(() => visibilityPatch(repo, { ...repo, visibility: 'public' }, 'public', 'PUBLIC'));
  assert.throws(() => visibilityPatch(repo, { ...repo, fork: true }, 'public', 'PUBLIC'));
});
test('verification checks identity and permissions', async () => {
  await assert.rejects(() =>
    verifyRepository({ get: async () => ({ ...repo, id: 2 }) }, repo, true),
  );
  await assert.rejects(() =>
    verifyRepository({ get: async () => ({ ...repo, permissions: { admin: false } }) }, repo, true),
  );
});
test('snapshot deduplicates identical blobs and pins commit', async () => {
  const sha = 'a'.repeat(40);
  let reads = 0,
    writes = 0;
  const api = {
    get: async (path) => {
      if (path.endsWith('/git/commits/' + sha)) return { tree: { sha: 'tree' } };
      if (path.includes('/git/trees/'))
        return {
          tree: [
            { type: 'blob', sha: 'blob', path: 'a', size: 1, mode: '100644' },
            { type: 'blob', sha: 'blob', path: 'b', size: 1, mode: '100644' },
          ],
        };
      if (path.includes('/git/blobs/')) {
        reads++;
        return { encoding: 'base64', content: 'YQ==', size: 1 };
      }
      if (path.includes('/git/ref/')) return { object: { sha: writes === 1 ? 'new' : 'old' } };
      throw Error(path);
    },
    create: async () => ({ full_name: 'a/c', default_branch: 'main' }),
    request: async (path, method, body) => {
      if (path.endsWith('/git/blobs')) return { data: { sha: 'target-blob' } };
      if (path.endsWith('/git/trees')) {
        assert.equal(body.tree.length, 2);
        return { data: { sha: 'newtree' } };
      }
      if (path.endsWith('/git/commits')) return { data: { sha: 'new' } };
      if (method === 'PATCH') {
        writes++;
        return { data: {} };
      }
      throw Error(path);
    },
  };
  await snapshot(repoApi(api), { login: 'a' }, repo, 'a', 'c', sha, true);
  assert.equal(reads, 1);
  assert.equal(api.blobWrites, 1);
});
function repoApi(api) {
  const original = api.request;
  api.blobWrites = 0;
  api.request = (...args) => {
    if (args[0].endsWith('/git/blobs')) api.blobWrites++;
    return original(...args);
  };
  return api;
}

test('workflow scope is checked before creating a destination', async () => {
  const api = {
    scopes: ['repo'],
    get: async (path) =>
      path.includes('/git/commits/')
        ? { tree: { sha: 'tree' } }
        : { tree: [{ type: 'blob', path: '.github/workflows/ci.yml', size: 1 }] },
    create: async () => assert.fail('must not create a destination'),
  };
  await assert.rejects(
    () => snapshot(api, { login: 'a' }, repo, 'a', 'c', 'a'.repeat(40)),
    /workflow権限/,
  );
});
