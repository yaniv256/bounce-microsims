import {createScorePlayer} from './once/score.mjs'
import {createWorld} from './once/watch.mjs'
import {createObserver,checkReply} from './once/observe.mjs'

export function observe(lab,send,manual){
  const world=createWorld({now:()=>performance.now()})
  const observer=createObserver(world)
  const controls=['gravity','bounciness','predict','prediction']
  for(const key of controls)world.set(key,lab.read()[key],{origin:'sim'})
  world.watch({keys:controls,outcomes:'*',snapshot:false,not:{by:'bounce'}},send)
  const unsubscribe=lab.subscribe(e=>{
    if(e.origin==='learner')manual()
    const actor=e.origin==='tutor'?{origin:'tutor',by:'bounce'}:{origin:e.origin==='physics'?'sim':'learner'}
    if(e.type==='change'||e.type==='input'){
      const key=e.control==='answer'?'prediction':e.control
      if(controls.includes(key))world.set(key,e.state[key],actor)
    }else world.emit(e.type,{...e.state,heightPx:e.heightPx},{origin:'sim'})
  })
  return {
    accepts:text=>!checkReply(text,observer.current()).length,
    close(){unsubscribe();world.end()}
  }
}

export function score(take,fire){
  const player=createScorePlayer({perform:cue=>fire(cue.action==='set'?cue.args.key:cue.action,cue.args??{},cue.id)})
  const pieces=take.words.map((word,charStart)=>({...word,charStart}))
  const steps=[]
  if(take.replayOf==null){
    for(const cue of take.cues??[]){
      const at=pieces.findIndex(w=>w.startMs===cue.atMs)
      if(at>=0 && cue.replay!=='suppress')steps.push({i:steps.length,at,perform:cue})
    }
  }
  player.deliver(take.id,0,{pieces,steps,startMs:0,endMs:pieces.at(-1)?.endMs},0)
  return {tick:ms=>player.tick(ms),cancel:()=>player.forget(take.id)}
}
