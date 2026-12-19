import {subscribe,navigate} from './shell.mjs'
import {room} from './room.mjs'
import {microphone} from './mic.mjs'
import {journey} from './analytics.mjs'
import {observe} from './score.mjs'
import {performancePlayer} from './performance.mjs'

const panel=document.createElement('aside')
panel.innerHTML=`<link rel="stylesheet" href="/client/widget.css">
<header><b>⠿ Bounce</b><button id="fold" aria-expanded="true" aria-label="Toggle tutor">−</button></header>
<section><iframe hidden title="Bounce" sandbox="allow-scripts" src="/client/avatar/frame.html"></iframe>
<p role="status">Hi! What do you think will happen if we double gravity?</p>
<output id="measurement" aria-live="polite"></output>
<button id="lab-link">Try the Gravity Lab →</button>
<form><input placeholder="Ask Bounce" aria-label="Ask Bounce" required><button>Send</button></form>
<footer><button id="mic" hidden>Talk</button><button id="stop">Stop</button><button hidden id="next">Next</button>
<label><input type="checkbox" id="mute">Mute</label>
<label><input type="checkbox" id="manual">Tap advance</label>
<select id="replay" aria-label="Replay"><option value="">Replay</option></select>
<button id="end">End</button></footer></section>`
document.body.append(panel)
new ResizeObserver(()=>{
  document.body.style.setProperty('--tutor-width',panel.offsetWidth+'px')
  document.body.style.setProperty('--tutor-height',panel.offsetHeight+'px')
}).observe(panel)
const el=s=>panel.querySelector(s)
const labPath='/sims/bouncing-ball-gravity-lab/main.html'
el('#lab-link').onclick=()=>navigate(labPath)
const caption=el('p'),replay=el('#replay')
const player=performancePlayer(el('iframe'),caption,el('#mute'),el('#manual'),el('#next'))
try{el('#mute').checked=localStorage.getItem('bounce-muted')==='true'}catch{}
addEventListener('bounce-mute',event=>{
  el('#mute').checked=event.detail
  el('#mute').onchange()
})
const archive=[],queue=[]
let guest,context,watch,active,connecting
const track=journey(event=>navigator.sendBeacon('/api/bounce-analytics',
  new Blob([JSON.stringify(event)],{type:'application/json'})))
addEventListener('pagehide',()=>track('exit',context.page))
document.addEventListener('visibilitychange',()=>track(document.visibilityState,context.page))
function unavailable(){caption.textContent='Bounce is offline. You can still explore the book.'}
function interrupt(){
  queue.length=0
  const old=player.stop()
  active=null
  if(old&&old.take.replayOf==null)guest?.interrupt(old.take.id,old.ms,old.receipts).catch(unavailable)
}
function drain(){
  if(active||!queue.length)return
  const take=queue.shift()
  const {lab}=context
  if(take.replayOf==null){
    if((take.lab!=null&&(!lab||!guest.current(take.generation)))||watch&&!watch.accepts(take.text)){
      caption.textContent='Let’s check the latest drop together.'
      return drain()
    }
    replay.add(new Option(take.text.slice(0,36),archive.length))
    archive.push(take)
  }
  const owner=guest
  active=player.play(take,async(action,args,cue)=>{
    const playing=active,at=performance.now()
    let result='skipped',observed
    try{
      if(action==='navigate'){
        result=navigate(args.path??args.url)?'fired':'failed'
      }else if(lab&&owner.current(lab.generation)){
        observed=await lab.act(action,args)
        result='fired'
      }
    }catch{result='failed'}
    if(result==='fired')track('tutor',context.page)
    const receipt={kind:'receipt',take:take.id,cue,result,at,observed}
    playing.receipts.push(receipt)
    const items=[receipt]
    if(result==='fired' && ['gravity','bounciness'].includes(action) && Number.isFinite(observed?.[action])){
      items.push({kind:'change',key:action,value:observed[action],origin:'tutor',by:'bounce',t:performance.now()})
    }
    owner.events(items).catch(unavailable)
  },()=>{active=null;drain()})
}
async function sync(){
  const {lab,page}=context
  const owner=guest
  watch?.close()
  watch=null
  if(owner&&await owner.bind(lab,page)&&owner===guest&&lab===context.lab){
    watch=observe(lab,event=>{
      if(event.origin==='learner')track('learner',page)
      owner.events([event]).catch(unavailable)
    },()=>active?.score.cancel())
  }
}
let detachMeasurement
subscribe(next=>{
  detachMeasurement?.()
  const measurement=el('#measurement')
  measurement.textContent=''
  detachMeasurement=next.lab?.subscribe(({type,state})=>{
    if(type==='drop'||type==='change')measurement.textContent=''
    if(type==='rest'){
      measurement.textContent=state.bounces+' impacts'+(state.firstPeak>0?' · First peak '+Math.round(state.firstPeak)+' px':'')
    }
  })
  active?.score.cancel()
  context=next
  panel.classList.toggle('in-lab',next.page.id===labPath)
  el('#lab-link').hidden=next.page.id===labPath
  track('page',next.page)
  sync().catch(unavailable)
})
function reset(){
  mic.cancel()
  interrupt()
  watch?.close()
  watch=null
  guest=null
  track.reset()
  track('page',context.page)
  archive.length=0
  replay.length=1
  caption.textContent='Session ended.'
}
el('#end').onclick=()=>{
  const owner=guest
  reset()
  owner?.end().catch(unavailable)
}
el('#stop').onclick=()=>{mic.cancel();interrupt()}
replay.onchange=()=>{
  if(!replay.value)return
  interrupt()
  const take=archive[Number(replay.value)]
  track('replay',context.page)
  queue.push({...take,replayOf:take.id})
  replay.value=''
  drain()
}
let recording='idle'
const mic=microphone({
  status:s=>{
    recording=s
    el('#mic').textContent={idle:'Talk',pending:'Cancel',recording:'Send voice'}[s]
  },
  fail:()=>{caption.textContent='Microphone unavailable. You can type instead.'},
  submit:audio=>send(audio)
})
// The room gateway must explicitly advertise transcription without PTY injection.
el('#mic').hidden=!document.querySelector('meta[name="bounce-transcription"][content="enabled"]')||!window.MediaRecorder
el('#mic').onclick=()=>{
  if(recording==='pending')return mic.cancel()
  if(recording==='recording')return mic.finish()
  if(!connecting){interrupt();mic.start()}
}
addEventListener('pagehide',mic.cancel)
el('form').onsubmit=event=>{
  event.preventDefault()
  mic.cancel()
  send()
}
async function send(audio){
  if(connecting)return
  connecting=true
  interrupt()
  try{
    if(!guest){
      const r=room({play:t=>{queue.push(t);drain()},notice:name=>{
        if(name==='ended')reset()
        else if(name==='lost'){interrupt();sync().catch(unavailable)}
        else unavailable()
      }})
      guest=r
      try{await r.open()}catch(error){guest=null;throw error}
      if(guest!==r)return
      track.activate()
      await sync()
      r.listen()
    }
    caption.textContent='Thinking…'
    const owner=guest
    const text=audio?await owner.transcribe(audio):el('form input').value
    if(owner!==guest)return
    await owner.turn(text,audio?'voice':'typed')
    track('turn',context.page)
    if(!audio)el('form').reset()
  }catch{
    if(audio)caption.textContent='Voice unavailable. Please type your question.'
    else unavailable()
  }finally{connecting=false}
}
el('#fold').onclick=()=>{
  el('section').hidden=!el('section').hidden
  el('#fold').setAttribute('aria-expanded',String(!el('section').hidden))
  el('#fold').textContent=el('section').hidden?'+':'−'
}
const handle=el('b')
handle.onpointerdown=e=>{
  handle.setPointerCapture(e.pointerId)
  const dx=e.clientX-panel.offsetLeft,dy=e.clientY-panel.offsetTop
  handle.onpointermove=p=>{
    panel.classList.add('floating')
    panel.style.left=Math.max(0,Math.min(innerWidth-panel.offsetWidth,p.clientX-dx))+'px'
    panel.style.top=Math.max(0,Math.min(innerHeight-panel.offsetHeight,p.clientY-dy))+'px'
    panel.style.right=panel.style.bottom='auto'
  }
  handle.onlostpointercapture=()=>handle.onpointermove=null
}
