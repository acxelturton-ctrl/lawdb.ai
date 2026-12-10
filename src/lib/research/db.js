// Two ways to reach a database with the same small interface the Worker's D1 has: prepare(sql).bind(...args).first() / .all() / .run()
//   fromSqlite(node:sqlite database)   a local file or an in-memory database (the tests, and the offline pilot)
//   d1Rest({ accountId, databaseId, token })   the live D1 database over Cloudflare's HTTP API (the runner in GitHub Actions)

export function fromSqlite(db) {
  return {
    prepare(sql) {
      const st = db.prepare(sql); let args = [];
      const o = {
        bind(...a) { args = a.map((x) => (x === undefined ? null : x)); return o; },
        async first() { return st.get(...args) ?? null; },
        async all() { return { results: st.all(...args) }; },
        async run() { const r = st.run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
      };
      return o;
    },
  };
}

export function d1Rest({ accountId, databaseId, token, fetchImpl = fetch }) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
  async function query(sql, params) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ sql, params }) });
      if ((res.status === 429 || res.status >= 500) && attempt < 4) { await new Promise((r) => setTimeout(r, 500 * 2 ** attempt)); continue; }
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.success === false) throw new Error(`D1 ${res.status}: ${(body.errors || []).map((e) => e.message).join('; ') || 'request failed'}`);
      return body.result?.[0] || { results: [], meta: {} };
    }
  }
  return {
    prepare(sql) {
      let args = [];
      const o = {
        bind(...a) { args = a.map((x) => (x === undefined ? null : x)); return o; },
        async first() { return (await query(sql, args)).results?.[0] ?? null; },
        async all() { return { results: (await query(sql, args)).results || [] }; },
        async run() { const r = await query(sql, args); return { meta: { last_row_id: r.meta?.last_row_id, changes: r.meta?.changes } }; },
      };
      return o;
    },
  };
}
