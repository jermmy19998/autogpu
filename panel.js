(() => {
  const $ = id => document.getElementById(id);
  const real = Boolean(globalThis.chrome?.runtime?.id);
  let mode = 'instances', scan = null, scanTabId = null, task = null, baseline = null;
  const defaults = ['include','exclude','specInclude','specExclude','minCpu','minMemory','gpuCount','interval','minutes','stopMode','stopAt'];
  function updateStopMode() {
    $('durationField').hidden = $('stopMode').value === 'datetime';
    $('datetimeField').hidden = $('stopMode').value !== 'datetime';
  }
  $('stopMode').onchange = updateStopMode;
  function error(message = '') { $('error').textContent = message; $('error').hidden = !message; }
  async function guarded(fn) { try { error(); await fn(); } catch (e) { error(e.message); } }
  function setMode(next) {
    mode = next;
    document.querySelectorAll('.tab').forEach(el => el.classList.toggle('active', el.dataset.mode === mode));
    $('instancesView').hidden = mode !== 'instances'; $('createView').hidden = mode !== 'create';
    $('selectionTitle').textContent = mode === 'instances' ? '选择你的实例' : '设置抢租条件';
    $('pageHint').textContent = mode === 'instances' ? '只操作你勾选的设备，成功后逐台通知。' : 'GPU 和规格支持关键词；多个关键词用逗号隔开，排除条件优先。';
  }
  function item(tag, cls, value) { const el = document.createElement(tag); if (cls) el.className = cls; if (value != null) el.textContent = value; return el; }
  function renderScan(data) {
    setMode(data.mode); scan = data;
    if (mode === 'instances') {
      $('instanceList').replaceChildren();
      for (const row of data.instances) {
        const label = item('label','instance'), check = item('input'); check.type = 'checkbox'; check.value = row.id;
        const content = item('div','instance-info');
        content.append(item('strong',null,row.gpu || row.name || '容器实例 Pro'), item('p',null,row.id));
        label.append(check,content,item('span','pill',row.status)); $('instanceList').append(label);
      }
      if (!data.instances.length) $('instanceList').append(item('div','empty','当前页未识别到实例。请等待列表加载，确认页面为 Pro 实例列表后重试。'));
    } else {
      $('regionList').replaceChildren();
      for (const region of data.regions) {
        const label = item('label','chip-label'), input = item('input'); input.type = 'checkbox'; input.value = region.label; input.checked = region.selected; input.disabled = !region.enabled;
        label.append(input,document.createTextNode(region.label)); $('regionList').append(label);
      }
      $('gpuList').replaceChildren();
      for (const gpu of data.gpus) {
        const btn = item('button',null,`${gpu.gpu} · ${gpu.idle < 0 ? '?' : gpu.idle} 空闲`);
        btn.title = '点击加入“只抢这些 GPU”';
        btn.onclick = () => { const names = AutoGPURules.terms($('include').value); if (!names.includes(gpu.gpu)) names.push(gpu.gpu); $('include').value = names.join('，'); };
        $('gpuList').append(btn);
      }
      $('gpuCount').value = data.config.gpuCount || 1;
      $('configSummary').textContent = data.config.summary || '已读取配置。请核对网页中的镜像、CUDA 和启动命令。';
    }
    $('pageHint').textContent = `已扫描 · ${new Date(data.at).toLocaleTimeString('zh-CN')} · ${mode === 'instances' ? '当前页 ' + data.instances.length + ' 台实例，基线已保存' : '配置将于启动时再次核对'}`;
  }
  async function activeTab() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (!tab?.url?.startsWith('https://www.autodl.com/')) throw new Error('请切换到 AutoDL 页面后再扫描');
    return tab;
  }
  async function message(tabId, msg) {
    let res;
    try { res = await AutoGPUPage.request(tabId, msg); } catch { throw new Error('无法连接 AutoDL 页面，请确认页面已加载且扩展获准访问此网站'); }
    if (!res?.ok) throw new Error(res?.error || '页面未响应');
    return res.data;
  }
  function rule() {
    const value = Object.fromEntries(defaults.map(id => [id, ['include','exclude','specInclude','specExclude','stopMode','stopAt'].includes(id) ? $(id).value.trim() : Number($(id).value)]));
    value.stopAt = value.stopAt ? new Date(value.stopAt).getTime() : NaN;
    AutoGPURules.validate(value); return value;
  }
  function renderTask(value) {
    task = value;
    const running = Boolean(task?.active);
    $('statusDot').classList.toggle('running', running);
    $('statusTitle').textContent = running ? '正在守候可用算力' : task?.phase === 'complete' ? '任务已完成' : task ? '任务已停止' : '准备就绪';
    $('status').textContent = task?.status || '打开 AutoDL 页面，扫描后开始。';
    $('round').textContent = running ? 'WATCHING' : task?.phase === 'complete' ? 'COMPLETE' : 'STANDBY';
    $('attempts').textContent = task ? String(task.round + 1) : '0';
    $('success').textContent = String(task?.done?.length || (task?.phase === 'complete' && task.mode === 'create' ? 1 : 0));
    $('start').disabled = running || task?.phase === 'submitted'; $('stop').disabled = !running;
    $('lockNotice').hidden = task?.phase !== 'submitted'; $('release').disabled = running;
    $('logs').replaceChildren();
    for (const log of [...(task?.logs || [])].reverse()) {
      const li = item('li'), t = item('time',null,new Date(log.at).toLocaleTimeString('zh-CN',{hour12:false}));
      li.append(t,document.createTextNode(log.text)); $('logs').append(li);
    }
    if (!task?.logs?.length) $('logs').append(item('li',null,'等待启动任务'));
    tick();
  }
  function tick() {
    const seconds = task?.startedAt ? Math.max(0, Math.floor(((task.active ? Date.now() : task.updatedAt || Date.now()) - task.startedAt) / 1000)) : 0;
    $('elapsed').textContent = `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  }
  document.querySelectorAll('.tab').forEach(el => el.onclick = () => setMode(el.dataset.mode));
  $('scan').onclick = () => guarded(async () => {
    if (!real) return renderScan(demoData);
    $('scan').disabled = true;
    $('scan').textContent = '扫描中…';
    try {
    const tab = await activeTab(); const data = await message(tab.id,{type:'scan'});
    scanTabId = tab.id; renderScan(data);
    if (data.mode === 'instances') {
      baseline = { ids:data.instances.map(x => x.id), at:Date.now() };
      await chrome.storage.local.set({ autogpuBaseline: baseline });
    }
    } finally { $('scan').disabled = false; $('scan').textContent = '↻ 扫描当前页面'; }
  });
  $('openList').onclick = () => real && chrome.tabs.create({url:'https://www.autodl.com/console/instance/pro/list'});
  $('openCreate').onclick = () => real && chrome.tabs.create({url:'https://www.autodl.com/create/pro'});
  $('start').onclick = () => guarded(async () => {
    if (!real) throw new Error('这是界面预览，请在 Chrome 加载扩展后运行');
    if (!$('consent').checked) throw new Error('请先勾选自动操作和费用确认');
    if (!scan || scan.mode !== mode) throw new Error('请先扫描对应页面');
    const tab = await activeTab(); if (tab.id !== scanTabId) throw new Error('当前标签页与扫描页不同，请重新扫描');
    const rules = rule();
    const ids = [...document.querySelectorAll('#instanceList input:checked')].map(x => x.value);
    const regions = [...document.querySelectorAll('#regionList input:checked')].map(x => x.value);
    if (mode === 'create' && (!baseline || Date.now() - baseline.at > 600000)) throw new Error('请先扫描实例列表建立基线（10 分钟内有效），再返回创建页扫描');
    const fresh = await message(tab.id, {type:'scan'});
    if (mode === 'create' && JSON.stringify(fresh.config) !== JSON.stringify(scan.config)) throw new Error('网页配置已变化，请重新扫描');
    await chrome.storage.local.set({ autogpuSettings: Object.fromEntries(defaults.map(id => [id,$(id).value])) });
    await message(tab.id,{type:'start',task:{mode,rule:rules,ids,regions,baseline:baseline?.ids}});
  });
  $('stop').onclick = () => guarded(async () => {
    const latest = (await chrome.storage.local.get('autogpuTask')).autogpuTask;
    if (latest) await chrome.storage.local.set({autogpuTask:{...latest,active:false,status:'已手动停止；已提交的请求仍可能完成',updatedAt:Date.now()}});
  });
  $('release').onclick = () => guarded(async () => {
    const response = await chrome.runtime.sendMessage({type:'release'});
    if (!response?.ok) throw new Error(response?.error || '解除锁定失败');
  });
  const demoData = { mode:'instances', at:Date.now(), instances:[
    { id:'a7f8d2c9416b',gpu:'NVIDIA RTX 5090',name:'pytorch-training',status:'已关机' },
    { id:'b9c1e4f7083a',gpu:'NVIDIA RTX 4090',name:'inference-worker',status:'已关机' }
  ] };
  if (real) {
    chrome.storage.local.get(['autogpuTask','autogpuSettings','autogpuBaseline']).then(data => {
      for (const id of defaults) if (data.autogpuSettings?.[id] != null) $(id).value = data.autogpuSettings[id];
      updateStopMode();
      baseline = data.autogpuBaseline; renderTask(data.autogpuTask);
    });
    chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.autogpuTask) renderTask(changes.autogpuTask.newValue); });
    $('instanceList').append(item('div','empty','还没有设备信息\n点击“扫描当前页面”开始'));
  } else {
    renderScan(demoData); $('instanceList').querySelector('input').checked = true;
    $('demo').textContent=' · 界面预览 / 示例设备'; renderTask(null);
  }
  setInterval(tick,1000);
})();
