import {score} from './score.mjs'

export function performancePlayer(face,caption,mute,manual,next){
  const post=(b3plugin,data={})=>face.contentWindow.postMessage({b3plugin,...data},'*')
  const audio=new Audio()
  let current,frame
  const effects=new Set()
  addEventListener('message',({source,data,origin})=>{
    if(source!==face.contentWindow||origin!=='null')return
    if(data?.b3plugin==='hello'&&data.id==='bounce')post('init',{timeOrigin:performance.timeOrigin})
    if(data?.b3plugin!=='sfx'||typeof data.name!=='string'||!/^(land(-[a-d])?|spring|dots-[a-c])$/.test(data.name)||!current||mute.checked)return
    const delay=data.at==null?0:data.at-performance.now()
    if(!Number.isFinite(delay)||delay>3000||delay< -100)return
    const timer=setTimeout(()=>{
      effects.delete(timer)
      if(!mute.checked&&current)new Audio('/client/avatar/assets/'+data.name+'.wav').play().catch(()=>{})
    },delay)
    effects.add(timer)
  })
  mute.onchange=()=>{
    audio.muted=mute.checked
    try{localStorage.setItem('bounce-muted',String(mute.checked))}catch{}
  }
  function stop(){
    const old=current
    current=null
    cancelAnimationFrame(frame)
    audio.pause()
    face.hidden=true
    effects.forEach(clearTimeout)
    effects.clear()
    audio.onloadedmetadata=null
    old?.score.cancel()
    post('timeline',{value:{segments:[]}})
    next.hidden=true
    return old
  }
  function play(take,fire,done){
    stop()
    let words=take.words
    const aligned=Array.isArray(words)&&words.length>0
    const state=current={take,score:score(aligned?take:{...take,words:[],cues:[]},fire),ms:0,receipts:[]}
    audio.src='data:audio/wav;base64,'+take.audio
    audio.muted=mute.checked
    let index=0
    function advance(){
      next.hidden=true
      const first=index
      do{index++}while(index<words.length&&!/[.!?]$/.test(words[index-1].text))
      const sentence=words.slice(first,index)
      caption.textContent=sentence.map(w=>w.text).join(' ')
      audio.play().then(()=>{
        if(current!==state)return
        face.hidden=false
        const offset=performance.now()-audio.currentTime*1000
        const shift=w=>({...w,startMs:w.startMs+offset,endMs:w.endMs+offset})
        const pieces=sentence.map(w=>({...shift(w),phonemes:w.phonemes?.map(shift)??[]}))
        const startMs=pieces[0].startMs,endMs=pieces.at(-1).endMs
        post('sentence',{msg:take.id,chunk:first,startMs,durationMs:endMs-startMs})
        post('timeline',{value:{segments:[{text:caption.textContent,startMs,endMs,pieces}]}})
        frame=requestAnimationFrame(tick)
      }).catch(()=>{if(current===state){stop();caption.textContent=take.text;done()}})
    }
    function tick(){
      if(current!==state)return
      state.ms=audio.currentTime*1000
      const boundary=words[index]?.startMs
      if(boundary!=null && state.ms>=boundary){
        if(manual.checked){
          audio.pause()
          audio.currentTime=boundary/1000
          next.hidden=false
          next.onclick=advance
        }else advance()
        return
      }
      state.score.tick(state.ms)
      if(audio.ended){stop();done()}
      else frame=requestAnimationFrame(tick)
    }
    if(aligned)advance()
    else audio.onloadedmetadata=()=>{
      if(state!==current)return
      // Approximate mouth and caption timing only. Never guess lab cue times.
      const tokens=take.text.trim().split(/\s+/)
      const step=audio.duration*1000/tokens.length
      words=tokens.map((text,i)=>({text,kind:'word',startMs:i*step,endMs:(i+1)*step}))
      advance()
    }
    return state
  }
  return {play,stop}
}
