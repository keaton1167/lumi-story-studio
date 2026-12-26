// The caller supplies the authenticated merchant and its billing period/limit, never the browser.
import { randomUUID } from 'node:crypto';

export function setupLedger(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS generation_requests (
    shop TEXT NOT NULL, request_id TEXT NOT NULL, period TEXT NOT NULL,
    input_digest TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('reserved','blocked','failed','expired','succeeded')),
    deadline INTEGER NOT NULL, post_id TEXT, PRIMARY KEY(shop,request_id),
    CHECK((status='succeeded') = (post_id IS NOT NULL))
  ); CREATE INDEX IF NOT EXISTS ix_usage ON generation_requests(shop,period,status)`);
}

export function atomic(db, fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) { db.exec('ROLLBACK'); throw err; }
}

// Authoritative usage: one succeeded row = one debit. No separately mutable balance.
export function ledger(db, { now=Date.now, leaseMs=90000, onTerminal=()=>{} } = {}) {
  const read = db.prepare('SELECT * FROM generation_requests WHERE shop=? AND request_id=?');
  const used = db.prepare(`SELECT count(*) AS n FROM generation_requests WHERE shop=? AND period=? AND status IN ('reserved','succeeded')`);
  const expired = db.prepare(`UPDATE generation_requests SET status='expired' WHERE shop=? AND status='reserved' AND deadline<=? RETURNING *`);
  function recover(shop,at) {
    for (const row of expired.all(shop,at)) onTerminal(row);
  }
  function status(shop,id) {
    return atomic(db,()=>{recover(shop,now());return read.get(shop,id);});
  }
  function reserve({shop,id,period,limit,digest}) {
    return atomic(db,()=>{
      const at=now();
      recover(shop,at);
      const previous=read.get(shop,id);
      if(previous) {
        if(previous.input_digest!==digest) throw Error('REQUEST_CONFLICT');
        return { row:previous, acquired:false };
      }
      if(!Number.isInteger(limit) || limit < 0) throw Error('INVALID_LIMIT');
      const acquired=used.get(shop,period).n < limit;
      db.prepare(`INSERT INTO generation_requests(shop,request_id,period,input_digest,status,deadline) VALUES(?,?,?,?,?,?)`)
        .run(shop,id,period,digest,acquired?'reserved':'blocked',at+leaseMs);
      const row=read.get(shop,id);
      if(!acquired) onTerminal(row);
      return {row,acquired};
    });
  }
  // Synchronous SQLite writes only inside persist / onTerminal, never AI or network work.
  function settle(shop,id,persist) {
    return atomic(db,()=>{
      recover(shop,now());
      const current=read.get(shop,id);
      if(!current) throw Error('UNKNOWN_REQUEST');
      if(current.status!=='reserved') return current;
      const postId=persist ? randomUUID() : null;
      if(persist && persist(postId)?.then) throw Error('ASYNC_WRITE');
      db.prepare('UPDATE generation_requests SET status=?,post_id=? WHERE shop=? AND request_id=?')
        .run(persist?'succeeded':'failed',postId,shop,id);
      const row=read.get(shop,id);
      onTerminal(row);
      return row;
    });
  }
  return {reserve,status,settle,recoverShop:shop=>atomic(db,()=>recover(shop,now()))};
}
