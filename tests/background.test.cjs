const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function setup() {
  const state={};let listener;
  const chrome={sidePanel:{setPanelBehavior(){}},runtime:{onMessage:{addListener(fn){listener=fn;}}},storage:{local:{async get(k){return {[k]:state[k]};},async set(v){Object.assign(state,structuredClone(v));},async remove(k){delete state[k];}}},notifications:{async create(){}},tabs:{onRemoved:{addListener(){}}}};
  vm.runInNewContext(fs.readFileSync('background.js','utf8'),{chrome,Promise,Error,Boolean});
  const send=(msg,tabId)=>new Promise(resolve=>listener(msg,tabId?{tab:{id:tabId}}:{},resolve));
  return {state,send};
}
test('claim serializes concurrent tabs and prevents double ownership',async()=>{
  const {send,state}=setup();
  const responses=await Promise.all([send({type:'claim',task:{id:'one',phase:'watching'}},1),send({type:'claim',task:{id:'two',phase:'watching'}},2)]);
  assert.equal(responses[0].ok,true);assert.equal(responses[1].ok,false);assert.equal(state.autogpuTask.id,'one');
});
test('stopping wins over a late in-flight state update',async()=>{
  const {send,state}=setup();
  await send({type:'claim',task:{id:'one',phase:'watching'}},1);
  state.autogpuTask.active=false;
  await send({type:'saveTask',task:{id:'one',active:true,phase:'submitted'}},1);
  assert.equal(state.autogpuTask.active,false);
  assert.equal((await send({type:'claim',task:{id:'new'}},1)).ok,false);
  assert.equal((await send({type:'release'})).ok,true);
  assert.equal((await send({type:'claim',task:{id:'new'}},1)).ok,true);
});
test('another tab cannot mutate or unlock the owner task',async()=>{
  const {send,state}=setup();await send({type:'claim',task:{id:'one',phase:'watching'}},1);
  assert.equal((await send({type:'saveTask',task:{id:'one',active:false}},2)).ok,false);
  assert.equal((await send({type:'release'})).ok,false);assert.equal(state.autogpuTask.active,true);
});
