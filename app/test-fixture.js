// Isolated data exclusively for the CLI probe and protocol tests. Never seed a merchant workspace.
import { DatabaseSync } from 'node:sqlite';
export function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE product(shop TEXT,id TEXT,name TEXT,price_usd INTEGER,notes TEXT);
    CREATE TABLE review(shop TEXT,product TEXT,body TEXT);
    CREATE TABLE post(shop TEXT,id TEXT,headline TEXT,body TEXT,cta TEXT,confirmed INTEGER);
    CREATE TABLE click(shop TEXT,post TEXT,valid INTEGER,test INTEGER);
    INSERT INTO product VALUES ('demo','p1','Amber Hearth',32,'Amber and cedar');
    INSERT INTO review VALUES ('demo','p1','Soft woody scent for quiet evenings.'),('demo','p1','I liked the subtle cedar.');
    INSERT INTO post VALUES ('demo','v1','Evening glow','Amber and cedar for slow evenings.','Learn more',1);
    INSERT INTO click VALUES ('demo','v1',1,0),('demo','v1',0,0),('demo','v1',1,1),('other','v1',1,0);`);
  return db;
}

export { toolsFor } from './tools.js';
