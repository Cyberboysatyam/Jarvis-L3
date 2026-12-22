'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const session=location.hash.slice(1)||sessionStorage.getItem('jarvis-session');
history.replaceState(null,'','/');
if(session)sessionStorage.setItem('jarvis-session',session);
const page=crypto.randomUUID(),dialog=$('#panel'),body=$('#panelBody'),input=$('#query'),feed=$('#feed');
const languages={'en-IN':'English (India)','hi-IN':'Hindi (India)','en-US':'English (US)','en-GB':'English (UK)'};
let data=null,tab='',busy=false,controller=null,activePlan=null,toastTimer,stream=null,photo=null,attachment=null;
let voiceStatus={},currentMode='Ready',connected=false,sessionClosed=false,inChat=false;
let clockHour=-1,questionNo=0;
const agentNotes='The selected provider receives your question and its last four chat turns. Local commands stay on this PC.';
const timersSeen=new Set();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function api(route,params={},options={}){
  let response;
  try{
    response=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Jarvis':session||''},body:JSON.stringify(params),...options});
  }catch(e){
    if(e.name==='AbortError')throw e;
    throw Error('JARVIS is offline. Reopen the desktop launcher.');
  }
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Please try again.');
  return result;
}
function notify(message,error=false){
  if(dialog.open){
    let el=$('#dialogNotice');
    if(!el){el=document.createElement('div');el.id='dialogNotice';body.append(el)}
    el.setAttribute('role',error?'alert':'status');el.textContent=message;el.scrollIntoView({block:'nearest'});return;
  }
  const box=$('#toast');box.hidden=false;box.setAttribute('role',error?'alert':'status');
  box.textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.hidden=true,error?6500:3500);
}
function guard(fn){
  return async e=>{try{await fn(e)}catch(err){notify(err.message,true)}};
}
function click(selector,fn){$(selector).onclick=guard(fn)}
function updateTime(force=false){
  const now=new Date(),h=now.getHours();
  $('#time').textContent=now.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',hour12:true});
  if(data&&(force||clockHour!==h)){
    clockHour=h;
    const greet=h<5?'Hello':h<12?'Good morning':h<17?'Good afternoon':'Good evening';
    $('#greeting').innerHTML=greet+', <span>'+esc(data.prefs.name)+'</span>';
  }
  tickTimers();
}
function paint(dataNew){
  data=dataNew;
  const p=data.prefs;
  $('#sound').innerHTML=icon(p.speak?'sound':'mute');
  $('#sound').setAttribute('aria-pressed',String(p.speak));
  $('#sound').title='Spoken replies to voice commands '+(p.speak?'on':'off');
  $('#modelLabel').textContent=p.active==='Local'?'Local mode':p.active;
  $('#languageLabel').textContent=languages[p.language];
  $('#online').textContent=connected?'System online':'Reconnecting';
  const n=data.records.filter(item=>item.kind==='todo'&&!item.done).length;
  $('#taskCount').hidden=!n;$('#taskCount').textContent=n;
  coreOrb.motion(p.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches);
  updateTime(true);
}
async function refresh(){const latest=await api('state',{page});connected=true;paint(latest)}
async function savePrefs(changes){paint(await api('settings',changes))}
async function stats(){
  if(sessionClosed)return;
  try{
    const d=await api('stats');
    for(const k of ['cpu','ram','disk']){
      $('#v'+k).textContent=d[k]==null?'—':d[k]+'%';
      $('#'+k).style.width=(d[k]??0)+'%';
    }
    $('#battery').hidden=d.battery==null;
    if(d.battery!=null)$('#battery').innerHTML=icon('battery')+d.battery+'%'+(d.ac?' · AC':'');
    $('#telemetry').title=[d.os,d.total!=null?d.total+' GB RAM':'',d.free!=null?d.free+' GB free':''].filter(Boolean).join(' · ');
    connected=true;$('#online').textContent='System online';
  }catch{connected=false;$('#online').textContent='Disconnected'}
}
function updateControls(){
  const listening=voiceStatus.listening, speaking=voiceStatus.speaking;
  const filled=!!input.value.trim()||!!attachment,stoppable=busy||listening||speaking;
  $('#stop').hidden=!stoppable;
  $('#stop').title=voice.recording?'Stop and transcribe':'Stop';
  $('#mic').hidden=!!stoppable;$('#send').hidden=!filled||!!busy||!!listening;
  $('#mic').classList.toggle('secondary',filled);
  $('#wake').setAttribute('aria-checked',String(!!voiceStatus.wake));
  const mode=busy?'Thinking':voiceStatus.mode||currentMode;
  $('#status').textContent=$('#chatStatus').textContent=mode;
  document.body.dataset.state=mode.toLowerCase();
  coreOrb.state(voiceStatus.wake&&mode==='Wake word on'?'ready':mode.toLowerCase());
  input.style.height='auto';input.style.height=Math.max(38,Math.min(110,input.scrollHeight))+'px';
}
const voice=voiceControl({
  prefs:()=>data.prefs,call:api,notice:notify,available:()=>!!data&&!busy&&!dialog.open&&!activePlan&&!attachment&&!input.value.trim()&&!sessionClosed,
  change:event=>{
    if('preview' in event){$('#listening').textContent=event.preview;$('#listening').hidden=false;return}
    voiceStatus=event;
    if(!event.listening||event.mode==='Wake word on')$('#listening').hidden=true;
    else{$('#listening').hidden=false;$('#listening').textContent=event.mode+'…'}
    updateControls();
  },
  submit:t=>ask(t,true)
});
function showChat(){
  inChat=true;$('#welcome').hidden=true;$('#conversation').hidden=false;
  requestAnimationFrame(()=>feed.scrollTop=feed.scrollHeight);
}
function home(){
  if(activePlan){notify('Approve or cancel your pending plan first.');return}
  if(busy){notify('Wait for the response or press Stop.');return}
  voice.silence();inChat=false;$('#welcome').hidden=false;$('#conversation').hidden=true;
  currentMode='Ready';updateControls();
}
function formatText(s){
  return String(s).split(/\x60\x60\x60/).map((part,i)=>i%2?'<pre>'+esc(part.replace(/^[a-zA-Z0-9_+-]*\n/,''))+'</pre>':
    esc(part).replace(/\*\*([^*\n]{1,300})\*\*/g,'<b>$1</b>')).join('');
}
function message(role,text,source='Local'){
  const div=document.createElement('article');
  div.className='message '+role;
  if(role==='user')div.textContent=text;
  else{
    div.innerHTML='<div class="msgTitle"><img src="/mark.svg" alt="">Jarvis <span> / '+esc(source)+'</span></div><div class="msgText">'+formatText(text)+'</div>';
    if(role==='reply'){
      const actions=document.createElement('div');actions.className='msgActions';
      for(const [key,title,fn] of [
        ['copy','Copy',async()=>{await navigator.clipboard.writeText(text);notify('Copied.')}],
        ['sound','Read aloud',()=>voice.speak(text,true)],
        ['note','Save note',()=>showPanel('note',{draft:text.slice(0,8000)})]
      ]){
        const b=document.createElement('button');b.innerHTML=icon(key)+title;b.onclick=guard(fn);actions.append(b);
      }
      div.append(actions);
    }
  }
  feed.append(div);return div;
}
function endScroll(el){
  const pos=el.getBoundingClientRect().top-feed.getBoundingClientRect().top;
  if(el.offsetHeight>feed.clientHeight-50)feed.scrollTop+=pos-16;
  else feed.scrollTop=feed.scrollHeight;
}
function duration(total){
  const h=Math.floor(total/3600),m=Math.floor(total/60)%60,s=total%60;
  return [h?h+' hr':'',m?m+' min':'',s?s+' sec':''].filter(Boolean).join(' ');
}
function renderPlan(job,host){
  const pending=job.state==='pending',running=job.state==='running';
  let card=host.querySelector('.plan');
  if(!card){card=document.createElement('div');card.className='plan';host.append(card)}
  const title={pending:'Review plan',running:'Running',done:'Completed',cancelled:'Cancelled',failed:'Stopped on error',expired:'Plan expired'}[job.state];
  const details=job.steps.map((step,i)=>{
    const v=step.kind==='timer'?duration(Number(step.value)):step.value;
    return '<div class="step"><span class="idx">'+(i+1)+'</span><div><div class="split"><b>'+esc(step.label)+'</b><small class="'+esc(step.status)+'">'+esc(step.status)+'</small></div>'+
      (v?'<div class="preserve" dir="auto">'+esc(v)+'</div>':'')+
      (step.result?'<small>'+esc(step.result)+'</small>':'')+'</div></div>';
  }).join('');
  card.innerHTML='<div class="split"><div class="eyebrow">'+icon('shield')+title+'</div><small>'+job.steps.length+' step'+(job.steps.length===1?'':'s')+'</small></div>'+
    details+(pending?'<p class="help">Only these steps will run. Approval expires in 3 minutes.</p>':'')+
    (running?'<p class="help">Stopping skips remaining steps. Finished actions stay in place.</p>':'')+
    (pending||running?'<div class="actions"><button class="outline cancel">'+(running?'Stop plan':'Cancel')+'</button>'+(pending?'<button class="primary approve">'+icon('check')+'Approve &amp; run</button>':'')+'</div>':'');
  if(pending||running){
    activePlan={job,host};currentMode=pending?'Review required':'Running';
    const cancel=card.querySelector('.cancel');cancel.onclick=guard(()=>operate('cancel',host,job));
    if(pending)card.querySelector('.approve').onclick=guard(()=>operate('approve',host,job));
  }else{
    if(job.state==='done'){
      const save=document.createElement('button');
      save.className='outline';save.style.marginTop='16px';save.innerHTML=icon('bolt')+'Save routine';
      save.onclick=()=>saveRoutine(job);card.append(save);
    }
    activePlan=null;currentMode='Ready';voice.queueWake();
  }
  updateControls();
}
async function operate(op,host,job){
  const planID=job.id;
  if(op!=='poll')host.querySelectorAll('.plan button').forEach(b=>b.disabled=true);
  try{
    const next=await api('job',{id:planID,op});
    if(activePlan?.job.id!==planID)return;
    renderPlan(next,host);
    if(op!=='poll')endScroll(host);
    if(next.state==='running')setTimeout(()=>guard(()=>operate('poll',host,next))(),350);
    else if(next.state!=='pending'){
      await refresh();
      if(next.state==='done'&&host.dataset.voice==='yes')voice.speak('Done. All steps completed.');
    }
  }catch(e){
    if(op==='approve'){notify(e.message,true);return operate('poll',host,job)}
    activePlan=null;currentMode='Ready';updateControls();
    host.querySelector('.plan').textContent='Plan status unavailable. Check Activity before retrying.';
    throw e;
  }
}
function setQuery(v){input.value=v;updateControls();input.focus();voice.queueWake()}
function dropAttachment(){
  attachment=null;$('#attachment').hidden=true;$('#attachment').replaceChildren();updateControls();
}
function attach(a){
  if(voice.listening())voice.haltMic();
  attachment=a;
  const box=$('#attachment');box.hidden=false;
  box.innerHTML=(a.image?'<img alt="Frame to send" src="data:image/jpeg;base64,'+a.image+'">':icon('file'))+
    '<span>'+esc(a.name)+' · Will send to '+esc(a.provider)+'</span><button class="icon" aria-label="Remove attachment">'+icon('x')+'</button>';
  box.querySelector('button').onclick=dropAttachment;updateControls();input.focus();
}
async function ask(raw,spoken=false){
  if(!data||busy||sessionClosed)return;
  if(activePlan){notify('Review the pending steps first.');showChat();return}
  const q=raw.trim()||(attachment?'Describe this attachment in detail.':'');
  if(!q)return;
  if(attachment&&attachment.provider!==data.prefs.active){notify('Provider changed. Reattach your file to confirm the destination.',true);return}
  const id=++questionNo,source=data.prefs.active,sent=attachment;
  busy=true;voice.haltMic();voice.silence();currentMode='Ready';showChat();
  message('user',(sent?'['+sent.name+']\n':'')+q);
  dropAttachment();setQuery('');
  const waitBox=message('thinking','Working on it',source);
  waitBox.querySelector('.msgText').classList.add('waitingDots');endScroll(waitBox);
  controller=new AbortController();
  const timeout=setTimeout(()=>controller?.abort(),82000);
  try{
    const result=await api('ask',{query:q,source,image:sent?.image||'',document:sent?.document||''},{signal:controller.signal});
    if(id!==questionNo)return;
    waitBox.remove();
    const el=message('reply',result.reply,result.source);
    el.dataset.voice=spoken?'yes':'no';
    if(result.job)renderPlan(result.job,el);
    if(result.source==='Local'&&result.reply.includes('connect an AI provider')){
      const setup=document.createElement('button');setup.className='outline';
      setup.dataset.panel='engine';setup.textContent='Connect AI';el.append(setup);
    }
    endScroll(el);
    if(spoken)voice.speak(result.reply);
  }catch(e){
    waitBox.remove();
    const cancelled=e.name==='AbortError';
    const msg=cancelled?'Stopped waiting. The provider may still finish the request. No unapproved action will run.':e.message;
    const err=message('error',msg,source);err.querySelector('.msgText').classList.add('failed');endScroll(err);
    if(!input.value)setQuery(q);if(sent&&!attachment)attach(sent);
  }finally{
    clearTimeout(timeout);controller=null;busy=false;updateControls();voice.queueWake();
  }
}
function stop(){
  if(busy){controller?.abort();return}
  if(voice.recording){voice.toggle();return}
  voice.stop();
}
function beginVoice(){
  if(!data||busy||activePlan){notify('Finish the current request first.');return}
  if(input.value.trim()||attachment){input.focus();notify('Use Win + H to dictate into this draft, or clear it to start a voice command.');return}
  if(voice.awake){voice.setWake(false)}
  if(!sessionStorage.getItem('mic-'+data.prefs.speech))return showPanel('mic');
  voice.toggle();
}
function formatTimer(s){
  return (s>=3600?String(Math.floor(s/3600)).padStart(2,'0')+':':'')+
     String(Math.floor(s/60)%60).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
}
function tickTimers(){
  if(!data)return;
  const now=Math.floor(Date.now()/1000);
  const timers=data.records.filter(x=>x.kind==='timer').sort((a,b)=>a.due-b.due);
  for(const t of timers){
    const el=$('#remaining-'+t.id);
    if(el)el.textContent=t.due<=now?'Finished':formatTimer(t.due-now);
    if(t.due<=now&&!timersSeen.has(t.id)){
      timersSeen.add(t.id);
      if(now-t.due<60){
        notify('Timer finished · '+duration(Number(t.body)));
        if(data.prefs.speak&&!voice.listening())voice.speak('Your timer is complete.');
      }
    }
  }
  const next=timers.find(x=>x.due>now),pill=$('#timerPill');
  pill.hidden=!next;
  pill.innerHTML=next?icon('timer')+formatTimer(next.due-now):'';
  $('#timerLabel').textContent=next?formatTimer(next.due-now):'Focus timer';
}
function cleanupCamera(){
  if(stream)stream.getTracks().forEach(t=>t.stop());
  stream=null;photo=null;
}
function closePanel(){
  if(tab==='voice')voice.silence();
  cleanupCamera();tab='';dialog.close();body.replaceChildren();voice.queueWake();
}
function openPanel(name,title,html){
  cleanupCamera();
  if(voice.listening())voice.haltMic();
  voice.silence();
  tab=name;$('#panelTitle').textContent=title;body.innerHTML=html;
  if(!dialog.open)dialog.showModal();
  body.scrollTop=0;
}
function linkRow(i,label,desc,go){
  return '<button class="listRow" data-panel="'+go+'">'+icon(i)+'<span><b>'+esc(label)+'</b><small>'+esc(desc)+'</small></span>'+icon('chevron')+'</button>';
}
const option=(v,label,cur)=>'<option value="'+esc(v)+'" '+(v===cur?'selected':'')+'>'+esc(label)+'</option>';
const check=(id,label,checked)=>'<label class="check"><input type="checkbox" id="'+id+'" '+(checked?'checked':'')+'><span>'+esc(label)+'</span></label>';
const when=t=>new Date(t*1000).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const empty=(i,label)=>'<div class="empty">'+icon(i)+esc(label)+'</div>';
function settingsPanel(){
  const p=data.prefs;
  openPanel('settings','Settings',
    '<div class="sectionLabel">Profile</div><label for="name">What should I call you?</label>'+
    '<input id="name" maxlength="32" value="'+esc(p.name)+'">'+
    '<div class="sectionLabel">Connections</div>'+
    linkRow('cube','AI providers',p.active==='Local'?'Local mode · Connect an API key':p.active+' · '+data.providers[p.active].model,'engine')+
    linkRow('wave','Voice & language',p.speech+' · '+languages[p.language],'voice')+
    '<div class="sectionLabel">Preferences</div>'+
    check('motion','Animate the 3D orb',p.motion)+
    check('share','Include my 15 latest saved memories in AI requests',p.share)+
    '<p class="help">Notes, tasks and memories stay on this computer unless you choose to share them. Chat history keeps the last 50 entries locally.</p>'+
    '<div class="actions"><button class="outline" id="quit">'+icon('power')+'Quit</button><button class="primary" id="saveSettings">Save changes</button></div>'+
    '<div class="sectionLabel">Jarvis · Desktop 4.1</div>');
  click('#saveSettings',async()=>{
    await savePrefs({name:$('#name').value.trim(),motion:$('#motion').checked,share:$('#share').checked});
    closePanel();notify('Settings saved.');
  });
  click('#quit',async()=>{
    if(activePlan||busy){notify('Finish or cancel the current task first.',true);return}
    closePanel();voice.stop();sessionClosed=true;
    await api('exit');sessionStorage.clear();
    document.body.innerHTML='<main style="justify-content:center"><h2>Jarvis is offline.</h2><p>You can close this window.</p></main>';
    window.close();
  });
}
function enginePanel(){
  const active=data.prefs.active;
  let html='<p class="blurb">Choose where your questions go. Local mode runs built-in commands without an API key.</p>';
  for(const name of ['Local',...Object.keys(data.providers)]){
    const p=data.providers[name];
    const desc=name==='Local'?'PC commands, memory, notes and timers':p.ready?p.model+' · '+(p.saved?'Saved':'This session'):
      ['Chat',p.vision?'vision':'',p.audio?'dictation':''].filter(Boolean).join(' · ');
    html+='<div class="listRow"><button class="split engineButton" data-engine="'+name+'" style="flex:1;text-align:left;min-width:0;justify-content:flex-start">'+icon(name==='Local'?'chip':'cube')+
      '<span class="wrap"><b>'+name+'</b><small>'+esc(desc)+'</small></span></button>'+
      (active===name?'<span class="badge">Active</span>':'')+
      (p?'<button class="small" data-edit="'+name+'">'+(p.ready?'Edit':'Connect')+'</button>':'')+'</div>';
  }
  html+=linkRow('wave','Compare answers','Send one text question to two connected providers','compare');
  html+='<p class="help">'+agentNotes+' Memory sharing is '+(data.prefs.share?'on.':'off.')+' Provider fees may apply.</p>';
  openPanel('engine','AI providers',html);
  $$('[data-engine]').forEach(el=>el.onclick=guard(async()=>{
    const n=el.dataset.engine;
    if(n!=='Local'&&!data.providers[n].ready)return providerPanel(n);
    await savePrefs({active:n});closePanel();notify(n+' selected.');
  }));
  $$('[data-edit]').forEach(el=>el.onclick=()=>providerPanel(el.dataset.edit));
}
function providerPanel(name){
  const p=data.providers[name];
  openPanel('provider',name,
    '<button class="quiet" data-panel="engine">'+icon('back')+'All providers</button>'+
    '<div class="info">Use your own '+name+' API key. Enter it only here. This app sends it to the selected provider for API requests.</div>'+
    '<a target="_blank" rel="noreferrer noopener" href="'+esc(p.url)+'">Get a key from '+name+icon('external')+'</a>'+
    '<label for="apiKey">API key</label><input type="password" id="apiKey" autocomplete="new-password" spellcheck="false" maxlength="512" placeholder="'+(p.ready?'Keep the current key':'Paste your key here')+'">'+
    '<div class="split"><label for="modelID">Model ID</label><button id="defaultModel" class="small">Use default</button></div>'+
    '<input type="text" id="modelID" spellcheck="false" value="'+esc(p.model)+'">'+
    (data.windows?check('saveKey','Save key on this PC using Windows account protection',p.saved):'')+
    '<p class="help">By default keys last until the app closes. Models and access can vary by account. You can change the model ID at any time.</p>'+
    '<div class="actions">'+(p.ready?'<button class="quiet danger" id="forget">Remove</button><button class="outline" id="testKey">Test saved setup</button>':'')+
    '<button class="primary" id="connect">'+(p.ready?'Update &amp; use':'Connect &amp; use')+'</button></div>');
  click('#defaultModel',()=>$('#modelID').value=p.default);
  click('#connect',async()=>{
    const key=$('#apiKey').value.trim();
    if(!key&&!p.ready)throw Error('Paste an API key first.');
    const next=await api('provider',{name,key,model:$('#modelID').value.trim(),save:!!$('#saveKey')?.checked});
    $('#apiKey').value='';paint(next);providerPanel(name);notify(name+' selected. Use Test saved setup to verify this connection.');
  });
  if(p.ready){
    click('#forget',async()=>{
      if(!confirm('Remove this key and reset the model ID for '+name+'?'))return;
      paint(await api('provider',{name,forget:true}));enginePanel();notify(name+' removed.');
    });
    click('#testKey',async e=>{
      const el=e.currentTarget;el.disabled=true;el.textContent='Testing…';
      try{await api('test',{name});if(el.isConnected)notify('Connection verified. '+name+' replied.')}
      finally{el.disabled=false;el.textContent='Test saved setup'}
    });
  }
}
function voicePanel(){
  const p=data.prefs;
  const engines=['Browser',...Object.keys(data.providers).filter(n=>data.providers[n].ready&&data.providers[n].audio)];
  const voices=()=>window.speechSynthesis?.getVoices()||[];
  const replyStyles={auto:'Match my message',hinglish:'Hinglish (Roman Hindi)',hindi:'Hindi (Devanagari)','indian-english':'Indian English'};
  openPanel('voice','Indian Voice Studio',
    '<div class="sectionLabel">Input</div><label for="engine">Speech recognition</label>'+
    '<select id="engine">'+engines.map(n=>option(n,n==='Browser'?'Browser speech':n==='Groq'?'Groq Whisper':n+' audio',p.speech)).join('')+'</select>'+
    '<p class="help">Browser speech may use an online service. The chosen speech service receives audio when you explicitly record; the active chat provider can receive its transcript.</p>'+
    '<label for="lang">Input language / accent</label><select id="lang">'+Object.entries(languages).map(([value,l])=>option(value,l,p.language)).join('')+'</select>'+
    '<div class="sectionLabel">Output</div>'+check('talk','Read replies to voice commands aloud',p.speak)+
    '<label for="voiceEnglish">Indian English voice</label><select id="voiceEnglish"></select>'+
    '<label for="voiceHindi">Hindi (India) voice</label><select id="voiceHindi"></select>'+
    '<p id="voiceAvailability" class="help" aria-live="polite"></p>'+
    check('onlineVoice','Allow online device speech voices',p.onlineVoice===true)+
    '<p class="help">With this off, only local device voices are used. Install a compatible system voice if unavailable. Available names and accents depend on your Windows/browser speech engine; no voice gender is assumed.</p>'+
    '<label for="voiceTone">Speaking tone</label><select id="voiceTone">'+Object.entries(JARVIS_TONES).map(([v,t])=>option(v,t.title,p.voiceTone||'natural')).join('')+'</select>'+
    '<label for="rate">Base speed <span id="speed">'+p.rate.toFixed(2)+'×</span></label><input id="rate" type="range" min=".65" max="1.45" step=".05" value="'+p.rate+'">'+
    '<label for="replyStyle">Cloud assistant reply language</label><select id="replyStyle">'+Object.entries(replyStyles).map(([v,l])=>option(v,l,p.replyStyle||'auto')).join('')+'</select>'+
    '<p class="help">This controls AI conversational replies. Local command summaries continue to use existing templates. Voice selection adapts to Latin/Hindi text.</p>'+
    '<div class="actions voiceSamples"><button class="outline" id="sampleEnglish">English sample</button><button class="outline" id="sampleHindi">Hindi sample</button><button class="outline" id="sampleStop">Stop sample</button><button id="saveVoice" class="primary">Save voice</button></div>');
  let selectedEnglish=p.voiceEnglish||p.voice||'',selectedHindi=p.voiceHindi||p.voice||'';
  let firstFill=true;
  function fill(){
    const english=$('#voiceEnglish'),hindi=$('#voiceHindi');if(!english||!hindi)return;
    if(!firstFill){selectedEnglish=english.value;selectedHindi=hindi.value}
    firstFill=false;
    const allow=$('#onlineVoice').checked===true;
    const list=voices().filter(v=>v.localService||allow);
    function items(primary){return list.filter(v=>v.lang.toLowerCase().startsWith(primary)).sort((a,b)=>((b.lang.toLowerCase()===primary+'-in')-(a.lang.toLowerCase()===primary+'-in'))||a.name.localeCompare(b.name))}
    const en=items('en'),hi=items('hi');
    const label=v=>v.name+' · '+v.lang+(v.localService?' · Local':' · Online');
    english.innerHTML=option('','Automatic compatible English voice','')+en.map(v=>option(v.voiceURI,label(v),selectedEnglish)).join('');
    hindi.innerHTML=option('','Automatic compatible Hindi voice','')+hi.map(v=>option(v.voiceURI,label(v),selectedHindi)).join('');
    $('#voiceAvailability').textContent='Permitted installed voices: '+en.length+' English · '+hi.length+' Hindi. '+(!hi.length?'No Hindi voice is available with current privacy settings.':'India-language matches are preferred.');
  }
  fill();window.speechSynthesis?.addEventListener('voiceschanged',fill,{once:true});
  $('#onlineVoice').onchange=fill;
  $('#rate').oninput=()=>$('#speed').textContent=Number($('#rate').value).toFixed(2)+'×';
  function profile(){
    return {...p,language:$('#lang').value,voice:'',voiceEnglish:$('#voiceEnglish').value,voiceHindi:$('#voiceHindi').value,voiceTone:$('#voiceTone').value,rate:Number($('#rate').value),onlineVoice:$('#onlineVoice').checked===true};
  }
  click('#sampleEnglish',()=>voice.speak('Hello, I am Jarvis. Namaste! Ready when you are.',true,{...profile(),language:'en-IN'}));
  click('#sampleHindi',()=>voice.speak('नमस्ते सत्यं, मैं जार्विस हूँ। बताइए, आज मैं आपकी क्या मदद करूँ?',true,{...profile(),language:'hi-IN'}));
  click('#sampleStop',()=>voice.silence());
  click('#saveVoice',async()=>{
    const v=profile();voice.stop();
    await savePrefs({language:v.language,speech:$('#engine').value,speak:$('#talk').checked,voice:'',voiceEnglish:v.voiceEnglish,voiceHindi:v.voiceHindi,voiceTone:v.voiceTone,rate:v.rate,onlineVoice:v.onlineVoice,replyStyle:$('#replyStyle').value});
    closePanel();notify('Indian voice settings saved.');
  });
}
function micPanel(wake){
  const engine=data.prefs.speech;
  const text=wake?'Browser speech will listen for “Hey Jarvis” while this window is active. The browser may send microphone audio to its speech service, including before the wake phrase. Turn it off anytime from the bottom bar.':
    (engine==='Browser'?'Your browser may send audio to its speech service. Speak one command after allowing microphone access. If unavailable, use Win + H in the text box.':
    'Record for up to 30 seconds. Stop to send audio to '+engine+' for transcription. Press Esc before sending to discard the recording.');
  openPanel(wake?'wake':'mic',wake?'Enable “Hey Jarvis”?':'Voice input',
    '<div class="info">'+text+'</div><p class="blurb">The transcript is submitted as a command. Open-ended questions go to '+esc(data.prefs.active==='Local'?'the local command parser':data.prefs.active)+'. PC actions still need your approval.</p>'+
    '<div class="actions"><button class="outline" data-panel="voice">Voice settings</button><button id="allowMic" class="primary">'+icon('mic')+(wake?'Enable':'Start listening')+'</button></div>');
  click('#allowMic',()=>{
    closePanel();
    if(wake)voice.setWake(true);else{sessionStorage.setItem('mic-'+engine,'yes');voice.toggle()}
  });
}
function historyPanel(){
  const html=data.history.map((x,i)=>'<div class="card"><div class="split"><span class="badge">'+esc(x.source)+'</span><small>'+when(x.ts)+'</small></div>'+
   '<p class="itemBody" style="margin:10px 0"><b>'+esc(x.question)+'</b></p><div class="itemBody blurb">'+esc(x.answer)+'</div>'+
   (x.source==='Action'?'':'<div class="actions"><button class="small" data-reuse="'+i+'">'+icon('refresh')+'Reuse prompt</button></div>')+'</div>').join('');
  openPanel('history','Activity','<div class="split"><small>Last 50 entries · Stored on this PC</small>'+
    (html?'<button class="quiet danger" id="clearLog">Clear activity</button>':'')+'</div>'+
    (html||empty('history','Your conversations and action results will appear here.')));
  $$('[data-reuse]').forEach(el=>el.onclick=()=>{
    const s=data.history[Number(el.dataset.reuse)].question.replace(/^\[(Photo|Text file)\] /,'');
    closePanel();setQuery(s);
  });
  if(html)click('#clearLog',async()=>{
    if(activePlan||busy)throw Error('Finish the current request first.');
    if(!confirm('Clear all saved activity and this conversation? Your memory, tasks, notes and timers will stay.'))return;
    paint(await api('clear'));feed.replaceChildren();home();historyPanel();
  });
}
function recordsPanel(kind,opts={}){
  const items=data.records.filter(x=>x.kind===kind);
  const info={
    memory:['Memory','Save a fact or preference','I prefer explanations in Hinglish','Save memory','memory',500],
    todo:['Tasks','Add a task','Review the next project','Add task','checklist',240],
    note:['Notes','New text note','Write something…','Save note','note',8000],
    timer:['Focus timer','Minutes','25','Start timer','timer',1440]
  }[kind];
  const timer=kind==='timer';
  let form=timer?'<div class="providers">'+[5,15,25,45,60].map(m=>'<button data-min="'+m+'">'+m+' min</button>').join('')+'</div>':'';
  form+='<label for="recordValue">'+info[1]+'</label>';
  form+=timer?'<input type="number" min="0.1" max="1440" step=".1" value="25" id="recordValue">':
    '<textarea id="recordValue" placeholder="'+info[2]+'" maxlength="'+info[5]+'">'+esc(opts.draft||'')+'</textarea>';
  form+='<div class="actions"><button id="addEntry" class="primary">'+icon('plus')+info[3]+'</button></div>';
  if(kind==='todo')form=linkRow('bolt','Routines',data.routines.length+' saved · Review and run a sequence','routines')+form;
  if(kind==='note')form+='<p class="help">Each note creates a new .txt file in <span class="wrap">'+esc(data.directory)+'</span>. Removing the entry leaves the file in place.</p>'+(data.windows?'<button class="small" id="openFolder">'+icon('folder')+'Open notes folder</button>':'');
  if(kind==='memory')form+='<p class="help">'+(data.prefs.share?'Your latest 15 memories are included in cloud questions.':'Saved locally. Cloud memory sharing is off.')+' Remove related entries in Activity separately.</p>';
  if(timer)form+='<p class="help">Keep Jarvis open for alerts. The timer keeps its end time after a restart.</p>';
  const entries=items.map(x=>'<div class="listRow">'+
    (kind==='todo'?'<input aria-label="Toggle task" type="checkbox" data-toggle="'+x.id+'" '+(x.done?'checked':'')+'>':'')+
    '<div>'+(timer?'<b class="timerRead" id="remaining-'+x.id+'"></b>':'<div class="itemBody '+(x.done?'strike':'')+'">'+esc(x.body)+'</div>')+
    '<small>'+(timer?esc(duration(Number(x.body)))+' · ':'')+when(x.ts)+(x.file?' · '+esc(x.file):'')+'</small></div>'+
    '<button class="icon" aria-label="Remove '+kind+'" data-remove="'+x.id+'">'+icon(timer?'x':'trash')+'</button></div>').join('');
  openPanel(kind,info[0],form+'<div class="sectionLabel">Saved · '+items.length+'</div>'+(entries||empty(info[4],'Nothing saved here yet.')));
  $$('[data-min]').forEach(el=>el.onclick=()=>$('#recordValue').value=el.dataset.min);
  async function record(params){paint(await api('record',params));recordsPanel(kind)}
  click('#addEntry',async e=>{
    const node=e.currentTarget;node.disabled=true;
    try{
      let value=$('#recordValue').value.trim();if(timer)value=String(Math.round(Number(value)*60));
      if(!value)throw Error('Enter some text first.');
      await record({op:'add',kind,value});
      if(timer){closePanel();notify('Started a '+duration(Number(value))+' timer.')}
    }finally{node.disabled=false}
  });
  $$('[data-toggle]').forEach(el=>el.onchange=guard(()=>record({op:'toggle',id:Number(el.dataset.toggle)})));
  $$('[data-remove]').forEach(el=>el.onclick=guard(async()=>{
    if(!confirm(timer?'Remove this timer?':kind==='note'?'Remove the entry? The text file stays in the notes folder.':'Remove this saved item?'))return;
    await record({op:'remove',id:Number(el.dataset.remove)});
  }));
  if($('#openFolder'))click('#openFolder',()=>api('record',{op:'folder'}));
  tickTimers();
}
function jpeg(source,w,h){
  if(!w||!h)throw Error('Wait for a valid image.');
  const scale=Math.min(1,1280/Math.max(w,h)),c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
  const cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height);
  cx.drawImage(source,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',.85).split(',')[1];
}
async function cameraPanel(){
  const provider=data.prefs.active,capable=data.providers[provider]?.vision;
  openPanel('camera','Camera vision',
    '<p class="blurb">Preview stays on your device. Capture one frame, review it, then choose whether to send it to an AI provider.</p>'+
    '<video class="preview" autoplay muted playsinline></video><img hidden class="preview" alt="Captured frame" id="still">'+
    '<div class="actions"><button class="outline" id="choose">Choose photo</button>'+
    '<button class="primary" id="capture" disabled>'+icon('camera')+'Capture</button></div>'+
    (capable?'<p class="help">Using '+esc(provider)+' · '+esc(data.providers[provider].model)+'</p>':
     '<div class="info">Connect Gemini, OpenAI or a vision-capable Groq model to analyse photos.</div><button class="outline" data-panel="engine">AI providers</button>'));
  const video=body.querySelector('video');
  click('#choose',()=>{closePanel();$('#picker').click()});
  click('#capture',()=>{
    if(photo){
      if(!capable){enginePanel();return}
      const image=photo;closePanel();attach({image,name:'Camera frame',provider});
      if(!input.value)setQuery('What do you see in this photo?');
      return;
    }
    photo=jpeg(video,video.videoWidth,video.videoHeight);
    stream?.getTracks().forEach(t=>t.stop());stream=null;
    video.hidden=true;video.srcObject=null;
    $('#still').src='data:image/jpeg;base64,'+photo;$('#still').hidden=false;
    $('#capture').textContent=capable?'Attach frame':'Connect AI';
    $('#choose').textContent='Retake';$('#choose').onclick=guard(cameraPanel);
  });
  try{
    const handle=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:960},facingMode:'user'},audio:false});
    if(!video.isConnected||!dialog.open){handle.getTracks().forEach(t=>t.stop());return}
    stream=handle;
    video.onloadedmetadata=()=>{if(video.isConnected)$('#capture').disabled=false};
    video.srcObject=handle;await video.play();
  }catch{
    if(video.isConnected){
      cleanupCamera();video.hidden=true;$('#capture').hidden=true;
      notify('Camera unavailable. Check camera permission or select an image from your PC.',true);
    }
  }
}
async function chooseFile(file){
  if(!file)return;
  const provider=data.prefs.active;
  if(provider==='Local'){enginePanel();notify('Connect a provider first, then choose the file again.');return}
  if(['image/jpeg','image/webp','image/png'].includes(file.type)){
    if(!data.providers[provider].vision)throw Error('Choose a vision provider before attaching an image.');
    if(file.size>12*1024*1024)throw Error('Select a photo smaller than 12 MB.');
    const bitmap=await createImageBitmap(file);
    try{attach({name:file.name,image:jpeg(bitmap,bitmap.width,bitmap.height),provider})}
    finally{bitmap.close()}
  }else{
    if(file.size>128000||!/\.(txt|md|csv|java|py|html|css|js|json|xml|log)$/i.test(file.name))throw Error('Choose a JPEG, PNG, WebP or small plain text or code file.');
    const document=await file.text();
    if(!document.trim()||document.includes('\0')||document.length>32000)throw Error('Choose a non-empty plain text file with up to 32,000 characters.');
    attach({name:file.name,document,provider});
  }
  notify('Review the attachment and remove private information before pressing Send.');
}
function examplesPanel(){
  const examples=[
    ['chip','System status'],['timer','Start a 25 minute timer'],['cube','GitHub kholo aur Notepad kholo'],
    ['memory','Yaad rakho ki mujhe Hinglish pasand hai'],['history','Show my memories'],
    ['note','Note: Today I built my first desktop assistant.'],['checklist','Todo: Practise spoken English'],
    ['keyboard','Calculate 1250 * 3 + 250'],['globe','YouTube search Python tutorials in Hindi'],
    ['wave','Start focus mode'],['cube','Help']];
  openPanel('examples','Try a command','<p class="blurb">Select a command to put it in the message box. Edit it before sending.</p>'+
    examples.map(([key,q],i)=>'<button class="listRow" data-eg="'+i+'">'+icon(key)+'<span>'+esc(q)+'</span>'+icon('chevron')+'</button>').join(''));
  $$('[data-eg]').forEach(el=>el.onclick=()=>{closePanel();setQuery(examples[Number(el.dataset.eg)][1])});
}
function showPanel(name,opts={}){
  if(!data||sessionClosed)return;
  if(['note','timer','todo','memory'].includes(name))return recordsPanel(name,opts);
  if(name==='history')return refresh().then(historyPanel);
  return ({engine:enginePanel,settings:settingsPanel,voice:voicePanel,camera:cameraPanel,
           examples:examplesPanel,compare:comparePanel,routines:routinesPanel,level4:level4Panel,knowledge:knowledgePanel,workflows:workflowPanel,mic:()=>micPanel(false),wake:()=>micPanel(true)})[name]?.();
}
document.addEventListener('click',guard(async e=>{
  const el=e.target.closest('button');
  if(!el||!data)return;
  if(el.dataset.panel)return showPanel(el.dataset.panel);
  if(el.dataset.go==='home'){if(el.closest('nav')&&!inChat&&feed.childElementCount)showChat();else home()}
  if(el.dataset.go==='camera')return cameraPanel();
}));
click('#closePanel',closePanel);
dialog.addEventListener('cancel',e=>{e.preventDefault();closePanel()});
dialog.addEventListener('click',e=>{
  if(e.target===dialog){
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closePanel();
  }
});
click('#attach',()=>$('#picker').click());
$('#picker').onchange=guard(async e=>{
  const file=e.target.files?.[0];e.target.value='';await chooseFile(file);
});
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
document.addEventListener('drop',guard(async e=>{
  e.preventDefault();if(data&&!dialog.open&&e.dataTransfer.files.length)await chooseFile(e.dataTransfer.files[0]);
}));
click('#examples',examplesPanel);
click('#send',()=>ask(input.value));
click('#mic',beginVoice);click('#voiceHint',beginVoice);
click('#stop',stop);
click('#wake',()=>voice.awake?voice.setWake(false):micPanel(true));
click('#sound',async()=>{
  if(voice.speaking)voice.silence();
  await savePrefs({speak:!data.prefs.speak});notify('Spoken replies '+(data.prefs.speak?'on.':'off.'));
});
click('#newChat',async()=>{
  if(activePlan||busy)throw Error('Finish this request before starting a new chat.');
  await api('new');voice.silence();feed.replaceChildren();dropAttachment();setQuery('');home();
  notify('Started a new conversation. Earlier chats are in Activity.');
});
input.addEventListener('input',()=>{
  if(input.value&&voice.listening())voice.haltMic();
  updateControls();voice.queueWake();
});
input.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();ask(input.value)}
});
document.addEventListener('keydown',e=>{
  if(dialog.open||!data||e.repeat)return;
  if(e.code==='Space'&&e.ctrlKey){e.preventDefault();if(voice.listening())stop();else beginVoice()}
  if(e.key==='Escape'){if(busy)controller?.abort();voice.stop();if(attachment)dropAttachment()}
});
window.addEventListener('pagehide',()=>{
  cleanupCamera();voice.stop();
  if(!sessionClosed)api('leave',{page},{keepalive:true}).catch(()=>{});
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&tab==='camera')closePanel();
  if(!document.hidden&&!sessionClosed){stats();updateTime(true)}
});
async function boot(){
  try{
    await refresh();updateControls();stats();
    setInterval(updateTime,1000);setInterval(()=>{if(!document.hidden)stats()},3600);
    setInterval(()=>{if(document.hidden)stats()},35000);
    setInterval(()=>{if(activePlan?.job.state==='pending')guard(()=>operate('poll',activePlan.host,activePlan.job))()},8000);
  }catch(e){$('#online').textContent='Offline';$('#greeting').textContent='Reopen Jarvis from the launcher.';notify(e.message,true)}
}
boot();

function saveRoutine(job){
  openPanel('saveRoutine','Save routine','<p class="blurb">Save these '+job.steps.length+' steps with their exact values on this PC. Each run still needs your approval.</p>'+
    '<label for="routineName">Routine name</label><input id="routineName" maxlength="36" placeholder="Study time">'+
    '<p class="help">Try saying “Run routine study time”. You can also access routines from Tasks.</p>'+
    '<div class="actions"><button class="primary" id="saveRoutine">Save routine</button></div>');
  click('#saveRoutine',async()=>{
    paint(await api('routine',{op:'save',job:job.id,name:$('#routineName').value}));
    closePanel();notify('Routine saved under Tasks.');
  });
}
function routinesPanel(){
  let rows=data.routines.map(r=>'<div class="listRow"><div><b>'+esc(r.name)+'</b><small>'+r.count+' steps</small></div>'+
    '<button class="small" data-remove-routine="'+r.id+'" aria-label="Remove routine">'+icon('trash')+'</button>'+
    '<button class="outline" data-run="'+esc(r.name)+'">Review</button></div>').join('');
  openPanel('routines','Routines','<p class="blurb">Start an approved sequence again. Review the steps each time before they run.</p>'+
    '<div class="sectionLabel">Built-in</div><div class="listRow"><div><b>Focus mode</b><small>Open Notepad and start a 25 minute timer</small></div>'+
    '<button class="outline" data-run="">Review</button></div><div class="sectionLabel">Your routines</div>'+
    (rows||empty('bolt','Choose “Save routine” on a completed plan to add it here.')));
  $$('[data-run]').forEach(el=>el.onclick=guard(()=>{
    if(activePlan||busy||attachment||input.value.trim())throw Error('Finish the current draft or plan first.');
    closePanel();return ask(el.dataset.run?'Run routine '+el.dataset.run:'Start focus mode');
  }));
  $$('[data-remove-routine]').forEach(el=>el.onclick=guard(async()=>{
    if(!confirm('Remove this routine?'))return;
    paint(await api('routine',{op:'remove',id:Number(el.dataset.removeRoutine)}));routinesPanel();
  }));
}
function comparePanel(){
  const ready=Object.keys(data.providers).filter(k=>data.providers[k].ready);
  if(ready.length<2){
    openPanel('compare','Compare answers','<p class="blurb">Connect two providers to get independent answers to the same text question.</p><button class="outline" data-panel="engine">AI providers</button>');
    return;
  }
  const menu=id=>'<label for="choice'+id+'">Provider '+(id+1)+'</label><select id="choice'+id+'">'+ready.map(n=>option(n,n,ready[id])).join('')+'</select>';
  openPanel('compare','Compare answers','<p class="blurb">Only this question goes to both services. History, memory and attachments are excluded. Both providers may charge for their answer. This mode cannot run tasks.</p>'+
    menu(0)+menu(1)+'<label for="compareText">Question</label><textarea maxlength="6000" id="compareText" placeholder="Explain cloud storage in easy Hinglish.">'+esc(input.value)+'</textarea>'+
    '<div class="actions"><button class="primary" id="compareAsk">Ask both</button></div>');
  click('#compareAsk',async()=>{
    const providers=[$('#choice0').value,$('#choice1').value],query=$('#compareText').value.trim();
    if(!query||providers[0]===providers[1])throw Error('Enter a question and choose two different providers.');
    if(busy||activePlan||attachment)throw Error('Finish the active request or remove the attachment first.');
    closePanel();voice.haltMic();busy=true;showChat();setQuery('');updateControls();
    message('user',query);
    const temp=message('thinking','Comparing two answers',providers.join(' + '));endScroll(temp);
    controller=new AbortController();
    const timer=setTimeout(()=>controller?.abort(),82000);
    try{
      const out=await api('compare',{query,providers},{signal:controller.signal});
      temp.remove();let first;
      for(const result of out.answers){
        const el=message(result.ok?'reply':'error',result.reply,result.source);first??=el;
      }
      feed.scrollTop+=first.getBoundingClientRect().top-feed.getBoundingClientRect().top-15;
    }catch(e){
      temp.remove();notify(e.name==='AbortError'?'Stopped waiting for answers.':e.message,true);
      setQuery(query);
    }finally{clearTimeout(timer);busy=false;controller=null;updateControls();voice.queueWake()}
  });
}
