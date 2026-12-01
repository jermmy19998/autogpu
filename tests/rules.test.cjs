const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../rules.js');
const rule = { include:'5090,4090',exclude:'4090D',specInclude:'',specExclude:'经济',minCpu:16,minMemory:64,gpuCount:2,interval:15,minutes:60 };
test('exclusions take precedence; empty inclusion accepts other GPUs', () => {
  assert.equal(R.match('RTX 4090D','4090','4090D'),false);
  assert.equal(R.match('RTX 5090','','3090'),true);
  assert.equal(R.match('RTX 4090','5090',''),false);
  assert.equal(R.match('NVIDIA H100','h100，5090',''),true);
});
test('stock, spec and lower-bound resources must meet rules; price is unrestricted', () => {
  const candidate = {gpu:'RTX 5090',spec:'性能型',price:3.03,cpu:16,memory:80,idle:2};
  assert.equal(R.eligible(candidate,rule),true);
  for (const patch of [{idle:1},{cpu:15},{memory:63},{spec:'经济型'},{gpu:'RTX 4090D'}]) assert.equal(R.eligible({...candidate,...patch},rule),false);
  for (const price of [NaN, 0, 1000]) assert.equal(R.eligible({...candidate,price},rule),true);
});
test('one-second polling is valid and invalid bounds fail closed', () => {
  R.validate(rule);
  R.validate({...rule,interval:1});
  for (const patch of [{interval:0},{interval:0.5},{interval:301},{minutes:0},{gpuCount:1.5},{minMemory:NaN}]) assert.throws(()=>R.validate({...rule,...patch}));
});
test('stop modes calculate duration or a future absolute deadline', () => {
  const now = Date.now();
  assert.equal(R.deadline({...rule,stopMode:'duration',minutes:90},now),now+90*60000);
  const timed = {...rule,stopMode:'datetime',stopAt:now+3600000,minutes:NaN};
  R.validate(timed);
  assert.equal(R.deadline(timed,now),timed.stopAt);
  for (const stopAt of [NaN,now-1,0]) assert.throws(()=>R.validate({...timed,stopAt}));
  assert.throws(()=>R.validate({...rule,stopMode:'invalid'}));
});
