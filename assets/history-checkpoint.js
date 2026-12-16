// A single resumable history job per credential and tab. No credentials or file bytes.
export function historyCheckpoint(storage, key) {
  const prefix = key + ':object:';
  const read = () => {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const state = JSON.parse(raw);
    if (state.version !== 1 || !state.config || !state.objects)
      throw Error('履歴の再開情報が不正。破棄してから再実行すること。');
    return state;
  };
  const save = (state) => {
    storage.setItem(key, JSON.stringify(state));
    return state;
  };
  const clear = () => {
    for (let i = storage.length - 1; i >= 0; i--) {
      const item = storage.key(i);
      if (item?.startsWith(prefix)) storage.removeItem(item);
    }
    storage.removeItem(key);
  };
  let budget = 750000;
  for (let i = 0; i < storage.length; i++) {
    const item = storage.key(i);
    if (item?.startsWith(prefix)) budget -= storage.getItem(item).length;
  }
  return {
    read,
    save,
    clear,
    begin(config) {
      const old = read();
      if (old) {
        if (JSON.stringify(old.config) !== JSON.stringify(config))
          throw Error('別の履歴コピーが中断中。先に再開または破棄すること。');
        return old;
      }
      return save({
        version: 1,
        config,
        id: crypto.randomUUID(),
        objects: { blobs: [], trees: [], commits: [], tags: [] },
      });
    },
    async object(path, fetchObject) {
      const cached = storage.getItem(prefix + path);
      if (cached) return JSON.parse(cached);
      const value = await fetchObject();
      // Metadata cache is optional. Reserve storage for the actual transfer journal.
      const serialized = JSON.stringify(value);
      if (serialized.length <= budget) {
        try {
          storage.setItem(prefix + path, serialized);
          budget -= serialized.length;
        } catch {
          budget = 0;
        }
      }
      return value;
    },
  };
}

export async function withHistoryLock(destination, action) {
  if (!globalThis.navigator?.locks)
    throw Error('このブラウザでは安全な履歴コピーの排他制御を利用できない。');
  return navigator.locks.request(
    'repodesk:history:' + destination.toLowerCase(),
    { ifAvailable: true },
    async (lock) => {
      if (!lock) throw Error('別のタブで同じ宛先へのコピーが実行中。');
      return action();
    },
  );
}
