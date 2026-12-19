export function microphone({status,submit,fail,capture=()=>navigator.mediaDevices.getUserMedia({audio:true})}){
  let current
  const release=stream=>stream?.getTracks().forEach(track=>track.stop())
  function cancel(){
    const old=current
    current=null
    release(old?.stream)
    status('idle')
  }
  async function start(){
    if(current)return
    const job=current={}
    status('pending')
    try{
      const stream=await capture()
      if(current!==job)return release(stream)
      job.stream=stream
      const mimeType=['audio/webm;codecs=opus','audio/mp4;codecs=mp4a.40.2']
        .find(type=>MediaRecorder.isTypeSupported(type))
      if(!mimeType)throw Error('No supported transcription codec')
      const recorder=job.recorder=new MediaRecorder(stream,{mimeType})
      const chunks=[]
      recorder.ondataavailable=e=>{if(current===job&&e.data.size)chunks.push(e.data)}
      recorder.onerror=()=>{if(current===job){cancel();fail?.()}}
      recorder.onstop=()=>{
        if(current!==job)return
        cancel()
        if(job.send&&chunks.length)submit(new Blob(chunks,{type:recorder.mimeType}))
      }
      recorder.start()
      status('recording')
    }catch{
      if(current===job){cancel();fail?.()}
    }
  }
  return {start,cancel,finish(){
    if(current?.recorder?.state!=='recording')return
    current.send=true
    current.recorder.stop()
    release(current.stream)
  }}
}
