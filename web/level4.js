'use strict';
// Local-only Level 4 UI. Reuses L3's authenticated API, task approval and activity.
const L4_TYPES={note:'Create note',todo:'Add task',remember:'Save memory',timer:'Start timer (seconds)'};
let l4Steps=[], l4DueTimer=null;

function level4Panel(){
  openPanel('level4','JARVIS Studio',
    '<p class="blurb">Local tools with portable data formats. Your documents stay on this computer. Workflows always need review before execution.</p>'+
    linkRow('file','Knowledge Base','Import selected documents and search with source citations','knowledge')+
    linkRow('bolt','Workflow Builder','Arrange steps, save, schedule review and run with approval','workflows'));
}
async function knowledgePanel(){
  openPanel('knowledge','Knowledge Base','<p class="blurb">Search excerpts from your own text documents or text-based PDFs. No external AI request is made.</p>'+
    '<label for="kbFile">Import a document</label><input id="kbFile" type="file" accept=".txt,.md,.csv,.pdf">'+
    '<p class="help">Up to 2 MB per file, 30 documents. PDF support requires the optional package. Only select documents you have permission to use. Scanned PDFs are not supported.</p>'+
    '<div class="actions"><button class="outline" id="kbChoose">Choose file</button><button class="primary" id="kbImport">Import selected file</button></div>'+
    '<div id="kbSelected" class="help" aria-live="polite">No file chosen.</div>'+
    '<div class="sectionLabel">Search locally</div><label for="kbQuery">Question or keywords</label><input id="kbQuery" maxlength="300" placeholder="e.g. What is a Python list?">'+
    '<div class="actions"><button class="primary" id="kbSearch">Find source passages</button></div><div id="kbResults" aria-live="polite"></div>'+
    '<div class="sectionLabel">Indexed documents</div><div id="kbDocs"></div>');
  const chosen=$('#kbFile'), status=$('#kbSelected');
  click('#kbChoose',()=>chosen.click());
  chosen.onchange=()=>{status.textContent=chosen.files?.[0]?.name||'No file chosen.'};
  const drawDocs=docs=>{
    if(tab!=='knowledge')return;
    $('#kbDocs').innerHTML=docs.map(d=>'<div class="listRow"><div><b>'+esc(d.name)+'</b><small>'+d.chars.toLocaleString()+' characters'+(d.pages?' · '+d.pages+' PDF pages':'')+'</small></div><button class="outline" data-kb-remove="'+d.id+'">Remove</button></div>').join('')||'<p class="help">No documents indexed yet.</p>';
    $$('[data-kb-remove]').forEach(b=>b.onclick=guard(async()=>{
      if(!confirm('Remove this document from your local search index? The original file is unchanged.'))return;
      const r=await api('knowledge',{op:'remove',id:Number(b.dataset.kbRemove)});
      if(tab==='knowledge'){$('#kbResults').replaceChildren();drawDocs(r.docs);notify('Index entry removed.')}
    }));
  };
  click('#kbImport',async()=>{
    const f=chosen.files?.[0];if(!f)throw Error('Choose a file first.');
    if(f.size>2000000||!f.size)throw Error('Choose a non-empty file up to 2 MB.');
    const btn=$('#kbImport');btn.disabled=true;
    try{
      const content=await new Promise((res,rej)=>{const reader=new FileReader();reader.onload=()=>res(String(reader.result).split(',')[1]);reader.onerror=()=>rej(Error('Could not read this file.'));reader.readAsDataURL(f)});
      const r=await api('knowledge',{op:'import',name:f.name,content});
      if(tab==='knowledge'){chosen.value='';status.textContent='Imported: '+f.name;drawDocs(r.docs);notify('Document indexed locally.')}
    }finally{btn.disabled=false}
  });
  async function search(){
    const q=$('#kbQuery').value.trim();if(!q)throw Error('Enter a question or keywords.');
    const out=await api('knowledge',{op:'search',query:q});
    if(tab!=='knowledge')return;
    const ready=Object.keys(data.providers).filter(k=>data.providers[k].ready);
    $('#kbResults').innerHTML=out.results.length?'<p class="help">Matched local source passages. Read these for an offline answer.</p>'+out.results.map((r,i)=>
      '<article class="l4-result"><b>['+(i+1)+'] '+esc(r.name)+(r.page?' · page '+r.page:'')+' · line '+r.line+'</b><p class="preserve" dir="auto">'+esc(r.text)+'</p></article>').join('')+
      (ready.length?'<label for="kbProvider">Optional cloud answer provider</label><select id="kbProvider">'+ready.map(n=>option(n,n,ready[0])).join('')+'</select><p class="help">The provider receives this question and all exact excerpts shown above, without filenames, history or memories. Requests may use paid quota. Leave this option unused to keep everything local.</p><div class="actions"><button class="outline" id="kbAnswer">Review &amp; send excerpts</button></div><div id="kbAnswerResult" aria-live="polite"></div>':''):
      '<p class="help">No matching passages. Try a different keyword.</p>';
    if(out.results.length&&ready.length)click('#kbAnswer',async()=>{
      const provider=$('#kbProvider').value;
      if($('#kbQuery').value.trim()!==q)throw Error('Question changed. Search again first.');
      if(!confirm('Send this question and the '+out.results.length+' displayed excerpts to '+provider+' for an answer?'))return;
      const resultBox=$('#kbAnswerResult'),button=$('#kbAnswer');button.disabled=true;resultBox.textContent='Waiting for '+provider+'…';
      try{
        const r=await api('knowledge',{op:'answer',query:q,provider,sources:out.results.map(x=>({doc:x.doc,page:x.page,line:x.line,text:x.text}))});
        if(tab==='knowledge'&&resultBox.isConnected){resultBox.textContent=r.source+' answer (check citations against excerpts):\n'+r.answer;resultBox.className='l4-result preserve'}
      }finally{button.disabled=false}
    });
  }
  click('#kbSearch',search);
  $('#kbQuery').onkeydown=guard(e=>{if(e.key==='Enter'){e.preventDefault();return search()}});
  const result=await api('knowledge',{op:'list'});drawDocs(result.docs);
}

const l4Examples=[
  {kind:'todo',value:'Review today’s study notes'},
  {kind:'timer',value:'1500'},
  {kind:'note',value:'After focus time, write three things learned.'}
];
function l4Move(from,to){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=l4Steps.length||to>=l4Steps.length||from===to)return;
  l4Steps.splice(to,0,l4Steps.splice(from,1)[0]);l4DrawSteps();
}
function l4DrawSteps(){
  if(tab!=='workflows')return;
  $('#wfSteps').innerHTML=l4Steps.map((s,i)=>
    '<div class="l4-step" data-wf-index="'+i+'"><div class="split"><button class="outline l4-grip" draggable="true" type="button" data-drag="'+i+'" aria-label="Drag step '+(i+1)+'">⠿ '+(i+1)+'</button>'+
    '<button class="outline" data-up="'+i+'" aria-label="Move step '+(i+1)+' up" '+(i===0?'disabled':'')+'>↑</button>'+
    '<button class="outline" data-down="'+i+'" aria-label="Move step '+(i+1)+' down" '+(i===l4Steps.length-1?'disabled':'')+'>↓</button>'+
    '<button class="outline" data-delete-step="'+i+'" aria-label="Remove step '+(i+1)+'">Remove</button></div>'+
    '<label for="wfType'+i+'">Action '+(i+1)+'</label><select id="wfType'+i+'" data-type="'+i+'">'+Object.entries(L4_TYPES).map(([k,v])=>option(k,v,s.kind)).join('')+'</select>'+
    '<label for="wfVal'+i+'">'+(s.kind==='timer'?'Seconds (5–86400)':'Value')+'</label><textarea id="wfVal'+i+'" rows="2" maxlength="'+({timer:5,note:8000,todo:240,remember:500}[s.kind])+'" data-value="'+i+'" spellcheck="false">'+esc(s.value)+'</textarea></div>').join('')||'<p class="help">Add a step to start.</p>';
  $$('[data-type]').forEach(el=>el.onchange=()=>{l4Steps[Number(el.dataset.type)]={kind:el.value,value:el.value==='timer'?'1500':''};l4DrawSteps()});
  $$('[data-value]').forEach(el=>el.oninput=()=>{l4Steps[Number(el.dataset.value)].value=el.value});
  $$('[data-up]').forEach(el=>el.onclick=()=>l4Move(Number(el.dataset.up),Number(el.dataset.up)-1));
  $$('[data-down]').forEach(el=>el.onclick=()=>l4Move(Number(el.dataset.down),Number(el.dataset.down)+1));
  $$('[data-delete-step]').forEach(el=>el.onclick=()=>{l4Steps.splice(Number(el.dataset.deleteStep),1);l4DrawSteps()});
  $$('[data-drag]').forEach(el=>el.ondragstart=e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',el.dataset.drag)});
  $$('[data-wf-index]').forEach(el=>{
    el.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='move'};
    el.ondrop=e=>{e.preventDefault();const v=e.dataTransfer.getData('text/plain');if(/^\d+$/.test(v))l4Move(Number(v),Number(el.dataset.wfIndex))};
  });
  $('#wfAdd').disabled=l4Steps.length>=8;
}
function l4Date(){const value=$('#wfDue').value;if(!value)return null;const date=new Date(value);if(!Number.isFinite(date.getTime()))throw Error('Choose a valid date and time.');return Math.floor(date.getTime()/1000)}
function l4Ready(){if(activePlan||busy||attachment||input.value.trim())throw Error('Finish the current draft or pending plan first.')}
async function l4Review(id){
  l4Ready();const r=await api('workflow',{op:'review',id});
  if(activePlan||busy||attachment||input.value.trim())throw Error('Finish the current draft or pending plan first.');
  closePanel();showChat();message('user','Review workflow: '+r.name);
  const host=message('reply','Review the exact local steps. Nothing runs without your approval.','Local');
  renderPlan(r.job,host);endScroll(host);
}
function l4Badge(flows){
  const due=flows.filter(f=>f.due!=null&&f.due<=Date.now()/1000).length;
  const badge=$('#studioDue');badge.textContent=String(due);badge.hidden=!due;badge.setAttribute('aria-label',due+' workflows due for review');
}
async function l4Poll(){
  if(sessionClosed)return;
  try{const r=await api('workflow',{op:'list'});l4Badge(r.workflows)}catch{}
}
async function workflowPanel(){
  l4Steps=[];
  openPanel('workflows','Workflow Builder',
    '<p class="blurb">Build a portable sequence of notes, tasks, memories and timers. Drag steps or use ↑/↓. Every run needs approval; a schedule only reminds you to review while JARVIS is open.</p>'+
    '<label for="wfName">Workflow name</label><input id="wfName" maxlength="64" placeholder="Study session">'+
    '<div class="actions"><button class="outline" id="wfExample">Load study example</button><button class="outline" id="wfAdd">+ Add step</button></div>'+
    '<div id="wfSteps"></div><label for="wfDue">Optional review date and time</label><input type="datetime-local" id="wfDue">'+
    '<div class="actions"><button class="primary" id="wfSave">Save workflow</button></div>'+
    '<div class="sectionLabel">Saved workflows</div><div id="wfSaved" aria-live="polite"></div>');
  l4DrawSteps();
  function drawSaved(flows){
    l4Badge(flows);if(tab!=='workflows')return;
    $('#wfSaved').innerHTML=flows.map(f=>'<article class="l4-result"><div class="split"><b>'+esc(f.name)+'</b><small>'+f.steps.length+' steps</small></div>'+
      (f.due!=null?'<p class="help">'+(f.due<=Date.now()/1000?'Due for review · ':'Review scheduled · ')+esc(when(f.due))+'</p>':'')+
      '<div class="actions"><button class="primary" data-wf-review="'+f.id+'">Review</button><button class="outline" data-wf-export="'+f.id+'">Export JSON</button>'+
      (f.due!=null?'<button class="outline" data-wf-clear="'+f.id+'">Dismiss reminder</button>':'')+
      '<button class="outline" data-wf-remove="'+f.id+'">Remove</button></div></article>').join('')||'<p class="help">No workflows saved.</p>';
    $$('[data-wf-review]').forEach(b=>b.onclick=guard(()=>l4Review(Number(b.dataset.wfReview))));
    $$('[data-wf-clear]').forEach(b=>b.onclick=guard(async()=>drawSaved((await api('workflow',{op:'clear_due',id:Number(b.dataset.wfClear)})).workflows)));
    $$('[data-wf-remove]').forEach(b=>b.onclick=guard(async()=>{if(confirm('Remove the saved workflow? Existing notes, tasks, and timers are unchanged.'))drawSaved((await api('workflow',{op:'remove',id:Number(b.dataset.wfRemove)})).workflows)}));
    $$('[data-wf-export]').forEach(b=>b.onclick=guard(()=>{
      const f=flows.find(x=>x.id===Number(b.dataset.wfExport));if(!f)return;
      const content=JSON.stringify({version:f.version,name:f.name,steps:f.steps},null,2);
      const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
      const link=document.createElement('a');link.href=url;link.download='jarvis-workflow.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }));
  }
  click('#wfExample',()=>{$('#wfName').value='Study session';l4Steps=l4Examples.map(s=>({...s}));l4DrawSteps()});
  click('#wfAdd',()=>{if(l4Steps.length<8){l4Steps.push({kind:'todo',value:''});l4DrawSteps()}});
  click('#wfSave',async()=>{
    const name=$('#wfName').value.trim();if(!name||!l4Steps.length)throw Error('Name the workflow and add steps.');
    const r=await api('workflow',{op:'save',workflow:{version:1,name,steps:l4Steps},due:l4Date()});
    if(tab==='workflows'){$('#wfName').value='';$('#wfDue').value='';l4Steps=[];l4DrawSteps();drawSaved(r.workflows);notify('Workflow saved. Review it to run.')}
  });
  const r=await api('workflow',{op:'list'});drawSaved(r.workflows);
}
l4Poll();l4DueTimer=setInterval(l4Poll,15000);
