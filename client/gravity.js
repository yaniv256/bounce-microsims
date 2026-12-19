// Classic script loaded after the Gravity Lab sketch, before p5 calls setup.
;(() => {
  const listeners = new Set()
  let runId = 0, steps = 0, mixed = false, started = false
  let elapsed = 0, since = null, geometry
  let origin = 'learner'

  function activeMs() {
    return elapsed + (since === null ? 0 : performance.now() - since)
  }

  function read() {
    return {
      gravity: gravitySlider.value(), bounciness: bounceSlider.value(),
      predict: predictCheckbox.checked(), predictionPending,
      prediction: awaitingReveal || resultMessage ? prediction : null,
      running: isRunning, atRest, bounces, firstPeak, steps, activeMs: activeMs(),
      drawHeight, dropHeight, mixed, runId, dropGravity, dropBounce
    }
  }

  function emit(type, control, source = origin) {
    const event = { type, control, origin: source, state: read() }
    if (type === 'peak') event.heightPx = firstPeak
    for (const listener of listeners) listener(event)
  }

  function subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  const reset = resetBall
  resetBall = function () {
    reset()
    runId++
    steps = elapsed = 0
    since = null
    mixed = false
    started = false
    geometry = { drawHeight, dropHeight }
  }

  const step = stepPhysics
  stepPhysics = function (g, b) {
    const impacts = bounces
    const peak = firstPeak
    mixed ||= g !== dropGravity || b !== dropBounce ||
      drawHeight !== geometry.drawHeight || dropHeight !== geometry.dropHeight
    steps++
    step(g, b)
    if (atRest) stopClock()
    if (bounces !== impacts) emit('impact', null, 'physics')
    if (firstPeak !== peak) emit('peak', null, 'physics')
    if (atRest) emit('rest', null, 'physics')
  }

  function stopClock() {
    elapsed = activeMs()
    since = null
  }

  // Wrap before setup captures handler references for the learner's buttons.
  const toggle = toggleRunning
  toggleRunning = function () {
    if (atRest) return dropAgain()
    toggle()
    const type = isRunning ? (started ? 'resume' : 'drop') : 'pause'
    if (isRunning) {
      started = true
      since = performance.now()
    } else stopClock()
    emit(type, 'start')
  }
  const drop = dropAgain
  dropAgain = function () {
    drop()
    started = true
    since = performance.now()
    emit('drop', 'drop')
  }
  const changed = onSliderChanged
  onSliderChanged = function () {
    const running = isRunning
    changed()
    if (running && !isRunning) {
      stopClock()
      emit('pause', 'start')
    }
  }
  const answer = answerPrediction
  answerPrediction = function (choice) {
    answer(choice)
    emit('change', 'answer')
  }
  const predict = onPredictToggle
  onPredictToggle = function () {
    predict()
    emit('change', 'predict')
  }

  function setSlider(control, slider, value, min, max, increment) {
    if (!Number.isFinite(value) || value < min || value > max ||
        value !== Math.round(value * 100 / increment) * increment / 100) {
      throw new RangeError('Invalid slider value')
    }
    if (slider.value() === value) return
    slider.value(value)
    onSliderChanged()
    emit('change', control)
  }

  function act(action, { value } = {}) {
    if (predictionPending && ['start', 'drop'].includes(action)) {
      throw new Error('Prediction pending')
    }
    origin = 'tutor'
    try {
      switch (action) {
        case 'gravity': setSlider(action, gravitySlider, value, 0.1, 2, 10); break
        case 'bounciness': setSlider(action, bounceSlider, value, 0.3, 0.95, 5); break
        case 'start': if (!isRunning) toggleRunning(); break
        case 'pause': if (isRunning) toggleRunning(); break
        case 'drop': dropAgain(); break
        case 'predict':
          if (typeof value !== 'boolean') throw new TypeError('Expected boolean')
          if (predictCheckbox.checked() !== value) {
            predictCheckbox.checked(value)
            onPredictToggle()
          }
          break
        case 'answer':
          if (!predictionPending || !['higher', 'lower', 'same'].includes(value)) {
            throw new Error('Invalid prediction')
          }
          answerPrediction(value)
          break
        default: throw new Error('Unknown control')
      }
      return read()
    } finally {
      origin = 'learner'
    }
  }

  const setupSketch = setup
  setup = function () {
    setupSketch()
    // The sketch listens for mouse presses; keyboard activation sends only click.
    for(const [button,activate] of [[startButton,toggleRunning],[dropButton,dropAgain],
      [higherButton,()=>answerPrediction('higher')],[sameButton,()=>answerPrediction('same')],
      [lowerButton,()=>answerPrediction('lower')]]){
      button.elt.addEventListener('click',event=>{if(event.detail===0)activate()})
    }
    for (const [control, slider] of [['gravity', gravitySlider], ['bounciness', bounceSlider]]) {
      slider.elt.setAttribute?.('aria-label',control==='gravity'?'Gravity':'Bounciness')
      slider.elt.addEventListener('input', () => emit('input', control))
      slider.elt.addEventListener('change', () => emit('change', control))
    }
    globalThis.bounceLab = { read, act, subscribe }
  }
})()
