'use strict';
// Device speech profile helpers: no invented voice IDs, no secret background output.
const JARVIS_TONES = Object.freeze({
  natural:{title:'Natural',rate:1,pitch:1},
  friendly:{title:'Friendly',rate:1.03,pitch:1.08},
  calm:{title:'Calm',rate:.90,pitch:.94},
  professional:{title:'Professional',rate:.97,pitch:1}
});
function spokenLanguage(text, preferred='en-IN'){
  if(/[\u0900-\u097f]/.test(text))return 'hi-IN';
  return preferred==='hi-IN'?'en-IN':preferred;
}
function selectSpeechVoice(voices,lang,profile){
  const primary=lang.toLowerCase().split('-')[0];
  const compatible=voices.filter(v=>v.lang?.toLowerCase().split('-')[0]===primary&&(v.localService||profile.onlineVoice===true));
  const desired=primary==='hi'?profile.voiceHindi:profile.voiceEnglish;
  return compatible.find(v=>v.voiceURI===desired)||
    compatible.find(v=>v.voiceURI===profile.voice)||
    compatible.find(v=>v.lang.toLowerCase()===lang.toLowerCase()&&v.localService)||
    compatible.find(v=>v.lang.toLowerCase()===lang.toLowerCase())||
    compatible.find(v=>v.localService)||compatible[0]||null;
}
function speechProsody(profile){
  const tone=JARVIS_TONES[profile.voiceTone]||JARVIS_TONES.natural;
  const rate=Number.isFinite(profile.rate)?profile.rate:1;
  return {rate:Math.max(.65,Math.min(1.45,rate*tone.rate)),pitch:tone.pitch};
}
function voiceControl({prefs,call,notice,change,submit,available}) {
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const synth=window.speechSynthesis;
  let wake=false,armedUntil=0,rec=null,recording=null,processing=false,utterance=null,serial=0,failures=0;
  let wakeTimer=null,ttsTimer=null;
  const listening=()=>!!(rec||recording||processing);
  const status=()=>{
    change({wake,listening:listening(),speaking:!!utterance,
      mode:processing?'Transcribing':recording?'Listening':rec?(wake&&Date.now()>armedUntil?'Wake word on':'Listening'):utterance?'Speaking':''});
  };
  function queueWake(delay=380){
    clearTimeout(wakeTimer);
    if(!wake)return;
    wakeTimer=setTimeout(()=>{
      if(!wake)return;
      if(!available()||listening()||utterance||document.hidden){queueWake(750);return}
      listen(true);
    },delay);
  }
  function silence(){
    clearTimeout(ttsTimer);
    if(utterance){utterance.onend=utterance.onerror=null;utterance=null;synth?.cancel()}
    status();
  }
  function haltMic(){
    serial++;
    if(rec){const previous=rec;rec=null;previous.onend=previous.onerror=previous.onresult=null;try{previous.abort()}catch{}}
    if(recording){recording.close();recording=null}
    processing=false;coreOrb.input(0);status();
  }
  function setWake(on){
    if(on&&!Recognition){notice('This browser does not support wake words. Use the microphone or Windows dictation instead.',true);return}
    wake=on;failures=0;armedUntil=0;haltMic();status();
    if(on){silence();queueWake(10)}else clearTimeout(wakeTimer);
  }
  function stop(){setWake(false);silence()}
  function speak(text,explicit=false,override){
    const profile=override||prefs();
    if(!explicit&&!profile.speak){queueWake();return}
    if(!synth){notice('Speech output is unavailable on this device.',true);return}
    haltMic();silence();
    const speech=text.replace(/\x60{3}[\s\S]*?\x60{3}/g,' Code is on screen. ').replace(/[*#_\x60]/g,'').slice(0,1800);
    const parts=speech.match(/[\s\S]{1,170}(?:[.!?।\n]|\s|$)|[\s\S]{1,170}/g)||[];
    function next(){
      const segment=parts.shift();
      if(!segment){utterance=null;status();queueWake(600);return}
      const u=new SpeechSynthesisUtterance(segment);
      utterance=u;
      u.lang=spokenLanguage(segment,profile.language);
      const choice=selectSpeechVoice(synth.getVoices(),u.lang,profile);
      if(!choice){
        utterance=null;status();queueWake();
        notice('No compatible permitted voice for '+u.lang+'. Add that language in system speech settings or explicitly allow online voices.',true);return;
      }
      u.voice=choice;
      const tone=speechProsody(profile);u.rate=tone.rate;u.pitch=tone.pitch;
      u.lang=choice.lang;
      u.onend=()=>{if(utterance===u)next()};
      u.onerror=()=>{if(utterance!==u)return;utterance=null;status();queueWake();notice('Voice unavailable. Select a different system voice in Settings.',true)};
      status();
      synth.speak(u);
    }
    next();
  }
  function listen(isWake=false){
    if(!Recognition){
      notice('Speech recognition is unavailable here. Use Win + H or choose a cloud speech engine in Settings.',true);
      return;
    }
    const active=new Recognition();
    rec=active;
    active.lang=prefs().language;
    active.continuous=false;
    active.interimResults=true;
    active.maxAlternatives=1;
    let heard='',issue='';
    active.onresult=e=>{
      const res=e.results[e.results.length-1];
      if(res.isFinal)heard=res[0].transcript.trim();
      if(!isWake||Date.now()<armedUntil)change({preview:res[0].transcript});
    };
    active.onerror=e=>{issue=e.error};
    active.onend=()=>{
      if(rec!==active)return;
      rec=null;status();
      if(issue&&issue!=='no-speech'&&issue!=='aborted'){
        wake=false;status();
        const why=issue==='not-allowed'||issue==='service-not-allowed'?'Microphone or speech service permission was denied.':
                  issue==='audio-capture'?'No working microphone was found.':'The browser speech service is unavailable.';
        notice(why+' Try Win + H in the text box or use Gemini or Groq in Voice settings.',true);
        return;
      }
      if(!heard){
        if(!isWake)notice('No speech detected. Try speaking again.');
        if(isWake&&++failures>=12){setWake(false);notice('Wake word paused after inactivity.');return}
        queueWake(600);return;
      }
      failures=0;
      if(isWake){
        const match=heard.match(/^(?:(?:hey|hi|ok|okay|हे|हेलो)\s*)?(?:jarvis|जार्विस|जारविस|जार्विस्)[\s,.:!।?-]*/i);
        if(match)heard=heard.slice(match[0].length).trim();
        else if(Date.now()>armedUntil){queueWake();return}
        if(!heard){armedUntil=Date.now()+9000;notice('Listening for a command…');queueWake(100);return}
        armedUntil=0;
      }
      if(available())submit(heard);
      queueWake();
    };
    try{active.start();status()}catch{rec=null;wake=false;status();notice('Unable to start speech recognition.',true)}
  }
  function wav(samples,rate){
    const bytes=new ArrayBuffer(44+samples.length*2),v=new DataView(bytes);
    const chars=(i,s)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j))};
    chars(0,'RIFF');v.setUint32(4,36+samples.length*2,true);chars(8,'WAVEfmt ');
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
    v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);
    v.setUint16(34,16,true);chars(36,'data');v.setUint32(40,samples.length*2,true);
    samples.forEach((s,i)=>v.setInt16(44+i*2,Math.max(-1,Math.min(1,s))*32767,true));
    const arr=new Uint8Array(bytes);
    let binary='';
    for(let i=0;i<arr.length;i+=16384)binary+=String.fromCharCode(...arr.subarray(i,i+16384));
    return btoa(binary);
  }
  async function capture(){
    const id=++serial,engine=prefs().speech;
    let stream,context,source,node,timeout;
    const close=()=>{
      clearTimeout(timeout);node?.disconnect();source?.disconnect();
      stream?.getTracks().forEach(t=>t.stop());
      if(context&&context.state!=='closed')context.close().catch(()=>{});
      coreOrb.input(0);
    };
    recording={close};status();
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}});
      if(id!==serial){close();return}
      context=new AudioContext({sampleRate:16000});
      await context.resume();
      if(id!==serial){close();return}
      const rate=context.sampleRate,chunks=[];
      let length=0;
      source=context.createMediaStreamSource(stream);
      node=context.createScriptProcessor(2048,1,1);
      node.onaudioprocess=e=>{
        const s=e.inputBuffer.getChannelData(0).slice();
        chunks.push(s);length+=s.length;
        let sum=0;for(const x of s)sum+=x*x;
        coreOrb.input(Math.min(1,Math.sqrt(sum/s.length)*8));
      };
      node.connect(context.destination);source.connect(node);
      const finish=async()=>{
        if(id!==serial||!recording)return;
        close();recording=null;processing=true;status();
        try{
          if(length<rate*.25)throw Error('That was too short. Try again.');
          const samples=new Float32Array(length);let index=0;
          for(const c of chunks){samples.set(c,index);index+=c.length}
          const data=await call('transcribe',{source:engine,audio:wav(samples,rate)});
          if(id!==serial)return;
          processing=false;status();if(available())submit(data.text);
        }catch(e){if(id===serial)notice(e.message,true)}
        finally{if(id===serial){processing=false;status()}}
      };
      recording={close,finish};timeout=setTimeout(finish,30000);
      change({preview:'Recording for '+engine+' · Tap stop to send, Esc to discard'});
    }catch(e){
      close();
      if(id===serial){recording=null;status();notice('Microphone unavailable. Check Windows and browser permissions.',true)}
    }
  }
  function toggle(){
    if(recording?.finish){recording.finish();return}
    if(listening()){setWake(false);return}
    silence();
    if(prefs().speech==='Browser')listen();else capture();
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&(wake||recording||rec)){setWake(false);notice('Microphone paused when the window was hidden.')}
  });
  return {speak,silence,setWake,toggle,stop,haltMic,queueWake,listening,
    get awake(){return wake},get speaking(){return !!utterance},get recording(){return !!recording}};
}
