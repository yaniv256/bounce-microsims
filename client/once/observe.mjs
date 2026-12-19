// observe.mjs: what the tutor may SAY it saw, built only from the current run's watch outcomes, plus a check of a reply against it.
//
// The tutor must keep two kinds of statement apart:
//   observation  "it bounced 17 times", "the first bounce reached 184 px", "it took 3.9 s"   -> must equal what this run's outcomes show
//   prediction   "I think it will bounce more", "let's see if..."                            -> allowed, but must be marked as a guess
// Elapsed time is physics time: wall time minus every pause ('pause' -> 'resume' outcomes from the page).
// A count is never inferred from time (or anything else): no impacts seen means the count is unknown, not zero and not estimated.
//
//   const obs = createObserver(world)        // follows outcomes 'drop' (starts a run), 'impact', 'peak', 'rest', and lab 'change's
//   obs.current() -> { run, gravity, count|null, firstPeakPx|null, elapsedMs|null, settled }
//   checkReply(text, obs.current()) -> [{ kind: 'unmarked-prediction'|'count-mismatch'|'count-unobserved'|'peak-mismatch'|'time-mismatch', text }]
export function createObserver(world) {
  let run = null, prev = null, n = 0
  const snap = (r) => ({ run: r.run, gravity: r.gravity, count: r.impacts > 0 ? r.impacts : null, firstPeakPx: r.firstPeakPx, elapsedMs: r.restT === null ? null : Math.round(r.restT - r.startT - r.pausedMs) })
  const sub = world.watch({ keys: ['gravity'], outcomes: ['drop', 'impact', 'peak', 'rest', 'pause', 'resume'], snapshot: false }, (e) => {
    if (e.kind === 'outcome' && e.name === 'drop') { if (run && run.restT !== null && !run.changedMidRun) prev = snap(run); run = { run: ++n, startT: e.t, gravity: world.get('gravity'), impacts: 0, firstPeakPx: null, restT: null, pausedMs: 0, pausedAt: null }; return }
    if (e.kind === 'change') { if (run && run.restT === null) run.changedMidRun = true; return }   // a mid-run change makes this run's numbers mixed
    if (!run) return
    if (e.name === 'impact') run.impacts++
    if (e.name === 'peak' && run.firstPeakPx === null && e.data && typeof e.data.heightPx === 'number') run.firstPeakPx = e.data.heightPx
    if (e.name === 'pause' && run.pausedAt === null) run.pausedAt = e.t
    if (e.name === 'resume' && run.pausedAt !== null) { run.pausedMs += e.t - run.pausedAt; run.pausedAt = null }
    if (e.name === 'rest') { if (run.pausedAt !== null) { run.pausedMs += e.t - run.pausedAt; run.pausedAt = null } run.restT = e.t }
  })
  return {
    current() {
      if (!run) return { run: null, gravity: world.get('gravity'), gravityNow: world.get('gravity'), count: null, firstPeakPx: null, elapsedMs: null, settled: false, previous: prev }
      return { run: run.run, gravity: run.gravity, gravityNow: world.get('gravity'), count: run.impacts > 0 ? run.impacts : null, firstPeakPx: run.firstPeakPx,
        elapsedMs: run.restT === null ? null : Math.round(run.restT - run.startT - run.pausedMs),
        elapsedS: run.restT === null ? null : Math.round((run.restT - run.startT - run.pausedMs) / 100) / 10,   // what a tutor should say: seconds, one decimal   // physics time: paused stretches (outcomes 'pause'/'resume') are not counted
        paused: run.pausedAt !== null, settled: run.restT !== null, mixed: !!run.changedMidRun,
        previous: prev }   // the last COMPLETED run without a mid-run change: the only baseline a comparison may use
    },
    close: () => sub.unwatch(),
  }
}


// numbers in speech are written as words ("seventeen", "two point eight", "one hundred eighty four point three"); read them as digits
// before any check, or a spelled-out number would pass unchecked (found in the live run, 2026-12-18)
const UNITS = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 }
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const W = '(?:' + [...Object.keys(UNITS), ...Object.keys(TENS), 'hundred', 'thousand'].join('|') + ')'
const PHRASE = new RegExp(`\\b${W}(?:[\\s-]+(?:and[\\s-]+)?${W})*(?:\\s+point(?:\\s+${W})+)?\\b`, 'gi')
function wordsToNumber(p) {
  const [whole, frac] = p.toLowerCase().split(/\s+point\s+/); let total = 0, cur = 0
  for (const w of whole.split(/[\s-]+/)) { if (w === 'and') continue; if (w in UNITS) cur += UNITS[w]; else if (w in TENS) cur += TENS[w]; else if (w === 'hundred') cur *= 100; else if (w === 'thousand') { total += cur * 1000; cur = 0 } }
  total += cur
  if (frac) total = Number(total + '.' + frac.split(/\s+/).map((w) => UNITS[w] ?? '').join(''))
  return String(total)
}
export const normalizeNumbers = (text) => text.replace(PHRASE, (m) => /^(one)$/i.test(m.trim()) && false ? m : wordsToNumber(m))

const MARKED = /\b(i think|i predict|i guess|my guess|let'?s see|let'?s find out|predict|what do you think|maybe|might|could)\b/i
const FUTURE_PHYSICS = /\b(will|would|is going to|gonna)\b[^.?!]*\b(bounce|bounces|fall|faster|slower|higher|lower|peak|stop|settle)/i
const num = (s) => Number(String(s).replace(/,/g, ''))
export function checkReply(text, obs) {
  const issues = []
  for (const sentence of normalizeNumbers(text).split(/(?<=[.?!])\s+/)) {
    const question = /\?\s*$/.test(sentence)   // a question asks; it states nothing (asking the learner to predict is the point)
    if (FUTURE_PHYSICS.test(sentence) && !MARKED.test(sentence) && !question) issues.push({ kind: 'unmarked-prediction', text: sentence })
    // every count stated must be one that was observed: this run's, or the previous completed run's (a sentence may name both)
    const counts = [...sentence.matchAll(/\b(\d+)\s+(?:times|bounces)\b|\bbounced\s+(\d+)\b|\b(?:had|gave|made|got)\s+(\d+)\b/gi)].map((m) => num(m[1] ?? m[2] ?? m[3]))
    if (counts.length && !MARKED.test(sentence) && !question) {
      // the previous run's count is allowed only when the sentence names that earlier run; otherwise it would pass as this run's
      const namesEarlier = /\b(run 1|first run|before|last time|last run|previous|earlier|then)\b/i.test(sentence) && obs.previous && obs.previous.count != null
      for (const said of counts) {
        if (said === obs.count) continue
        if (namesEarlier && said === obs.previous.count) continue
        issues.push(obs.count === null && !namesEarlier ? { kind: 'count-unobserved', text: sentence } : { kind: 'count-mismatch', text: sentence, said, observed: obs.count })
      }
    }
    const earlier = /\b(run 1|first run|before|last time|last run|previous|earlier)\b/i.test(sentence) && obs.previous
    // a claimed setting must be the lab's actual setting (live run 7: "gravity is now one point six" with no perform call; it stayed 0.8)
    const gs = /\bgravity\b[^.?!]*?\b(?:is now|is set to|set to|is at|now at|changed to)\s+(\d+(?:\.\d+)?)/i.exec(sentence)
    if (gs && obs.gravityNow != null && Math.abs(num(gs[1]) - obs.gravityNow) > 1e-6) issues.push({ kind: 'setting-mismatch', text: sentence, said: num(gs[1]), observed: obs.gravityNow })
    const p = /\b(?:peak|reached|rose|went up)\b[^.?!]*?\b(\d+(?:\.\d+)?)\s*(?:px|pixels)\b/i.exec(sentence)
    const near = (v, ref, tol) => ref != null && Math.abs(v - ref) <= tol
    if (p && !MARKED.test(sentence) && !near(num(p[1]), obs.firstPeakPx, Math.max(2, (obs.firstPeakPx || 0) * 0.02)) && !(earlier && near(num(p[1]), obs.previous.firstPeakPx, Math.max(2, (obs.previous.firstPeakPx || 0) * 0.02))))
      issues.push({ kind: 'peak-mismatch', text: sentence, said: num(p[1]), observed: obs.firstPeakPx })
    const tm = /\b(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec|secs|seconds?)\b/i.exec(sentence)
    const t = tm && [tm[0], /^m/i.test(tm[2]) ? String(num(tm[1]) / 1000) : tm[1]]   // milliseconds are converted, never let through unchecked
    if (t && !MARKED.test(sentence) && /\b(took|lasted|settled|stopped|after)\b/i.test(sentence) &&
        !near(num(t[1]) * 1000, obs.elapsedMs, Math.max(250, (obs.elapsedMs || 0) * 0.1)) && !(earlier && near(num(t[1]) * 1000, obs.previous.elapsedMs, Math.max(250, (obs.previous.elapsedMs || 0) * 0.1))))
      issues.push({ kind: 'time-mismatch', text: sentence, said: num(t[1]), observedMs: obs.elapsedMs })
    // comparisons with an earlier run: which quantity, which direction, checked against obs.previous (no baseline -> flagged)
    if (!MARKED.test(sentence) && /\b(before|last time|previous|earlier|than (?:the )?(?:last|first|other)|compared)\b/i.test(sentence)) {
      const dirs = [
        ['count', /\b(fewer|less) (?:bounces|times)\b|\bfewer\b/i, -1], ['count', /\bmore (?:bounces|times)\b|\bbounced more\b|\bmore than\b/i, 1],
        ['firstPeakPx', /\b(higher|taller)\b/i, 1], ['firstPeakPx', /\blower\b/i, -1], ['firstPeakPx', /\bsame height\b/i, 0],
        ['elapsedMs', /\b(longer|slower|more time)\b/i, 1], ['elapsedMs', /\b(faster|sooner|quicker|shorter|less time)\b/i, -1]]
      for (const [q, re, dir] of dirs) {
        if (!re.test(sentence)) continue
        if (q === 'count' && dir === 1 && !/\b(bounce|bounces|bounced|times)\b/i.test(sentence)) continue
        const p = obs.previous, cur = obs[q], was = p && p[q]
        if (cur == null || was == null) { issues.push({ kind: 'comparison-unobserved', text: sentence, quantity: q }); continue }
        const tol = q === 'count' ? 0 : q === 'firstPeakPx' ? Math.max(2, was * 0.02) : Math.max(250, was * 0.1)
        const actual = Math.abs(cur - was) <= tol ? 0 : Math.sign(cur - was)
        if (actual !== dir) issues.push({ kind: 'comparison-mismatch', text: sentence, quantity: q, said: dir, observed: { before: was, now: cur } })
      }
    }
  }
  return issues
}

// guardReply: nothing reaches speech or captions until checkReply passes. generate(feedback) -> text (the agent's reply; feedback is
// null on the first try, then the issues in plain words). Up to `tries` attempts; if every one fails, the fallback line is used,
// which states no numbers. Returns { text, tries, issues:[per try], fellBack }.
export async function guardReply(generate, getObs, { tries = 2, fallback = "Let's look at what the ball does on this run, and you tell me what you see." } = {}) {
  const log = []; let feedback = null
  for (let i = 0; i < tries; i++) {
    const text = await generate(feedback), issues = checkReply(text, getObs())
    log.push(issues)
    if (!issues.length) return { text, tries: i + 1, issues: log, fellBack: false }
    feedback = 'Your reply was not spoken. ' + issues.map((x) => x.kind === 'unmarked-prediction' ? `"${x.text}" states a prediction as fact; mark it as a guess or ask the learner.`
      : x.kind === 'count-unobserved' ? `"${x.text}" states a bounce count, but no bounces have been observed in this run.`
      : `"${x.text}" does not match this run: said ${x.said}, observed ${x.observed ?? (x.observedMs != null ? (x.observedMs / 1000).toFixed(1) + ' s' : 'nothing')}.`).join(' ') + ' Observed in this run: ' + JSON.stringify(getObs()) + '. Rewrite the reply.'
  }
  return { text: fallback, tries, issues: log, fellBack: true }
}
