const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const R = require('../rules.js');
const rules = {include:'5090',exclude:'',specInclude:'',specExclude:'',minCpu:0,minMemory:0,gpuCount:1,interval:1,minutes:60};
function harness(mode, stopAtSubmit=false, popupScenario=null) {
  const state={},clicks=[],notifications=[];let listener,changed;let clock=100000;
  const location={pathname:mode==='create'?'/create/pro':'/console/instance/pro/list'};
  const fixed={gpuCount:1,payg:true,entries:[],selected:[],summary:''};
  let popup=popupScenario==='stale'?{text:'确认开机吗？'}:popupScenario==='unknown'?{text:'账户需要实名认证'}:null;
  const el=name=>({isConnected:true,click(){clicks.push(name);if(name==='cancel')popup=null;if(name==='start')popup={text:'确认开机吗？'};if(name==='confirm'){popup=null;row.running=true;}if(name==='regionA')region='A';if(name==='regionB')region='B';if(name==='submit'){
    assert.equal(state.autogpuTask.phase,'submitted','the fence must be persisted before clicking');
    if(stopAtSubmit){state.autogpuTask.active=false;changed?.({autogpuTask:{newValue:structuredClone(state.autogpuTask)}},'local');}
    location.pathname='/console/instance/pro/list';
  }}});
  let region='A';const gpuEl=el('gpu'),specEl=el('spec'),submit=el('submit'),start=el('start');
  const row={id:'new-instance-123',running:!popupScenario,starting:false,start,summary:'A RTX 5090',gpu:'RTX 5090',status:'运行中'};
  const adapter={scan:()=>({mode,config:fixed,regions:[{label:'A'},{label:'B'}],instances:[row]}),config:()=>fixed,dialogs:()=>popup?[popup]:[],dialogKind:p=>p.text.includes('确认开机吗')?'start':'manual',messages:()=>'',enabled:()=>true,
    regions:()=>['A','B'].map(label=>({label,selected:region===label,enabled:true,el:el('region'+label)})),
    gpus:()=>[{gpu:'RTX 5090',idle:2,enabled:true,selected:true,el:gpuEl}],
    specs:()=>[{spec:'性能型',cpu:16,memory:80,price:3,selected:true,el:specEl}],
    instances:()=>location.pathname.includes('/list')?[row]:[],button:(label)=>label==='创建并开机'?submit:label==='取消'?el('cancel'):label==='确定'?el('confirm'):null,text:x=>x.text||''};
  const chrome={storage:{local:{async get(k){return {[k]:state[k]&&structuredClone(state[k])};}},onChanged:{addListener(fn){changed=fn;}}},runtime:{onMessage:{addListener(fn){listener=fn;}},async sendMessage(msg){
    if(msg.type==='claim')state.autogpuTask=structuredClone(msg.task);
    if(msg.type==='saveTask'){
      if(state.autogpuTask?.id!==msg.task.id)return {ok:false,error:'invalid task'};
      state.autogpuTask={...structuredClone(msg.task),active:state.autogpuTask.active&&msg.task.active};
    }
    if(msg.type==='notify')notifications.push(msg);
    return {ok:true};
  }}};
  class FakeDate extends Date {static now(){return clock;}}
  vm.runInNewContext(fs.readFileSync('content.js','utf8'),{AutoGPUAdapter:adapter,AutoGPURules:R,chrome,location,crypto:{randomUUID:()=> 'task-123'},Date:FakeDate,Math,JSON,Boolean,Number,Array,Error,Promise,setTimeout(fn,ms){clock+=ms;queueMicrotask(fn);}});
  return {state,clicks,notifications,async begin(){
    await Promise.resolve();
    const result=await new Promise(resolve=>listener({type:'start',task:{mode,rule:rules,ids:[row.id],regions:['A'],baseline:[]}}, {}, resolve));
    assert.equal(result.ok,true,result.error);
    for(let i=0;i<150;i++)await Promise.resolve();
    return state.autogpuTask;
  }};
}
test('successful creation submits once and notifies only after running',async()=>{
  const h=harness('create'),task=await h.begin();
  assert.equal(task.phase,'complete');assert.equal(task.active,false);
  assert.equal(h.clicks.filter(x=>x==='submit').length,1);
  assert.equal(h.notifications.filter(x=>x.key==='created').length,1);
});
test('stop during submit preserves the fence and prevents success notification',async()=>{
  const h=harness('create',true),task=await h.begin();
  assert.equal(task.active,false);assert.equal(task.phase,'submitted');
  assert.equal(h.clicks.filter(x=>x==='submit').length,1);
  assert.equal(h.notifications.filter(x=>x.key==='created').length,0);
});
test('an already running selected instance notifies once without any click',async()=>{
  const h=harness('instances'),task=await h.begin();
  assert.equal(task.phase,'complete');assert.equal(h.clicks.length,0);
  assert.equal(h.notifications.filter(x=>x.title==='GPU 已就绪').length,1);
});
test('stale start confirmation is cancelled before starting the selected instance',async()=>{
  const h=harness('instances',false,'stale'),task=await h.begin();
  assert.equal(task.phase,'complete');
  assert.deepEqual(h.clicks,['cancel','start','confirm']);
});
test('unknown account dialogs retain their content and are never clicked',async()=>{
  const h=harness('instances',false,'unknown'),task=await h.begin();
  assert.equal(task.active,false);assert.match(task.status,/账户需要实名认证/);assert.equal(h.clicks.length,0);
});
