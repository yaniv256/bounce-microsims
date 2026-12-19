async function gateway(path,data,signal){
  const response=await fetch('/api/bounce/'+path,{
    signal, ...(data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {})
  })
  if(!response.ok)throw Error('Room unavailable ('+response.status+')')
  return response.json()
}

export function room({request=gateway,play,notice=()=>{}}){
  const abort=new AbortController(), seen=new Set()
  let session, roomId, generation, lab=null, revision=0, cursor='', seq=0, polling=false
  const post=(path,data)=>request(path,{session,lab:lab===null?null:{id:lab,generation},...data},abort.signal)
  const current=g=>!abort.signal.aborted && generation===g && lab!==null
  async function bind(next,page){
    const version=++revision
    lab=null
    generation=undefined
    const ack=await post('lab',{page,lab:next?{id:next.id,url:next.url,generation:next.generation}:null,controls:next?.read()})
    if(version!==revision || !next || abort.signal.aborted)return false
    if(!ack.ack || (ack.lab?.id??ack.lab)!==next.id || ack.generation!==next.generation)return false
    lab=next.id
    generation=next.generation
    return true
  }
  async function listen(){
    if(polling)return
    polling=true
    while(!abort.signal.aborted){
      try{
        const result=await request('outbox?'+new URLSearchParams({session,cursor}),null,abort.signal)
        if(abort.signal.aborted)return
        cursor=result.cursor
        if(result.lost){
          generation=undefined
          lab=null
          notice('lost')
          continue
        }
        for(const {kind,take} of result.items){
          if(kind==='end'){abort.abort();notice('ended');return}
          if(kind!=='take'||seen.has(take.id))continue
          seen.add(take.id)
          if(take.lab!=null && (take.lab!==lab || !current(take.generation)))continue
          play(take)
        }
      }catch{
        if(abort.signal.aborted)return
        notice('reconnecting')
        await new Promise(resolve=>setTimeout(resolve,1000))
      }
    }
  }
  return {
    async open(){
      const result=await request('session',{},abort.signal)
      if(!result.session)throw Error('No room')
      session=result.session
      roomId=result.room_id
    },
    current,bind,listen,
    async transcribe(audio){
      if(typeof roomId!=='string'||!/^[A-Za-z0-9_-]+$/.test(roomId))throw Error('No guest room')
      const form=new FormData()
      form.append('session',session)
      form.append('audio',audio,'speech')
      const response=await fetch('/api/rooms/'+roomId+'/bounce/transcribe',{
        method:'POST',body:form,signal:abort.signal,mode:'same-origin',redirect:'error'
      })
      if(!response.ok)throw Error('Transcription unavailable')
      const {transcription}=await response.json()
      if(typeof transcription!=='string'||!transcription.trim())throw Error('No speech')
      return transcription.trim()
    },
    turn:(text,source='typed')=>post('turn',{text,source,heardAt:Date.now()}),
    events:items=>post('events',{seq:++seq,items}),
    interrupt:(take,atMs,receipts)=>post('interrupt',{take,atMs,receipts}),
    async end(){
      abort.abort()
      if(session)return request('end',{session},AbortSignal.timeout(10000))
    }
  }
}
