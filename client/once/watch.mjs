// watch.mjs: a shared world of controls and outcomes that a tutor (Bounce) and a host (a p5.js MicroSim) both see.
//
//   const world = createWorld({ now: () => performance.now() });
//   world.set('gravity', 9.8, { origin: 'learner' });            // a control: emits only when the value changes
//   world.emit('impact', { speed: 3.1 }, { origin: 'sim' });      // an outcome: always emits, equal repeats included
//   const sub = world.watch({ keys: ['gravity'], outcomes: ['impact', 'peak', 'rest'], not: { by: 'bounce' } }, (e) => ...);
//   sub.unwatch();                                                // or, for everything a session opened:
//   const s = world.session('tutor-1'); s.watch(...); s.end();    // ends every subscription of that session at once
//
// Events (plain objects, copies: changing one never changes another subscriber's):
//   { kind: 'change',  key, prev, value, origin, by, t, seq }     prev is undefined the first time a key is set
//   { kind: 'outcome', name, data, origin, by, t, seq }
//   { kind: 'state',   key, value, t, seq }                       sent once to a new subscription for each watched key that has a value
// origin is one of 'learner', 'tutor', 'sim' (who caused it); by is an optional writer id, so a tutor can ignore its own writes
// without silencing another tutor. t is the world's clock (now()). seq increases by one per event the world records.
//
// Filters (all optional; an omitted list means none of that kind, so watch({}) receives nothing):
//   keys: [names] | '*'         controls to follow       outcomes: [names] | '*'   outcomes to follow
//   origins: [..]               only these origins       not: { by?, origin? }      drop events by this writer / origin
//   snapshot: false             skip the initial 'state' events
// Delivery: a callback is called synchronously, in order, after the write that caused it; a throwing callback is reported to
// onError and never stops other subscribers or the writer. Without a callback, the subscription is an async iterator:
//   for await (const e of world.watch({ outcomes: ['rest'] })) { ... }     (buffers up to `buffer` events, default 256; when full
//   the oldest is dropped and the event now first in line carries lost: N, so a slow reader knows it missed something)
// Nothing here waits for speech: notifications arrive whenever the world changes, whether or not anyone is talking.
export function createWorld({ now = () => Date.now(), onError = (e) => console.error('watch: subscriber failed', e) } = {}) {
  const values = new Map(), subs = new Set(), sessions = new Map(); let seq = 0, ended = false;
  const ORIGINS = new Set(['learner', 'tutor', 'sim']);
  const wants = (list, name) => list === '*' || (Array.isArray(list) && list.includes(name));
  function matches(f, e) {
    if (e.kind === 'change' || e.kind === 'state') { if (!wants(f.keys, e.key)) return false; }
    else if (!wants(f.outcomes, e.name)) return false;
    if (e.kind !== 'state') {
      if (f.origins && !f.origins.includes(e.origin)) return false;
      if (f.not && ((f.not.by !== undefined && e.by === f.not.by) || (f.not.origin !== undefined && e.origin === f.not.origin))) return false;
    }
    return true;
  }
  function deliver(sub, e) {
    if (!sub.open || !matches(sub.filter, e)) return;
    const copy = structuredClone(e);
    if (sub.fn) { try { sub.fn(copy); } catch (err) { onError(err); } return; }
    if (sub.waiters.length) sub.waiters.shift()({ value: copy, done: false });
    else { sub.queue.push(copy); if (sub.queue.length > sub.buffer) { const gone = sub.queue.shift(); sub.queue[0].lost = (sub.queue[0].lost || 0) + 1 + (gone.lost || 0); } }   // the oldest is dropped; the event now first in line says how many went before it
  }
  function record(e) { if (ended) throw Error('watch: the world has ended'); e.seq = ++seq; for (const s of [...subs]) deliver(s, e); return structuredClone(e); }
  function check(origin, by) {
    if (!ORIGINS.has(origin)) throw Error(`watch: origin must be learner, tutor or sim, not ${JSON.stringify(origin)}`);
    if (by !== undefined && typeof by !== 'string') throw Error('watch: by must be a string');
  }
  function watch(filter = {}, fn, owner) {
    if (ended) throw Error('watch: the world has ended');
    if (fn !== undefined && typeof fn !== 'function') throw Error('watch: the callback must be a function');
    const sub = { filter, fn, open: true, queue: [], waiters: [], lost: 0, buffer: filter.buffer ?? 256, owner };
    subs.add(sub);
    if (owner) owner.subs.add(sub);
    if (filter.snapshot !== false) for (const [key, value] of values) deliver(sub, { kind: 'state', key, value: structuredClone(value), t: now(), seq });
    const unwatch = () => {
      if (!sub.open) return false;
      sub.open = false; subs.delete(sub); if (owner) owner.subs.delete(sub);
      for (const w of sub.waiters.splice(0)) w({ value: undefined, done: true });
      return true;
    };
    const handle = { unwatch, get open() { return sub.open; } };
    if (!fn) {
      handle.next = () => sub.queue.length ? Promise.resolve({ value: sub.queue.shift(), done: false })
        : !sub.open ? Promise.resolve({ value: undefined, done: true }) : new Promise((r) => sub.waiters.push(r));
      handle.return = () => { unwatch(); return Promise.resolve({ value: undefined, done: true }); };
      handle[Symbol.asyncIterator] = () => handle;
    }
    return handle;
  }
  return {
    set(key, value, { origin, by } = {}) {
      check(origin, by);
      if (typeof key !== 'string' || !key) throw Error('watch: a control needs a name');
      const had = values.has(key), prev = values.get(key);
      if (had && Object.is(prev, value)) return null;                       // controls: only real changes
      values.set(key, structuredClone(value));
      return record({ kind: 'change', key, prev: had ? prev : undefined, value: structuredClone(value), origin, by, t: now() });
    },
    emit(name, data = null, { origin, by } = {}) {
      check(origin, by);
      if (typeof name !== 'string' || !name) throw Error('watch: an outcome needs a name');
      return record({ kind: 'outcome', name, data: structuredClone(data), origin, by, t: now() });   // outcomes: always, repeats included
    },
    get: (key) => structuredClone(values.get(key)),
    watch: (filter, fn) => watch(filter, fn),
    session(id) {
      if (sessions.has(id)) return sessions.get(id);
      const owner = { subs: new Set() };
      const s = { id, watch: (filter, fn) => watch(filter, fn, owner), get count() { return owner.subs.size; },
        end() { let n = 0; for (const sub of [...owner.subs]) { sub.open = false; subs.delete(sub); for (const w of sub.waiters.splice(0)) w({ value: undefined, done: true }); n++; } owner.subs.clear(); sessions.delete(id); return n; } };
      sessions.set(id, s); return s;
    },
    end() { for (const s of [...sessions.values()]) s.end(); for (const sub of [...subs]) { sub.open = false; for (const w of sub.waiters.splice(0)) w({ value: undefined, done: true }); } subs.clear(); ended = true; },
    get subscribers() { return subs.size; },
  };
}
