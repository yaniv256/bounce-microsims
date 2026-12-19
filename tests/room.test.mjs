import test from 'node:test'
import assert from 'node:assert/strict'
import {room} from '../client/room.mjs'

test('late acknowledgments cannot rebind and duplicate takes play once',async()=>{
  let release, polls=0, aborted=false
  const plays=[]
  const r=room({play:t=>plays.push(t.id), request:async(path,data,signal)=>{
    if(path==='session')return {session:'s'}
    if(path==='turn'||path==='events')assert.deepEqual(data.lab,{id:'lab',generation:2})
    if(path==='lab'){
      if(data.lab.generation===1)await new Promise(resolve=>release=resolve)
      return {ack:true,lab:data.lab.id,generation:data.lab.generation}
    }
    if(path.startsWith('outbox')){
      if(polls++)return new Promise(resolve=>signal.addEventListener('abort',()=>{aborted=true;resolve({items:[]})}))
      const item={kind:'take',take:{id:7,lab:'lab',generation:2}}
      return {items:[item,item],cursor:'x'}
    }
  }})
  const lab=generation=>({id:'lab',generation,read:()=>({})})
  await r.open()
  const old=r.bind(lab(1))
  await r.bind(lab(2))
  release()
  await old
  assert.equal(r.current(2),true)
  assert.equal(r.current(1),false)
  await r.turn('Double gravity')
  await r.events([])
  r.listen()
  await new Promise(resolve=>setImmediate(resolve))
  await r.end()
  assert.deepEqual(plays,[7])
  assert.ok(aborted)
})
test('refusal permits a fresh attempt',async()=>{
  let count=0
  const r=room({request:async path=>{
    if(!count++)throw Error('refused')
    return {session:'s'}
  }})
  await assert.rejects(r.open(),/refused/)
  await r.open()
  await r.end()
})
