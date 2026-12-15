/* 假 Supabase client（只給測試用）：js/sb/client.js 帶 ?sbfake=<網址> 時載入 <站台>/test/fake-supabase/client.js 的 createFakeClient；
   測試時用 playwright 的 route 把那個網址指到這個檔。介面只做 client.js／db.js／mp.js 用到的部分。 */
export async function createFakeClient(base) {
  base = String(base || '').replace(/\/+$/, '');
  const KEY = 'fake-sb-session';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const ok = data => ({ data, error: null });
  return {
    restBase: base,
    auth: {
      async getSession() { return ok({ session: load() }); },
      async signInAnonymously() { const r = await fetch(base + '/auth/anon', { method: 'POST' }); const j = await r.json(); const s = { user: j.user, access_token: j.access_token }; localStorage.setItem(KEY, JSON.stringify(s)); return ok({ user: j.user, session: s }); },
      async refreshSession() { const s = load(); return s ? ok({ user: s.user, session: s }) : { data: {}, error: { message: 'no session' } }; },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    },
    async rpc(name, args) {
      const s = load(); let r;
      try { r = await fetch(base + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (s && s.access_token) }, body: JSON.stringify(args || {}) }); }
      catch (e) { return { data: null, error: { message: 'Failed to fetch' }, status: 0 }; }
      const j = await r.json().catch(() => null);
      if (!r.ok) return { data: null, error: j || { message: 'error' }, status: r.status };
      return { data: j, error: null, status: r.status };
    },
  };
}
