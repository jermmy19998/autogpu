chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
const KEY = 'autogpuTask';
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!['claim', 'saveTask', 'release', 'notify'].includes(message.type)) return;
  queue = queue.catch(() => {}).then(async () => {
    const task = (await chrome.storage.local.get(KEY))[KEY];
    const tabId = sender.tab?.id;
    if (message.type === 'claim') {
      if (!tabId) throw new Error('任务必须由 AutoDL 标签页启动');
      if (task?.active && task.tabId !== tabId) throw new Error('另一个标签页正在运行任务，请先停止它');
      if (task?.phase === 'submitted') throw new Error('上次创建结果尚未确认，请先核对实例列表并解除锁定');
      await chrome.storage.local.set({ [KEY]: { ...message.task, tabId, active: true } });
    } else if (message.type === 'saveTask') {
      if (task?.tabId !== tabId || task?.id !== message.task.id) throw new Error('任务已失效');
      // A stopped task must never be reactivated by an outstanding async operation.
      await chrome.storage.local.set({ [KEY]: { ...message.task, active: Boolean(task.active && message.task.active), tabId } });
    } else if (message.type === 'release') {
      if (sender.tab || task?.active) throw new Error('请先停止任务');
      await chrome.storage.local.remove(KEY);
    } else if (message.type === 'notify') {
      if (!tabId || task?.tabId !== tabId || task.id !== message.id) throw new Error('通知来源无效');
      await chrome.notifications.create(`autogpu-${task.id}-${message.key}`, {
        type: 'basic', iconUrl: 'icons/icon128.png', title: message.title, message: message.text
      });
    }
    respond({ ok: true });
  }).catch(error => respond({ ok: false, error: error.message }));
  return true;
});
chrome.tabs.onRemoved.addListener(async tabId => {
  const task = (await chrome.storage.local.get(KEY))[KEY];
  if (task?.tabId === tabId) await chrome.storage.local.set({ [KEY]: {
    ...task, active: false, status: '标签页已关闭，任务已停止', updatedAt: Date.now()
  } });
});
