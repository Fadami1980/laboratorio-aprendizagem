import { check } from './validacao.mjs';
 const clone=v=>JSON.parse(JSON.stringify(v));
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));

export function createAttempts() {
  const attempts = new Map();
  return {
    record(event, beforeInsert) {
      const previous = attempts.get(event.attemptId);
      if (previous) {
        check(equal(previous, event), 'Conflito de ID de tentativa');
        return 'reenvio';
      }
      beforeInsert();
      attempts.set(event.attemptId, clone(event));
      return 'registrado-em-memoria';
    },
    count: () => attempts.size,
    byContent: id => [...attempts.values()].filter(a => a.contentId === id).map(clone)
  };
}
