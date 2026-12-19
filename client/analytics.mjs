export function journey(send,now=()=>performance.now()){
  const pending=[]
  let visit,seq,last,clock,active,hidden
  function track(kind,page){
    if(!page||!['page','turn','replay','learner','tutor','exit','hidden','visible'].includes(kind))return
    if(kind==='page'&&last===page.id)return
    last=page.id
    let pageId=0
    for(const c of last)pageId=(Math.imul(pageId,31)+c.charCodeAt(0))>>>0
    const time=now()
    const closes=kind==='page'||kind==='hidden'||kind==='exit'
    const elapsedMs=closes&&!hidden?Math.round(time-clock):0
    const event={visit,seq:++seq,kind,pageId,elapsedMs}
    if(closes||kind==='visible')clock=time
    if(kind==='visible'||kind==='hidden')hidden=kind==='hidden'
    if(active)send(event)
    else {
      if(pending.length===32)pending.splice(1,1)
      pending.push(event)
    }
  }
  track.activate=()=>{
    active=true
    for(const event of pending.splice(0))send(event)
  }
  track.reset=()=>{
    pending.length=0
    visit=crypto.randomUUID()
    seq=0
    last=null
    clock=now()
    hidden=globalThis.document?.hidden??false
    active=false
  }
  track.reset()
  return track
}
