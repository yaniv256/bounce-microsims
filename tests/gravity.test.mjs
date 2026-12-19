import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

const noop = () => {}
function element(value) {
  const elt = new EventTarget()
  const access = (next = value) => value = next
  return {
    elt, parent: noop, position: noop, size: noop, hide: noop, show: noop, html: noop,
    value: access, checked: access,
    changed: fn => elt.addEventListener('change', fn),
    mousePressed: fn => elt.addEventListener('mousedown', fn)
  }
}

function lab(adapter = true) {
  let time = 0
  const context = vm.createContext({
    createCanvas: element, createButton: element, createCheckbox: (_, v) => element(v),
    createSlider: (_, __, v) => element(v), textSize: noop, describe: noop, LABEL: '',
    document: { querySelector: () => null }, performance: { now: () => time },
    nf: String, Event
  })
  const run = code => vm.runInContext(code, context)
  const load = path => run(readFileSync(new URL(path, import.meta.url), 'utf8'))
  load('../textbook/docs/sims/bouncing-ball-gravity-lab/bouncing-ball-gravity-lab.js')
  if (adapter) load('../client/gravity.js')
  context.setup()
  function tick(ms = 16) {
    time += ms
    run('if (isRunning && !predictionPending && !atRest) stepPhysics(gravitySlider.value(), bounceSlider.value())')
  }
  return { run, tick, ...context.bounceLab }
}

test('native slider input previews; change prompts; Same resets paused', () => {
  const {run} = lab(false)
  run('toggleRunning(); gravitySlider.value(1.6); gravitySlider.elt.dispatchEvent(new Event("input"))')
  assert.equal(run('isRunning'), true)
  run('gravitySlider.elt.dispatchEvent(new Event("change"))')
  assert.equal(run('predictionPending && !isRunning'), true)
  run('sameButton.elt.dispatchEvent(new Event("mousedown"))')
  assert.equal(run('awaitingReveal && !isRunning && dropGravity === 1.6'), true)
})

test('each slider gates drops until answered or disabled', () => {
  const {act, read} = lab()
  for (const [control, value] of [['gravity', 1.6], ['bounciness', 0.75]]) {
    assert.throws(() => act(control, {value: value + 0.01}))
    assert.equal(act(control, {value}).predictionPending, true)
    assert.throws(() => act('start'))
    assert.throws(() => act('drop'))
    act('answer', {value: 'same'})
    assert.equal(read().running, false)
    assert.equal(read().steps, 0)
  }
  act('gravity', {value: 1})
  act('predict', {value: false})
  assert.equal(act('drop').running, true)
})

test('real impacts include terminal collision; peak only when revealed; no replay', () => {
  const {act, read, tick, subscribe} = lab()
  act('predict', {value: false})
  const events = []
  for (const [value, count] of [[0.8, 17], [1.6, 18]]) {
    act('gravity', {value})
    act('drop')
    const off = subscribe(e => events.push(e))
    for (let i = 0; !read().atRest && i < 1000; i++) tick()
    off()
    assert.equal(events.length, count + 2)
    assert.equal(events[0].state.firstPeak, null)
    assert.equal(events[1].type, 'peak')
    assert.equal(events[1].heightPx, events[1].state.firstPeak)
    assert.equal(events[1].state.firstPeak.toFixed(1), '184.3')
    assert.equal(events.filter(e => e.type === 'impact').length, count)
    assert.equal(events.at(-1).type, 'rest')
    assert.equal(read().mixed, false)
    events.length = 0
  }
})

test('pause excludes idle time, manual drag takes effect before a single commit', () => {
  const {act, read, tick, subscribe, run} = lab()
  act('predict', {value: false})
  const transitions = []
  const off = subscribe(e => transitions.push(e.type))
  const id = act('start').runId
  tick()
  act('pause')
  tick(300)
  assert.equal(act('start').runId, id)
  off()
  assert.deepEqual(transitions, ['drop', 'pause', 'resume'])
  const events = []
  subscribe(e => events.push(e.type))
  run('bounceSlider.value(0.5); bounceSlider.elt.dispatchEvent(new Event("input"))')
  assert.deepEqual(events, ['input'])
  tick()
  run('bounceSlider.elt.dispatchEvent(new Event("change"))')
  assert.deepEqual(events, ['input', 'change'])
  assert.equal(read().mixed, true)
  assert.equal(read().steps, 2)
  assert.equal(read().activeMs, 32)
})
