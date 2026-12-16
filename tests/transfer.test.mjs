import test from 'node:test';
import assert from 'node:assert/strict';
import { planTransfers, executeTransfers } from '../assets/transfer.js';

const destination = { id: 9, login: 'next', type: 'User' };
const source = (id, name, archived = false) => ({
  id,
  name,
  full_name: 'old/' + name,
  owner: { login: 'old' },
  archived,
  permissions: { admin: true },
});
function fixture({ conflict = false, immediate = false, ambiguous = false } = {}) {
  const repos = [source(1, 'one'), source(2, 'two', true)];
  const calls = [];
  const api = {
    async get(path) {
      if (path === '/users/next') return destination;
      if (path === '/repos/old/one') return repos[0];
      if (path === '/repos/old/two') return repos[1];
      if (path === '/repos/next/one') {
        if (conflict || (immediate && calls.length))
          return { ...repos[0], owner: { login: 'next' }, id: conflict ? 99 : 1 };
      }
      throw Object.assign(Error('not found'), { status: 404 });
    },
    async transfer(repo, owner, name) {
      calls.push([repo.id, owner, name]);
      if (ambiguous) throw Error('network disconnected');
      return { data: {} };
    },
  };
  return { api, repos, calls };
}

test('preflight skips archived or colliding repositories without mutations', async () => {
  const { api, repos, calls } = fixture({ conflict: true });
  const plan = await planTransfers(api, repos, destination);
  assert.equal(plan.ready.length, 0);
  assert.equal(plan.skipped.length, 2);
  assert.equal(calls.length, 0);
});

test('transfer request is not counted as confirmed until ownership and ID match', async () => {
  for (const options of [{}, { immediate: true }, { ambiguous: true }]) {
    const { api, repos, calls } = fixture(options);
    const counts = await executeTransfers(
      api,
      [repos[0]],
      destination,
      () => {},
      async () => {},
    );
    assert.deepEqual(calls, [[1, 'next', 'one']]);
    assert.equal(counts.confirmed, options.immediate ? 1 : 0);
    assert.equal(counts.pending, !options.immediate && !options.ambiguous ? 1 : 0);
    assert.equal(counts.unknown, options.ambiguous ? 1 : 0);
  }
});

test('duplicate target names are excluded before submission', async () => {
  const { api, repos, calls } = fixture();
  const duplicate = { ...repos[0], id: 3, full_name: 'other/one' };
  const plan = await planTransfers(api, [repos[0], duplicate], destination);
  assert.equal(plan.ready.length, 0);
  assert.equal(plan.skipped.length, 2);
  assert.equal(calls.length, 0);
});
