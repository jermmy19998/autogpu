const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
function page(html,url='https://www.autodl.com/create/pro') {
  const dom = new JSDOM(html,{url,runScripts:'outside-only'});
  dom.window.HTMLElement.prototype.getClientRects = function(){return this.hidden ? [] : [{width:100,height:30}];};
  for (const file of ['rules.js','adapter.js']) dom.window.eval(fs.readFileSync(file,'utf8'));
  return dom;
}
const radio = (text,checked=false) => `<label class="el-radio ${checked?'is-checked':''}"><input type="radio" ${checked?'checked':''}><span>${text}</span></label>`;
test('Pro creation DOM extracts inventory, real current price, count and saved fields', () => {
  const dom = page(`<div class="instance-pro-create"><div class="card pay-type"><div class="label">计费方式:</div>${radio('按量计费',true)}</div><div class="select-server">
    <div class="sub-card"><div class="label">选择地区:</div>${radio('北京B区',true)}${radio('西北B区')}</div>
    <div class="sub-card gpu-type"><div class="label">GPU型号:</div><div class="deploy-gpu-select">${radio('RTX 5090 (2/10)',true)}${radio('RTX 4090 (0/8)')}</div>
    <div class="deploy-machine-type-item"><div>${radio(' ',true)}</div><div>性能型</div><div>16~30</div><div>80~100</div><div><span class="current-price">￥3.03</span><span>￥9.99</span></div></div></div>
    <div class="sub-card"><div class="label">GPU数量:</div>${radio('2',true)}</div></div><input placeholder="镜像" value="PyTorch 2.8"><textarea>python train.py</textarea></div>`);
  const A=dom.window.AutoGPUAdapter,scan=A.scan();
  assert.equal(scan.gpus[0].idle,2); assert.equal(scan.gpus[0].gpu,'RTX 5090');
  assert.equal(scan.specs[0].price,3.03); assert.equal(scan.specs[0].cpu,16);
  assert.equal(scan.config.gpuCount,2); assert.equal(scan.config.payg,true);
  assert.equal(scan.config.entries[0].value,'PyTorch 2.8');
  const before=JSON.stringify(A.config());
  dom.window.document.querySelector('.deploy-gpu-select label').classList.remove('is-checked');
  dom.window.document.querySelector('.deploy-gpu-select input').checked=false;
  assert.equal(JSON.stringify(A.config()),before,'GPU cycling must not alter the fixed configuration fingerprint');
  dom.window.document.querySelector('textarea').value='changed';
  assert.notEqual(JSON.stringify(A.config()),before);
  dom.window.close();
});
test('list scanner identifies stable instance IDs and never chooses destructive controls', () => {
  const dom=page(`<div class="instance-table"><table><tbody><tr><td><div class="region-name">北京B区</div><div>abcd1234-ef56-1234-abcd-123456789abc</div><div>worker</div></td><td><div class="status">已关机</div></td><td>RTX 5090</td><td><button>释放实例</button><button>无卡模式开机</button><button>开机</button></td></tr></tbody></table></div>`,'https://www.autodl.com/console/instance/pro/list');
  const row=dom.window.AutoGPUAdapter.instances()[0];
  assert.equal(row.id,'abcd1234-ef56-1234-abcd-123456789abc');
  assert.equal(row.start.textContent,'开机'); assert.equal(row.running,false);
  dom.window.document.querySelector('.status').textContent='运行中';
  assert.equal(dom.window.AutoGPUAdapter.instances()[0].running,true);
  dom.window.close();
});
test('login and unknown routes cannot be scanned as a valid paid-action page',()=>{
  const dom=page('<button>登录</button>','https://www.autodl.com/login');
  assert.throws(()=>dom.window.AutoGPUAdapter.scan(),/请先打开/);dom.window.close();
});
test('hidden, closing and empty dialogs do not block; nested wrappers are deduplicated',()=>{
  const dom=page(`<div style="display:none"><div class="el-dialog">隐藏弹窗</div></div>
    <div aria-hidden="true"><div role="dialog">隐藏外壳</div></div>
    <div style="opacity:0"><div class="el-message-box">关闭动画</div></div>
    <div class="el-dialog"></div>
    <div role="dialog"><div class="el-message-box">确认开机吗？<button>取消</button><button>确定</button></div></div>`);
  const A=dom.window.AutoGPUAdapter;
  assert.equal(A.dialogs().length,1);
  assert.equal(A.dialogs()[0].className,'el-message-box');
  assert.equal(A.dialogKind(A.dialogs()[0]),'start');
  const panel=A.dialogs()[0];
  panel.textContent='GPU资源不足，请稍后重试';assert.equal(A.dialogKind(panel),'stock');
  panel.textContent='GPU资源不足，请充值';assert.equal(A.dialogKind(panel),'manual');
  panel.textContent='是否释放实例？';assert.equal(A.dialogKind(panel),'manual');
  dom.window.close();
});
test('scan waits for asynchronously mounted list rows on SPA navigation',async()=>{
  const dom=page('<div id="app"></div>','https://www.autodl.com/console/instance/pro/list');
  const pending=dom.window.AutoGPUAdapter.waitForScan(500,10);
  setTimeout(()=>{dom.window.document.getElementById('app').innerHTML='<div class="instance-table"><table><tbody><tr><td><div class="region-name">北京B区</div><div>instance-12345</div></td><td class="status">已关机</td><td><button>开机</button></td></tr></tbody></table></div>';},20);
  const result=await pending;assert.equal(result.instances[0].id,'instance-12345');dom.window.close();
});
test('an unloaded table is not reported as a successful empty scan',async()=>{
  const dom=page('<div class="instance-table"></div>','https://www.autodl.com/console/instance/pro/list');
  await assert.rejects(dom.window.AutoGPUAdapter.waitForScan(20,5),/仍在加载/);
  dom.window.document.querySelector('.instance-table').innerHTML='<div class="el-table__empty-block">暂无数据</div>';
  assert.equal((await dom.window.AutoGPUAdapter.waitForScan(20,5)).instances.length,0);dom.window.close();
});
