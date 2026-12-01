const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
test('existing tabs recover a missing content script without reopening the page',async()=>{
  const calls=[];let ready=false;
  const chrome={tabs:{async sendMessage(id,msg){calls.push(msg.type);if(!ready)throw new Error('No receiver');return {ok:true,data:{instances:[]}};}},scripting:{async executeScript(options){calls.push('inject');assert.equal(options.target.tabId,42);ready=true;}}};
  const context={chrome};vm.runInNewContext(fs.readFileSync('page-client.js','utf8'),context);
  assert.equal((await context.AutoGPUPage.request(42,{type:'scan'})).ok,true);
  assert.deepEqual(calls,['ping','inject','scan']);
  await context.AutoGPUPage.request(42,{type:'scan'});
  assert.deepEqual(calls,['ping','inject','scan','ping','scan']);
});
test('a failed start is never replayed by connection recovery',async()=>{
  let starts=0,injections=0;
  const chrome={tabs:{async sendMessage(id,msg){if(msg.type==='ping')return {ok:true};starts++;throw new Error('connection closed');}},scripting:{async executeScript(){injections++;}}};
  const context={chrome};vm.runInNewContext(fs.readFileSync('page-client.js','utf8'),context);
  await assert.rejects(context.AutoGPUPage.request(42,{type:'start'}));
  assert.equal(starts,1);assert.equal(injections,0);
});
