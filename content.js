(() => {
  if (globalThis.__autoGPUContentReady) return;
  globalThis.__autoGPUContentReady = true;
  const A = AutoGPUAdapter, R = AutoGPURules, KEY = 'autogpuTask';
  let busy = false, cancelled = false, task = null;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, task?.deadline ? Math.max(0, Math.min(ms, task.deadline - Date.now())) : ms));
  const send = async data => {
    const response = await chrome.runtime.sendMessage(data);
    if (!response?.ok) throw new Error(response?.error || '扩展后台无响应');
  };
  async function checkpoint() {
    const stored = (await chrome.storage.local.get(KEY))[KEY];
    if (cancelled || !stored?.active || stored.id !== task.id) throw new Error('任务已停止');
    if (Date.now() >= task.deadline) throw new Error('已达到运行时间上限');
  }
  async function save(status, extra = {}) {
    Object.assign(task, extra, { status, updatedAt: Date.now() });
    task.logs = [...(task.logs || []), { at: Date.now(), text: status }].slice(-80);
    await send({ type: 'saveTask', task });
  }
  async function notify(key, title, text) { await send({ type: 'notify', id: task.id, key, title, text }); }
  async function click(el) {
    await checkpoint();
    if (!el || !A.enabled(el) || !el.isConnected) throw new Error('目标控件不可用，已停止以免误操作');
    el.click();
    await sleep(900);
    await checkpoint();
  }
  function blocker() {
    if (/验证码|安全验证|人机验证/.test(A.dialogs().map(A.text).join(' '))) throw new Error('需要手动完成网站验证，任务已暂停');
    if (location.pathname.includes('login')) throw new Error('登录已失效，请重新登录');
  }
  function dialogError(prefix, dialog) {
    return new Error(`${prefix}：${A.text(dialog).slice(0, 180) || '无法读取弹窗内容'}`);
  }
  async function clearInstanceDialogs() {
    // Allow closing transitions to finish before deciding a modal is blocking.
    if (A.dialogs().length) await sleep(350);
    for (let count = 0; count < 3; count++) {
      await checkpoint(); blocker();
      const dialog = A.dialogs()[0];
      if (!dialog) return;
      const kind = A.dialogKind(dialog);
      // An old confirmation may belong to another instance. Cancel it, then open
      // a fresh confirmation from the selected row so ownership is unambiguous.
      const close = kind === 'start' ? A.button('取消', dialog) : kind === 'stock' ?
        A.button('确定', dialog) || A.button('我知道了', dialog) || A.button('知道了', dialog) || A.button('关闭', dialog) : null;
      if (!close) throw dialogError('需要手动处理的网站弹窗', dialog);
      await save(kind === 'start' ? '已取消遗留开机确认，将重新操作选中实例' : `库存不足，关闭提示后继续等待 · ${A.text(dialog).slice(0, 120)}`);
      await click(close);
    }
    if (A.dialogs().length) throw dialogError('网站弹窗未关闭', A.dialogs()[0]);
  }
  function assertConfig() {
    const current = A.config();
    if (!current.payg) throw new Error('当前仅支持按量计费，请在网页选择按量计费');
    if (JSON.stringify(current) !== JSON.stringify(task.config)) throw new Error('网页镜像、数量或其他固定配置已改变，请重新扫描后启动');
    if (current.gpuCount !== task.rule.gpuCount) throw new Error('网页 GPU 数量与抢卡规则不一致');
  }
  async function startInstances() {
    const rows = A.instances();
    for (const id of task.ids) {
      await checkpoint(); blocker();
      const row = rows.find(x => x.id === id);
      if (!row) throw new Error(`页面未找到实例 ${id}，请保持该实例在当前列表页`);
      if ((task.done || []).includes(id)) continue;
      if (row.running) {
        task.done = [...(task.done || []), id];
        await save(`开机成功 · ${id}`);
        await notify(id, 'GPU 已就绪', `实例 ${id} 已进入运行中状态`);
        continue;
      }
      if (row.starting) { await save(`等待实例进入运行中 · ${id}`); continue; }
      if (!row.start) { await save(`实例暂不可开机 · ${id}`); continue; }
      await clearInstanceDialogs();
      await save(`尝试开机 · ${id}`);
      await click(row.start);
      const dialog = A.dialogs().find(el => A.dialogKind(el) === 'start');
      if (dialog) {
        const confirm = A.button('确定', dialog) || A.button('确认', dialog);
        if (!confirm) throw new Error('开机确认按钮无法识别');
        await click(confirm);
      } else if (A.dialogs().length) await clearInstanceDialogs();
      await sleep(1500);
      blocker();
      await clearInstanceDialogs();
      const msg = A.messages();
      if (/余额不足|充值|违规|异常|限流|频繁/.test(msg)) throw new Error(msg);
      if (msg) await save(`网站反馈 · ${msg}`);
    }
    if (task.ids.every(id => task.done?.includes(id))) {
      task.active = false;
      await save('全部选中实例已运行', { phase: 'complete' });
    }
  }
  async function selectRegion(region) {
    let options = A.regions();
    const target = options.find(x => x.label === region);
    if (!target?.enabled) throw new Error(`地区不可用：${region}`);
    // The page has no refresh control for stock. Switching regions invokes its own stock refresh.
    if (target.selected) {
      const other = options.find(x => x.label !== region && x.enabled);
      if (!other) throw new Error('未找到可切换地区，无法可靠刷新库存');
      await click(other.el);
    }
    await click(A.regions().find(x => x.label === region)?.el);
    await sleep(1200);
    if (!A.regions().find(x => x.label === region)?.selected) throw new Error('地区选择未生效');
  }
  async function startCreate() {
    assertConfig();
    if (A.dialogs().length) await sleep(350);
    if (A.dialogs().length) throw dialogError('创建前需要处理的网站弹窗', A.dialogs()[0]);
    const region = task.regions[task.round % task.regions.length];
    await save(`刷新库存 · ${region}`);
    await selectRegion(region);
    assertConfig();
    const candidates = A.gpus().filter(g => g.enabled && g.idle >= task.rule.gpuCount && R.match(g.gpu, task.rule.include, task.rule.exclude));
    for (const gpu of candidates) {
      await checkpoint(); blocker();
      await click(A.gpus().find(x => x.gpu === gpu.gpu)?.el);
      if (!A.gpus().find(x => x.gpu === gpu.gpu)?.selected) throw new Error('GPU 选择未生效');
      const spec = A.specs().find(s => R.eligible({ ...s, ...gpu }, task.rule));
      if (!spec) continue;
      await click(spec.el);
      if (!A.specs().find(x => x.spec === spec.spec)?.selected) throw new Error('规格选择未生效');
      assertConfig();
      const fresh = A.specs().find(x => x.selected), selectedGpu = A.gpus().find(x => x.selected);
      if (!fresh || !selectedGpu || !R.eligible({ ...fresh, ...selectedGpu }, task.rule)) throw new Error('提交前配置复核未通过');
      const submit = A.button('创建并开机');
      if (!submit) { await save('创建按钮暂不可用，等待下一轮'); return; }
      await checkpoint();
      // Persist an at-most-once fence BEFORE the click. Reload/crash must not submit again.
      await save(`已锁定提交 · ${region} / ${gpu.gpu} / ${spec.spec}`, {
        phase: 'submitted', submittedAt: Date.now(), candidate: { region, gpu: gpu.gpu, spec: spec.spec, price: fresh.price }
      });
      await click(submit);
      await save('创建请求已提交，正在等待结果；不会重复提交');
      await monitorCreate();
      return;
    }
    await save(`暂无符合规则的库存 · ${region}`);
  }
  async function monitorCreate() {
    while (task.active) {
      await checkpoint(); blocker();
      if (location.pathname === '/console/instance/pro/list') {
        const rows = A.instances().filter(x => !task.baseline.includes(x.id));
        // Attribute success only if there is exactly one newly visible instance.
        if (rows.length > 1) throw new Error('出现多个新实例，无法归属，请手动核对；提交锁保留');
        if (rows.length === 1) {
          const summary = R.clean(rows[0].summary).toLowerCase();
          if (!summary.includes(task.candidate.gpu.toLowerCase()) || !summary.includes(task.candidate.region.toLowerCase())) {
            throw new Error('新增实例的 GPU 或地区与提交配置不符，请手动核对；提交锁保留');
          }
          if (!task.createdId) await save(`已发现新实例 ${rows[0].id}，等待运行`, { createdId: rows[0].id });
          if (rows[0].id !== task.createdId) throw new Error('实例列表发生变化，请手动核对');
          if (rows[0].running) {
            await save('抢卡成功 · 新实例已运行', { active: false, phase: 'complete' });
            await notify('created', '抢卡成功，实例已运行', `${task.candidate.gpu} · ${task.candidate.region} · ${rows[0].id}`);
            return;
          }
        }
      }
      if (A.dialogs().length) throw new Error('创建出现确认或提示弹窗，请手动核对；提交锁保留');
      const feedback = A.messages();
      if (feedback && /失败|不足|无可用|售罄|错误|频繁/.test(feedback)) throw new Error(`${feedback}；请核对实例列表后解除提交锁`);
      if (Date.now() - task.submittedAt > 180000) throw new Error('三分钟内未确认创建成功，请核对实例列表；提交锁保留');
      await sleep(2500);
    }
  }
  async function run() {
    if (busy) return;
    busy = true; cancelled = false;
    try {
      while (task.active) {
        await checkpoint(); blocker();
        if (task.phase === 'submitted') { await monitorCreate(); break; }
        if (task.mode === 'instances') {
          if (location.pathname !== '/console/instance/pro/list') throw new Error('已离开实例列表页');
          await startInstances();
        } else {
          if (location.pathname !== '/create/pro') throw new Error('已离开创建实例页面');
          await startCreate();
        }
        if (!task.active) break;
        task.round++;
        await save(task.status);
        await sleep(task.rule.interval * 1000 + Math.random() * 1200);
      }
    } catch (error) {
      task.active = false;
      try { await save(error.message); await notify('stopped', 'AutoGPU 已停止', error.message); } catch { /* tab was closed */ }
    } finally { busy = false; }
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.type === 'ping') {
      reply({ ok: true });
    } else if (msg.type === 'scan') {
      A.waitForScan().then(data => reply({ ok: true, data })).catch(e => reply({ ok: false, error: e.message }));
      return true;
    } else if (msg.type === 'start') {
      (async () => {
        if (busy) throw new Error('当前任务正在运行或停止中，请稍后再试');
        R.validate(msg.task.rule);
        const scan = A.scan();
        if (scan.mode !== msg.task.mode) throw new Error('页面与任务模式不匹配');
        task = { ...msg.task, id: crypto.randomUUID(), active: true, phase: 'watching', round: 0,
          startedAt: Date.now(), deadline: R.deadline(msg.task.rule), logs: [], done: [] };
        if (task.mode === 'instances') {
          if (!task.ids?.length || task.ids.some(id => !scan.instances.some(x => x.id === id))) throw new Error('请扫描并选择当前页实例');
        } else {
          task.config = scan.config;
          if (!task.regions?.length || task.regions.some(r => !scan.regions.some(x => x.label === r))) throw new Error('请选择可用地区');
          if (!Array.isArray(task.baseline)) throw new Error('请先扫描实例列表，建立创建前基线');
          assertConfig();
        }
        await send({ type: 'claim', task });
        reply({ ok: true });
        run();
      })().catch(e => reply({ ok: false, error: e.message }));
      return true;
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]?.newValue?.active === false) cancelled = true;
  });
  // Never auto-resume paid actions after reload: retain the submit fence for manual reconciliation.
  chrome.storage.local.get(KEY).then(async data => {
    const old = data[KEY];
    if (!old?.active) return;
    // Ask the background to verify the tab owner before changing its task.
    try {
      await send({ type: 'saveTask', task: { ...old, active: false,
        status: '页面已重新加载，任务暂停；如已提交创建，请先核对实例列表', updatedAt: Date.now() } });
    } catch { /* another tab owns this task */ }
  });
})();
