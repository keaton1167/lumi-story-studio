export function toolsFor(db, shop, product, post, published = true, performance) {
  const registry = {};
  const summaries = {
    get_product_details: rows=>({source:'Sample catalog',count:rows.length}),
    get_customer_reviews: rows=>({source:'Sample reviews',count:rows.length}),
    get_post_version: ()=>({source:'Selected Story',post_id:post}),
    get_campaign_performance: rows=>({source:'Tracked short link',post_id:post,valid_clicks:rows[0].valid_clicks})
  };
  function register(name, description, field, allowed, sql) {
    const query = typeof sql==='function' ? sql : db.prepare(sql);
    registry[name] = {
      summary: summaries[name],
      schema: { name, description, parameters: { type: 'object', required: [field], additionalProperties: false,
        properties: { [field]: { type: 'string', enum: [allowed] } } } },
      execute(args) {
        if (!args || Object.keys(args).length !== 1 || args[field] !== allowed) throw Error('BAD_TOOL_ARGS');
        const rows = typeof query==='function' ? query() : query.all(shop, allowed);
        if (!rows.length && field === 'post_id') throw Error('POST_UNAVAILABLE');
        return rows;
      }
    };
  }
  register('get_product_details','Look up product price and scent notes.','product_id',product,
    'SELECT name,price_usd,notes FROM product WHERE shop=? AND id=?');
  register('get_customer_reviews','Find actual buyer feedback for this item.','product_id',product,
    'SELECT body FROM review WHERE shop=? AND product=? LIMIT 5');
  if (post) register('get_post_version','Read original Story wording and CTA.','post_id',post,
    'SELECT headline,body,cta FROM post WHERE shop=? AND id=?');
  if (post && published) register('get_campaign_performance','Get tracked valid clicks for a confirmed version, not impressions or orders.','post_id',post,
    performance ?? `SELECT count(c.post) AS valid_clicks FROM post p LEFT JOIN click c
     ON p.shop=c.shop AND p.id=c.post AND c.valid=1 AND c.test=0
     WHERE p.shop=? AND p.id=? AND p.confirmed=1 GROUP BY p.id`);
  return registry;
}
