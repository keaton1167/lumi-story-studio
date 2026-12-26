export class Problem extends Error {
  constructor(code,status=400,detail={}) { super(code); this.status=status; this.detail=detail; }
}
export function check(ok,code='INVALID_INPUT',status,detail) {
  if (!ok) throw new Problem(code,status,detail);
}
export function identifier(value) {
  check(typeof value==='string' && /^[A-Za-z0-9_-]{1,96}$/.test(value));
  return value;
}
export function text(value,max=2000) {
  check(typeof value==='string' && value.trim() && value.length<=max);
  return value.trim();
}
