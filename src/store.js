const crypto = require('crypto');

const META_KEY = 'devinSwitch.accounts';
const CURRENT_KEY = 'devinSwitch.current';
const credKey = id => `devinSwitch.cred.${id}`;

class Store {
  constructor(context) {
    this.state = context.globalState;
    this.secrets = context.secrets;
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
