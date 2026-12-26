import { workerData as data, parentPort } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { ledger } from './ledger.js';
const db=new DatabaseSync(data.file,{timeout:5000});
const api=ledger(db);
const gate=new Int32Array(data.gate);
parentPort.postMessage('ready');
Atomics.wait(gate,0,0,10000);
try {
  const {row,acquired}=api.reserve(data.request);
  const outcome=acquired?api.settle(row.shop,row.request_id,id=>db.prepare('INSERT INTO delivery VALUES(?)').run(id)):row;
  parentPort.postMessage(outcome.status);
} finally {db.close();}
