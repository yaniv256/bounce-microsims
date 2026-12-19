import {test} from 'node:test'
import assert from 'node:assert/strict'
import {microphone} from '../client/mic.mjs'
test('prefer Opus in WebM, allow explicit AAC-LC, reject ambiguous MP4',async t=>{
 let chosen,failed=0
 const supported=new Set(['audio/webm;codecs=opus','audio/mp4;codecs=mp4a.40.2','audio/mp4'])
 globalThis.MediaRecorder=class{
   static isTypeSupported(type){return supported.has(type)}
   constructor(stream,options){chosen=options?.mimeType}
   start(){}
 }
 t.after(()=>delete globalThis.MediaRecorder)
 const mic=microphone({status:()=>{},fail:()=>failed++,capture:async()=>({getTracks:()=>[]})})
 for(const type of ['audio/webm;codecs=opus','audio/mp4;codecs=mp4a.40.2']){
   await mic.start()
   assert.equal(chosen,type)
   mic.cancel()
   supported.delete(type)
 }
 await mic.start()
 assert.equal(failed,1)
})
test('late grant stopped after cancellation; denial returns to idle',async()=>{
 let resolve,stopped=0
 const states=[]
 const mic=microphone({status:s=>states.push(s),capture:()=>new Promise(r=>resolve=r)})
 const pending=mic.start()
 mic.cancel()
 resolve({getTracks:()=>[{stop(){stopped++}}]})
 await pending
 assert.equal(stopped,1)
 const denied=microphone({status:s=>states.push(s),capture:async()=>{throw Error('denied')}})
 await denied.start()
 assert.equal(states.at(-1),'idle')
})
