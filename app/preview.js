// Only complete, decoded string fields may enter the draft stream. Never forward model JSON or links.
export const linkPattern = /https?:\/\/|www\.|\/r\//i;
export function preview(mode,scope,emit) {
  let buffer='';
  const sent = new Set();
  function push(piece) {
    buffer+=piece;
    if(mode==='deliver') {
      emit('draft.progress',{characters:piece.length});
      for (const match of buffer.matchAll(/"(headline|body|cta)"\s*:\s*("(?:[^"\\]|\\.)*")/g)) {
        const field=match[1];
        if(sent.has(field) || (scope==='cta' && field!=='cta')) continue;
        let value;
        try { value=JSON.parse(match[2]); } catch { continue; }
        if(!value || linkPattern.test(value) || value.length>1000) continue;
        sent.add(field);
        emit('draft.field',{field,text:value});
      }
    } else {
      // Hold back a partial word so split URLs and JSON objects cannot leak into consultations.
      const end=buffer.lastIndexOf(' ');
      if(end>0) publish(end+1);
    }
  }
  // Stream the opening sentence word-by-word. Keep subsequent sentences whole at the limit.
  let answer='',pending='',words=0,hasSentence=false,stopped=false;
  function flush() {
    if(!pending)return;
    emit('assistant.delta',{text:pending});answer+=pending;pending='';
  }
  function publish(end,final=false) {
    const fragment=buffer.slice(0,end);
    if(linkPattern.test(fragment) || /[{}]/.test(fragment)) throw Error('INVALID_CONSULTATION');
    buffer=buffer.slice(end);
    for(const part of fragment.match(/\s+|\S+\s*/g)??[]) {
      if(stopped)break;
      if(part.trim() && ++words>55) {
        stopped=true;pending=hasSentence?'':'…';break;
      }
      pending+=part;
      const endsSentence=/[.?!][”’"']?\s*$/.test(part);
      if(!hasSentence || endsSentence)flush();
      if(endsSentence)hasSentence=true;
    }
    if(final)flush();
  }
  return {push,finish:()=>{if(mode==='chat'){publish(buffer.length,true);return answer;}}};
}
