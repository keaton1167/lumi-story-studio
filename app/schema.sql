PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS visitor(
  session TEXT PRIMARY KEY, anonymous_id TEXT UNIQUE NOT NULL, first_touch TEXT NOT NULL,
  merchant TEXT UNIQUE, created INTEGER NOT NULL, landed INTEGER
);
CREATE TABLE IF NOT EXISTS shop(
  id TEXT PRIMARY KEY, registered INTEGER NOT NULL, attribution TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'Free' CHECK(plan IN ('Free','Pro')), is_test INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS product(
  shop TEXT REFERENCES shop(id), id TEXT, name TEXT, price_usd INTEGER, notes TEXT, PRIMARY KEY(shop,id)
);
CREATE TABLE IF NOT EXISTS review(
  shop TEXT, product TEXT, body TEXT, FOREIGN KEY(shop,product) REFERENCES product(shop,id)
);
CREATE TABLE IF NOT EXISTS campaign(
  shop TEXT, id TEXT, product TEXT NOT NULL, goal TEXT NOT NULL, created INTEGER,
  PRIMARY KEY(shop,id), FOREIGN KEY(shop,product) REFERENCES product(shop,id)
);
CREATE TABLE IF NOT EXISTS post(
  shop TEXT, id TEXT PRIMARY KEY, campaign TEXT, product TEXT NOT NULL,
  parent TEXT REFERENCES post(id), report TEXT, version INTEGER NOT NULL,
  headline TEXT NOT NULL, body TEXT NOT NULL, cta TEXT NOT NULL,
  link TEXT UNIQUE NOT NULL, created INTEGER NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0, confirmedAt INTEGER,
  UNIQUE(shop,campaign,version), FOREIGN KEY(shop,campaign) REFERENCES campaign(shop,id),
  FOREIGN KEY(shop,product) REFERENCES product(shop,id)
);
CREATE TABLE IF NOT EXISTS click(
  id TEXT PRIMARY KEY, shop TEXT, post TEXT REFERENCES post(id), at INTEGER, fingerprint TEXT,
  valid INTEGER, test INTEGER, reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_click ON click(shop,post,valid,test,at);
CREATE TABLE IF NOT EXISTS payment(
  provider TEXT, transaction_id TEXT, shop TEXT REFERENCES shop(id), subscription_id TEXT,
  period_no INTEGER, period_end INTEGER, amount INTEGER, currency TEXT, paid_at INTEGER,
  attribution TEXT, is_test INTEGER, refunded_at INTEGER, PRIMARY KEY(provider,transaction_id)
);
CREATE TABLE IF NOT EXISTS events(
  event_id TEXT PRIMARY KEY, name TEXT NOT NULL, occurred_at INTEGER NOT NULL, platform TEXT NOT NULL,
  merchant_id TEXT, is_test INTEGER NOT NULL, properties TEXT NOT NULL CHECK(json_valid(properties)),
  CHECK(name IN ('landing_viewed','signup_completed','generation_finished','publish_confirmed',
    'short_link_clicked','report_viewed','paywall_viewed','payment_succeeded'))
);
CREATE INDEX IF NOT EXISTS ix_events ON events(merchant_id,name,occurred_at);
CREATE TABLE IF NOT EXISTS exposure(
  id TEXT PRIMARY KEY, shop TEXT, kind TEXT, props TEXT, visibleAt INTEGER
);
CREATE TABLE IF NOT EXISTS runs(
  shop TEXT, id TEXT, thread TEXT NOT NULL, product TEXT, campaign TEXT,
  mode TEXT, input TEXT NOT NULL, parent TEXT, report TEXT, created INTEGER,
  status TEXT NOT NULL, output TEXT, error TEXT, finished INTEGER,
  PRIMARY KEY(shop,id)
);
CREATE INDEX IF NOT EXISTS ix_thread ON runs(shop,thread,created);
CREATE TABLE IF NOT EXISTS closed_context(
  shop TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, closed_at INTEGER NOT NULL,
  PRIMARY KEY(shop,kind,ref)
);
CREATE TABLE IF NOT EXISTS wall_action(
  token TEXT PRIMARY KEY REFERENCES exposure(id), shop TEXT NOT NULL,
  request_id TEXT, campaigns TEXT, UNIQUE(shop,request_id)
);
CREATE TABLE IF NOT EXISTS demo_session(
  owner TEXT PRIMARY KEY REFERENCES visitor(session), active TEXT UNIQUE REFERENCES visitor(session),
  scene TEXT NOT NULL, fault TEXT
);
CREATE TABLE IF NOT EXISTS sample_history(
  post_id TEXT PRIMARY KEY REFERENCES post(id), shop TEXT NOT NULL REFERENCES shop(id), period TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tool_calls(
  shop TEXT, request_id TEXT, name TEXT, phase TEXT, at INTEGER
);
CREATE TABLE IF NOT EXISTS model_usage(
  shop TEXT, request_id TEXT, round INTEGER, model TEXT, started INTEGER,
  input_tokens INTEGER, cached_tokens INTEGER, output_tokens INTEGER,
  estimate_cny REAL, rate_version TEXT, PRIMARY KEY(shop,request_id,round)
);
-- No response text, prompt or arbitrary provider field names in diagnostics.
CREATE TABLE IF NOT EXISTS card_rejections(
  shop TEXT, request_id TEXT, round INTEGER, reason TEXT NOT NULL, field TEXT, retry INTEGER NOT NULL,
  PRIMARY KEY(shop,request_id,round)
);
CREATE TABLE IF NOT EXISTS demo_clock(
  shop TEXT PRIMARY KEY REFERENCES shop(id), days INTEGER NOT NULL DEFAULT 0,
  opening INTEGER NOT NULL DEFAULT 0, period TEXT NOT NULL
);
