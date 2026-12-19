// A spoken score, played by a face. The host delivers each sentence of a reply as a timeline segment:
//   {text, startMs, endMs, pieces: [{startMs, endMs, charStart?}], steps: [{at, i, head?, by?, lids?, ...}]}
// where `at` is a character position in the segment's text and `i` the step's index in the message's score.
// This module decides WHEN each step fires and hands the face an intent; it knows nothing about any face.
//   const player = createScorePlayer({head(intent, now, step), lids(intent, now, step)})   // step: the whole step, for its ms / hold
//   (was: createScorePlayer({head(step), lids(step)}))      // the face: what it can show; either may be absent
//   player.deliver(messageId, segmentIndex, segment, nowMs)         // on every timeline segment, also when it is re-timed
//   player.tick(nowMs)                                              // every frame, on the same clock as the segment's times
//   player.forget(messageId)                                        // a replay is a new delivery: forget, then deliver again
// Rules (the host plan's R8): a step fires on the first piece whose charStart >= at; when the pieces carry no character
// positions, at the step's share at/text.length of the segment's span (the subtitles' rule); a step whose time has passed
// when its segment is first delivered is dropped; a step fires at most once per delivery, keyed (message, segment, i).
// `after` (ms, optional): the step fires that long after its word ENDS: in the pause after it. A gesture that answers a phrase belongs
// there, and a delay counted from the word's start is true for one recording only (a wink after "You saw them!" was hand-measured at 430 ms).
// `lead` (ms, optional): the step fires that long BEFORE its word, so a look can come back in the pause before a word
// instead of on it (a gesture that lands with the word is often late: the listener reads the face in the silence).
// `delay` (ms, optional): the step fires that long AFTER its word begins, so the parts of one gesture can follow each other from one word.
// One addition: when a segment is RE-timed and an unfired step's new time is already behind the clock by less than
// `graceMs` (250), it fires now. A word whose measured time moved a little earlier should not lose its gesture.
// Channels: head and lids are the two every face is asked for; any other key on a step (brow, still, ...) goes to the face's
// function of that name if it has one, and is ignored if it has not (rule 2: a face ignores what it does not know).
// Self-contained (no imports) so a face can embed it with toString().
export function stepTime(seg,at,end){
 const pieces=(seg.pieces||[]).filter(p=>p&&typeof p.charStart==='number').sort((a,b)=>a.charStart-b.charStart);
 if(pieces.length){const p=pieces.find(p=>p.charStart>=at);return p?(end&&Number.isFinite(p.endMs)?p.endMs:p.startMs):null}
 const span=seg.endMs-seg.startMs,n=(seg.text||'').length;
 return Number.isFinite(span)&&span>0&&n>0?seg.startMs+span*Math.max(0,Math.min(1,at/n)):null;
}
export function createScorePlayer(face,{graceMs=250}={}){
 const CORE={at:1,i:1,lead:1,delay:1,after:1,head:1,by:1,eyes:1,lids:1,ms:1,hold:1,on:1,nth:1};
 const state=new Map(),log=[];          // key -> {t, step, fired, dropped}
 const time=(seg,at,end)=>{                 // stepTime, inlined so toString() of this function alone is enough
  const pieces=(seg.pieces||[]).filter(p=>p&&typeof p.charStart==='number').sort((a,b)=>a.charStart-b.charStart);
  if(pieces.length){const p=pieces.find(p=>p.charStart>=at);return p?(end&&Number.isFinite(p.endMs)?p.endMs:p.startMs):null}
  const span=seg.endMs-seg.startMs,n=(seg.text||'').length;
  return Number.isFinite(span)&&span>0&&n>0?seg.startMs+span*Math.max(0,Math.min(1,at/n)):null;
 };
 const fire=(key,s,now)=>{s.fired=true;const st=s.step;let shown=false;
  if(st.head&&face.head){face.head({to:st.head,by:st.by,eyes:st.eyes},now,st);shown=true}
  if(st.lids&&face.lids){face.lids({...st.lids},now,st);shown=true}
  for(const k of Object.keys(st))if(!CORE[k]&&typeof face[k]==='function'){face[k](st[k],now,st);shown=true}   // any other channel the face offers (brow, still, ...)
  log.push({key,at:now,shown})};
 return {
  deliver(message,segment,seg,now){
   for(const step of seg.steps||[]){
    if(!Number.isFinite(step.at)||!Number.isInteger(step.i))continue;
    const aft=Number.isFinite(step.after)&&step.after>=0,key=message+'/'+segment+'/'+step.i,t0=time(seg,step.at,aft),t=t0===null?null:aft?t0+step.after:t0-(Number.isFinite(step.lead)&&step.lead>0?step.lead:0)+(Number.isFinite(step.delay)&&step.delay>0?step.delay:0),old=state.get(key);   // after: counted from the END of the word (the pause after it), whatever the voice's speed; it replaces lead and delay
    if(old?.fired||old?.dropped)continue;                       // once per delivery, whatever the re-timing says
    if(t===null){state.set(key,{t,step,dropped:'no piece at or after it'});continue}
    const word=t0===null?null:aft?t:t0+(Number.isFinite(step.delay)&&step.delay>0?step.delay:0);   // when the step would fire with no lead
    if(!old&&t<now&&word>=now){state.set(key,{t:now,step,short:Math.round(now-t)});continue}   // its lead reaches back before the delivery but its word is still ahead: fire at once. A lead is a wish (up to this long before the word); an opening word never has the room, and dropping the step lost the first half of a gesture (oh-yes on an opening Yes: no widening, only the nod)
    if(!old&&t<now){state.set(key,{t,step,dropped:'late'});continue}   // first delivery: its time has passed
    if(old&&t<now){if(now-t<=graceMs)fire(key,Object.assign(old,{t,step}),now);else old.dropped='re-timed into the past';continue}
    state.set(key,{t,step});
   }
  },
  tick(now){for(const [key,s] of state)if(!s.fired&&!s.dropped&&s.t!==null&&now>=s.t)fire(key,s,now)},
  forget(message){for(const key of [...state.keys()])if(key.startsWith(message+'/'))state.delete(key)},
  report(){return {fired:log.slice(),dropped:[...state].filter(([,s])=>s.dropped).map(([key,s])=>({key,why:s.dropped}))}},
 };
}
