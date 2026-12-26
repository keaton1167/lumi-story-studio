// P-02: UTC calendar months. All local workspaces are test data; no live billing.
export const localPolicy = {
  month: ms => new Date(ms).toISOString().slice(0,7),
  resetAt: ms => {
    const d=new Date(ms);
    return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);
  },
  limit: plan => plan === 'Pro' ? 100 : 5,
  windowMs: 30000,
  test: true,
};

// CNY / million tokens, indicative snapshot, not a provider invoice.
// Use the off-peak estimate as the lower bound (no holiday calendar); never substitute 0 for missing usage.
export function cost(config, meter) {
  const {usage,servedModel,model}=meter;
  const input=usage?.prompt_tokens, output=usage?.completion_tokens, hit=usage?.prompt_cache_hit_tokens;
  if (new URL(config.base).hostname !== 'api.deepseek.com' || (servedModel??model)!=='deepseek-flash' ||
      ![input,output,hit].every(n=>Number.isSafeInteger(n) && n>=0) || hit>input) return [null,null];
  return [(input-hit+hit*0.02+output*4)/1e6,'2026-12-26:flash:off-peak-reference'];
}
