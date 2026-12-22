// Optional offline component tests. The included app itself never needs Node.js.
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=path.join(__dirname,'..','web');
const read=name=>fs.readFileSync(path.join(web,name),'utf8');

function harness(){
  const events={},elements=new Map(),timers=[],sent=[];
  class El{
    constructor(){
      this.children=[];this.hidden=false;this.style={};this.classList={add(){},toggle(){}};
      this.value='';this.dataset={};this.scrollHeight=38;this.isConnected=true;this.clientHeight=600;
      this.offsetHeight=50;this.open=false;this.textContent='';this.source='';
    }
    set innerHTML(html){
      this.source=html;
      for(const [,id] of html.matchAll(/ id="([\w-]+)"/g))elements.set('#'+id,new El());
    }
    get innerHTML(){return this.source}
    append(el){this.children.push(el)}
    replaceChildren(){this.children=[]}
    addEventListener(n,cb){this['on'+n]=cb}
    setAttribute(k,v){this[k]=v}
    querySelector(n){return this[n]??=new El()}
    getBoundingClientRect(){return {top:0,width:400,height:400}}
    get childElementCount(){return this.children.length}
    showModal(){this.open=true}
    close(){this.open=false}
    focus(){}
    scrollIntoView(){}
    remove(){this.isConnected=false}
  }
  for(const [,id] of read('index.html').matchAll(/ id="([\w-]+)"/g))elements.set('#'+id,new El());
  const doc={body:new El(),querySelector:s=>elements.get(s)||null,querySelectorAll:()=>[],
             createElement:()=>new El(),addEventListener:(n,f)=>events[n]=f};
  const prefs={active:'Local',speak:true,share:false,name:'Sample',language:'en-IN',motion:true,speech:'Browser',voice:'',rate:1};
  const providers={Gemini:{ready:true,model:'example',audio:true,vision:true},Groq:{ready:true,model:'example',audio:true,vision:true}};
  const data={prefs,providers,records:[],history:[],routines:[]};
  const fetch=async(url,opts)=>{
    sent.push([url,JSON.parse(opts.body)]);
    return {ok:true,json:async()=>url.endsWith('stats')?{cpu:20,disk:60,ram:30}:
      url.endsWith('ask')?{reply:'Hello',source:'Local',job:null}:
      url.endsWith('knowledge')?(JSON.parse(opts.body).op==='search'?{results:[{name:'<doc>',line:2,text:'<source>'}]}:{docs:[]}):
      url.endsWith('workflow')?{workflows:[]}:data};
  };
  const ctx={document:doc,fetch,history:{replaceState(){}},sessionStorage:{getItem(){},setItem(){}},
    crypto:{randomUUID:()=>1},location:{hash:'#testing'},coreOrb:{motion(){},state(){},input(){}},
    window:{addEventListener(){},SpeechRecognition:class{start(){ctx.rec=this}abort(){}}},
    requestAnimationFrame:f=>f(),setInterval(){},setTimeout:f=>timers.push(f),clearTimeout(){},
    matchMedia:()=>({matches:false}),AbortController,console};
  vm.createContext(ctx);
  const run=script=>vm.runInContext(script,ctx);
  ['icons.js','voice.js','app.js','level4.js'].forEach(name=>run(read(name)));
  return {ctx,run,els:elements,sent,timers};
}
const tick=()=>new Promise(r=>setImmediate(r));

test('Boot, local command and safe text formatting',async()=>{
  const h=harness();await tick();
  assert.equal(h.els.get('#online').textContent,'System online');
  assert.match(h.els.get('#greeting').innerHTML,/Sample/);
  assert.equal(h.els.get('#vcpu').textContent,'20%');
  assert.equal(h.run("formatText('<b>untrusted</b>')"),'&lt;b&gt;untrusted&lt;/b&gt;');
  await h.run("ask('hello')");
  assert.equal(h.els.get('#conversation').hidden,false);
  assert.equal(h.sent.at(-1)[1].query,'hello');
  assert.equal(h.run('busy'),false);
});
test('Settings and feature dialogs can initialise from stored state',async()=>{
  const h=harness();await tick();
  for(const action of ['settingsPanel()','enginePanel()',"providerPanel('Gemini')",'voicePanel()',
    "recordsPanel('timer')","recordsPanel('todo')","recordsPanel('note')","recordsPanel('memory')",
    'routinesPanel()','comparePanel()','examplesPanel()','historyPanel()','micPanel(false)','micPanel(true)']){
    h.run(action);assert.ok(h.els.get('#panel').open,action);
    h.run('closePanel()');
  }
});
test('Voice command sends only final transcript',async()=>{
  const h=harness();await tick();
  h.run('voice.toggle()');
  const results=[[{transcript:'Hello Jarvis'}]];
  h.ctx.rec.onresult({results});
  assert.ok(!h.sent.some(([url])=>url==='/api/ask'));
  results[0].isFinal=true;h.ctx.rec.onresult({results});h.ctx.rec.onend();
  await tick();
  assert.equal(h.sent.find(([url])=>url==='/api/ask')[1].query,'Hello Jarvis');
});
test('Wake word ignores other phrases',async()=>{
  const h=harness();await tick();
  h.run('voice.setWake(true)');h.timers.shift()();
  function speak(phrase){
    const results=[[{transcript:phrase}]];results[0].isFinal=true;
    h.ctx.rec.onresult({results});h.ctx.rec.onend();
  }
  speak('Open Notepad');await tick();
  assert.ok(!h.sent.some(([url])=>url==='/api/ask'));
  h.timers.shift()();speak('Hey Jarvis, open Notepad');await tick();
  assert.equal(h.sent.find(([url])=>url==='/api/ask')[1].query,'open Notepad');
});
test('Plan starts pending and escapes untrusted values',async()=>{
  const h=harness();await tick();
  h.run("renderPlan({id:'p',state:'pending',steps:[{kind:'note',label:'New note',value:'<tag>',status:'waiting'}]},document.body)");
  assert.equal(h.run('activePlan.job.state'),'pending');
  const card=h.ctx.document.body.querySelector('.plan');
  assert.match(card.innerHTML,/&lt;tag&gt;/);
  assert.ok(!h.sent.some(([url])=>url==='/api/job'));
});

test('Studio local search escapes source excerpts and workflow builder reorders saved steps',async()=>{
  const h=harness();await tick();
  h.run('level4Panel()');
  assert.match(h.els.get('#panelBody').innerHTML,/Knowledge Base/);
  await h.run('knowledgePanel()');
  h.els.get('#kbQuery').value='study';
  await h.els.get('#kbSearch').onclick();
  assert.match(h.els.get('#kbResults').innerHTML,/&lt;source&gt;/);
  assert.doesNotMatch(h.els.get('#kbResults').innerHTML,/<source>/);
  await h.run('workflowPanel()');
  h.els.get('#wfExample').onclick();
  h.run('l4Move(0,2)');
  assert.equal(h.run('l4Steps[0].kind'),'timer');
  await h.els.get('#wfSave').onclick();
  const save=h.sent.find(([url,p])=>url==='/api/workflow'&&p.op==='save');
  assert.equal(save[1].workflow.steps[0].kind,'timer');
  assert.ok(!h.sent.some(([url])=>url==='/api/job'));
});

test('Indian voice selection is language-matched and excludes online voices by default',()=>{
  const h=harness();
  const r=h.run(`(()=>{
    const voices=[{name:'English US',voiceURI:'enUS',lang:'en-US',localService:true},{name:'Hindi online',voiceURI:'hiOnline',lang:'hi-IN',localService:false},{name:'English India',voiceURI:'enIN',lang:'en-IN',localService:true},{name:'Hindi India',voiceURI:'hiIN',lang:'hi-IN',localService:true}];
    return [
      selectSpeechVoice(voices,'en-IN',{voiceHindi:'hiIN'}).voiceURI,
      selectSpeechVoice(voices,'hi-IN',{voiceHindi:'hiOnline'}).voiceURI,
      selectSpeechVoice(voices,'hi-IN',{voiceHindi:'hiOnline',onlineVoice:true}).voiceURI,
      selectSpeechVoice([voices[1]],'hi-IN',{}),
      spokenLanguage('नमस्ते','en-IN'),spokenLanguage('Namaste','hi-IN'),
      speechProsody({rate:1,voiceTone:'calm'}).rate
    ]
  })()`);
  assert.deepEqual(Array.from(r),['enIN','hiIN','hiOnline',null,'hi-IN','en-IN',.9]);
});
