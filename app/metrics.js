// Internal offline reporting only. Never mount on a merchant endpoint.
const WEEK=168*3600000;
const ratio=(numerator,denominator,pending)=>({numerator,denominator,pending,rate:denominator?numerator/denominator:null});

export function republication(db,asOf) {
  const {n,d,p}=db.prepare(`WITH ranked AS (
    SELECT a.*,row_number() OVER (PARTITION BY a.shop ORDER BY a.confirmedAt,a.confirmation_order,a.rowid) seq
    FROM post a JOIN shop s ON s.id=a.shop
    WHERE s.is_test=0 AND a.confirmed=1 AND a.confirmedAt<=:asOf
  ), firsts AS (SELECT *,confirmedAt+:week cutoff FROM ranked WHERE seq=1)
  SELECT count(*) FILTER(WHERE cutoff<=:asOf) d, count(*) FILTER(WHERE cutoff>:asOf) p,
    count(*) FILTER(WHERE cutoff<=:asOf AND EXISTS (
      SELECT 1 FROM post b JOIN exposure v ON v.shop=b.shop AND v.id=b.report
      WHERE b.shop=a.shop AND b.campaign=a.campaign AND b.parent=a.id AND b.confirmed=1
      AND v.kind='report_viewed' AND json_extract(v.props,'$.report_type')='single'
      AND json_extract(v.props,'$.post_id')=a.id AND a.confirmedAt<=v.visibleAt
      AND v.visibleAt<=b.created AND b.created<=b.confirmedAt AND b.confirmedAt<=cutoff
    )) n FROM firsts a`).get({asOf,week:WEEK});
  const stats=ratio(n,d,p);
  const next=d<100?'extend':stats.rate<.15?'pause':stats.rate<.25?'revise':'target_met';
  return {...stats,target:.25,next}; // Target met is not approval to expand with negative margin.
}

export function paidCohort(db,{start,end,asOf,sources}) {
  // Month bounds are supplied by the report, never inferred from the date of a renewal.
  const {n,d,total}=db.prepare(`WITH receipts AS (
    SELECT p.*,row_number() OVER (PARTITION BY p.shop ORDER BY p.paid_at,p.rowid) seq
    FROM payment p WHERE p.is_test=0 AND provider!='demo' AND amount>0 AND paid_at<=:asOf
  ), firsts AS (
    SELECT p.* FROM receipts p JOIN shop s ON s.id=p.shop
    WHERE p.seq=1 AND p.period_no=1 AND s.is_test=0 AND s.registered>=:start AND s.registered<:end
    AND p.paid_at>=s.registered AND p.paid_at<:end AND (p.refunded_at IS NULL OR p.refunded_at>:asOf)
    AND json_extract(s.attribution,'$.utm_source') IN (SELECT value FROM json_each(:sources))
  ) SELECT count(*) total,count(*) FILTER(WHERE a.period_end+:week<=:asOf) d,
    count(*) FILTER(WHERE a.period_end+:week<=:asOf AND EXISTS (
      SELECT 1 FROM receipts b WHERE b.shop=a.shop AND b.subscription_id=a.subscription_id
      AND b.provider=a.provider AND b.period_no=2 AND b.paid_at BETWEEN a.period_end AND a.period_end+:week
      AND (b.refunded_at IS NULL OR b.refunded_at>:asOf)
    )) n FROM firsts a`).get({start,end,asOf,week:WEEK,sources:JSON.stringify(sources)});
  return {firstPaid:total,firstPaidTarget:100,renewal:{...ratio(n,d,total-d),target:.6}};
}
