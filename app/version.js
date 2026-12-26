// The service loads parent and actual single-report view by scoped lookup, not from model output.
export function origin(shop, entry, parent, view) {
  if(entry==='new' && !parent && !view) return {parent:null,report:null};
  if(!parent || parent.shop!==shop) throw Error('BAD_PARENT');
  if(entry==='report') {
    if(!view?.id || view.shop!==shop || view.type!=='single' || view.post!==parent.id ||
       view.campaign!==parent.campaign || parent.confirmedAt==null || !(view.visibleAt>=parent.confirmedAt))
      throw Error('BAD_REPORT_ORIGIN');
  } else if(entry!=='direct' || view) throw Error('BAD_ENTRY');
  return {campaign:parent.campaign,parent:parent.id,report:view?.id ?? null};
}
export function ctaOnly(parent, proposed) {
  if(typeof proposed.cta!=='string' || !proposed.cta.trim()) throw Error('EMPTY_CTA');
  return {headline:parent.headline,body:parent.body,cta:proposed.cta};
}
