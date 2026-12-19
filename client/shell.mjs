// Compiled as a classic script for opaque, scripts-only textbook frames.
function reader() {
  const labPath = '/content/sims/bouncing-ball-gravity-lab/main.html'
  const params = new URLSearchParams(location.search)
  const token = params.get('reader')
  const send = (data, ports = []) => parent.postMessage({...data, token},
    token ? location.origin : '*', ports)
  if (!token && location.pathname !== labPath) return
  addEventListener('click', event => {
    const mute = event.target.closest?.('#welcome-player .bp-mute')
    if (mute) send({muted:mute.getAttribute('aria-pressed') !== 'true'})
    const link = event.target.closest?.('a[href]')
    if (!link) return
    const url = new URL(link.href)
    event.preventDefault()
    if (url.origin === location.origin && url.pathname.startsWith('/content/'))
      send({path: url.pathname.slice(8) + url.hash})
  }, true)
  if (token) {
    // Only relay the pinned nested sketch, never a message from another sim.
    addEventListener('message', event => {
      const lab = document.querySelector('iframe[src="main.html"]')
      if (location.pathname === labPath.slice(0,-9) && lab &&
          event.source === lab.contentWindow && event.origin === 'null')
        send({path:event.data?.path, ready:event.data?.ready}, event.ports)
    })
    addEventListener('scroll', () => send({scroll:scrollY}))
    addEventListener('load', () => {
      if (params.has('y')) scrollTo(0, Number(params.get('y')))
    })
  }
  if (location.pathname !== labPath) return
  function connect() {
    const lab = window.bounceLab
    if (!lab) return requestAnimationFrame(connect)
    const {port1, port2} = new MessageChannel()
    port1.onmessage = ({data:{id,action,args,restore}}) => {
      try {
        if (restore) {
          for (const key of ['predict','gravity','bounciness'])
            if (key in restore && restore[key] !== lab.read()[key]) lab.act(key, {value:restore[key]})
        } else lab.act(action,args)
        port1.postMessage({id,state:lab.read()})
      } catch (err) {
        port1.postMessage({id,error:err.message})
      }
    }
    lab.subscribe(event => port1.postMessage({event,state:lab.read()}))
    send({ready:true},[port2])
  }
  addEventListener('load', () => requestAnimationFrame(connect))
}

// Host module
const pages = await fetch('/pages.json').then(r => r.json())
const listeners = new Set()
let frame = document.querySelector('#book')
let page, lab, generation = 0, token, settings, disconnect
const publish = () => listeners.forEach(fn => fn({page,lab}))

export function subscribe(fn) {
  listeners.add(fn)
  fn({page,lab})
  return () => listeners.delete(fn)
}

function attach(port) {
  const pending = new Map()
  const watchers = new Set()
  let seq = 0, state
  const current = {
    id:'bouncing-ball-gravity-lab', generation,
    url:'/sims/bouncing-ball-gravity-lab/main.html',
    read: () => state,
    subscribe(fn) {
      watchers.add(fn)
      return () => watchers.delete(fn)
    },
    act(action,args) {
      return new Promise((resolve,reject) => {
        if (lab !== current) throw Error('Detached lab')
        pending.set(++seq,{resolve,reject})
        port.postMessage({id:seq,action,args})
      })
    }
  }
  disconnect = () => {
    port.close()
    watchers.clear()
    pending.forEach(({reject}) => reject(Error('Detached lab')))
  }
  port.onmessage = ({data:{id,event,state:next,error}}) => {
    if (error) pending.get(id)?.reject(Error(error))
    else if (next) {
      state = next
      const {gravity,bounciness,predict} = state
      settings = {gravity,bounciness,predict}
      if (id === 0) {
        lab = current
        publish()
      }
      if (event) watchers.forEach(fn => fn(event))
      pending.get(id)?.resolve(state)
    }
    pending.delete(id)
  }
  port.postMessage({id:0,restore:settings || {}})
}

export function navigate(path) {
  return openPage(path,true)
}

function openPage(path,push) {
  if (typeof path !== 'string' || !path.startsWith('/')) return false
  const url = new URL(path,location.origin)
  if (url.origin !== location.origin || url.search) return false
  const id = url.pathname.replace(/\/index\.html$/, '/')
  const target = pages[id]
  if (!target || (url.hash && !target.anchors.includes(decodeURIComponent(url.hash.slice(1))))) return false
  disconnect?.()
  lab = disconnect = null
  generation++
  token = crypto.randomUUID()
  page = {id,url:id+url.hash,title:target.title}
  if (push) history.pushState(null,'',page.url)
  document.title = page.title
  // A new browsing context retires old sources and avoids inner history entries.
  const next = frame.cloneNode(false)
  const query = new URLSearchParams({reader:token})
  try { if(localStorage.getItem('bounce-muted')==='true') query.set('muted','1') } catch {}
  if (history.state?.y != null) query.set('y',history.state.y)
  next.src = '/content'+id+'?'+query+url.hash
  frame.replaceWith(next)
  frame = next
  publish()
  return true
}

addEventListener('message', ({source,origin,data,ports}) => {
  // Sandbox origins serialize to null. Require the current window AND its nonce.
  if (source !== frame.contentWindow || origin !== 'null' || data?.token !== token) return
  if (typeof data.muted==='boolean' && page.id==='/chapters/01-what-is-a-microsim/') {
    try { localStorage.setItem('bounce-muted',String(data.muted)) } catch {}
    dispatchEvent(new CustomEvent('bounce-mute',{detail:data.muted}))
  }
  else if (data.path) navigate(data.path)
  else if (Number.isFinite(data.scroll)) history.replaceState({y:data.scroll},'')
  else if (data.ready === true && ports.length === 1 && !disconnect &&
      /^\/sims\/bouncing-ball-gravity-lab\/(main\.html)?$/.test(page.id)) attach(ports[0])
})
function restorePage() {
  openPage(location.pathname+location.hash,false) || openPage(location.pathname,false)
}
addEventListener('popstate',restorePage)
restorePage()
