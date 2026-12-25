const crypto = require('crypto');

const META_KEY = 'devinSwitch.v2.accounts';
const CURRENT_KEY = 'devinSwitch.v2.current';
const credKey = id => `devinSwitch.v2.cred.${id}`;

const OLD_META_KEY = 'devinSwitch.accounts';
const OLD_CURRENT_KEY = 'devinSwitch.current';
const oldCredKey = id => `devinSwitch.cred.${id}`;

class Store {
  constructor(context) {
    this.state = context.globalState;
    this.secrets = context.secrets;
  }

  /**
   * Move data from the v1 keys to v2 and delete the v1 credentials. Windows still running an old version then
   * find no credentials, so they can no longer log the IDE in as another account.
   */
  async migrate() {
    const old = this.state.get(OLD_META_KEY, []);
    if (!old.length) return 0;
    let moved = 0;
    for (const a of old) {
      const raw = await this.secrets.get(oldCredKey(a.id));
      if (!raw) continue;
      await this.secrets.store(credKey(a.id), raw);
      if (await this.secrets.get(credKey(a.id)) !== raw) throw new Error('迁移凭据后校验失败');
      moved++;
    }
    const known = new Set(this.list().map(a => a.id));
    await this.state.update(META_KEY, [...this.list(), ...old.filter(a => !known.has(a.id))]);
    if (!this.currentId && this.state.get(OLD_CURRENT_KEY)) await this.setCurrent(this.state.get(OLD_CURRENT_KEY));
    for (const a of old) await this.secrets.delete(oldCredKey(a.id));
    await this.state.update(OLD_META_KEY, []);
    await this.state.update(OLD_CURRENT_KEY, undefined);
    return moved;
  }

  list() { return this.state.get(META_KEY, []); }
  get(id) { return this.list().find(a => a.id === id); }
  get currentId() { return this.state.get(CURRENT_KEY); }
  setCurrent(id) { return this.state.update(CURRENT_KEY, id); }

  async credentials(id) {
    const raw = await this.secrets.get(credKey(id));
    return raw ? JSON.parse(raw) : undefined;
  }

  async saveCredentials(id, cred) { await this.secrets.store(credKey(id), JSON.stringify(cred)); }

  /** Insert or merge by email / auth1 token. Returns { account, created }. */
  async upsert(entry) {
    const list = this.list();
    const existing = list.find(a => (entry.email && a.email === entry.email) || (entry.auth1 && a.auth1Tail === entry.auth1.slice(-8)));
    const id = existing?.id || crypto.randomUUID();
    const prev = existing ? await this.credentials(id) : undefined;
    const cred = { ...prev, ...Object.fromEntries(Object.entries(entry).filter(([, v]) => v)) };
    await this.saveCredentials(id, cred);
    const meta = { ...existing, id, email: cred.email || existing?.email || '', auth1Tail: cred.auth1?.slice(-8) || existing?.auth1Tail || '', addedAt: existing?.addedAt || Date.now() };
    await this.state.update(META_KEY, existing ? list.map(a => (a.id === id ? meta : a)) : [...list, meta]);
    return { account: meta, created: !existing };
  }

  async patch(id, fields) {
    await this.state.update(META_KEY, this.list().map(a => (a.id === id ? { ...a, ...fields } : a)));
  }

  async remove(id) {
    await this.state.update(META_KEY, this.list().filter(a => a.id !== id));
    await this.secrets.delete(credKey(id));
    if (this.currentId === id) await this.setCurrent(undefined);
  }
}

module.exports = { Store };
