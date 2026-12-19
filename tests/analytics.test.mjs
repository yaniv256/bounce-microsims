import {test} from 'node:test'
import assert from 'node:assert/strict'
import {journey} from '../client/analytics.mjs'
test('the server counts visible time only at page, hidden and exit',()=>{
 let now=0
 const log=[],page={id:'/lab/'}
 const track=journey(e=>log.push(e),()=>now)
 track.activate()
 for(const [ms,kind] of [[0,'page'],[100,'turn'],[200,'tutor'],[300,'hidden'],[800,'visible'],[900,'learner'],[1100,'exit']]){
   now=ms
   track(kind,page)
 }
 assert.deepEqual(log.map(e=>e.elapsedMs),[0,0,0,300,0,0,300])
})
test('ordered visit without content or URL',()=>{
 const log=[]
 const track=journey(e=>log.push(e))
 track('page',{id:'/chapter/',url:'/chapter/?private',title:'secret'})
 track('page',{id:'/chapter/'})
 track('turn',{id:'/chapter/',text:'secret'})
 assert.equal(log.length,0)
 track.activate()
 assert.deepEqual(log.map(e=>e.seq),[1,2])
 assert.doesNotMatch(JSON.stringify(log),/secret|private|chapter/)
})
test('no room, no beacon; exclude time in background and rotate visit after end',()=>{
 const log=[],page={id:'/lab/'}
 let now=0
 const track=journey(e=>log.push(e),()=>now)
 track('page',page)
 track.activate()
 now=100
 track('hidden',page)
 now=900
 track('exit',page)
 assert.deepEqual(log.map(e=>e.elapsedMs),[0,100,0])
 track.reset()
 track('page',page)
 assert.equal(log.length,3)
 track.activate()
 assert.notEqual(log[0].visit,log[3].visit)
 assert.equal(log[3].seq,1)
})
