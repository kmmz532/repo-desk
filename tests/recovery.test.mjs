import test from 'node:test';
import assert from 'node:assert/strict';
import { recoveryStore, recoverableTargets } from '../assets/recovery.js';

test('reload resumes only pending identities, not in-flight or successful requests', () => {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  const repos = [1, 2, 3, 4].map((id) => ({ id, name: 'r' + id, full_name: 'a/r' + id }));
  const first = recoveryStore(storage, 'account-a');
  const job = first.begin('delete', repos, {}, [3]);
  first.mark(job, repos[0], 'done');
  first.mark(job, repos[1], 'running');
  const second = recoveryStore(storage, 'account-a');
  const restored = second.read();
  assert.deepEqual(recoverableTargets(restored, repos), repos.slice(2));
  assert.deepEqual(restored.forks, [3]);
  assert.equal(recoveryStore(storage, 'account-b').read(), null);
  assert.throws(() => second.begin('delete', repos, {}), /未完了/);
  assert.throws(() => second.begin('delete', [repos[0]], {}, [], true), /再実行/);
  assert.deepEqual(recoverableTargets(restored, [{ ...repos[2], full_name: 'b/r3' }]), []);
});
