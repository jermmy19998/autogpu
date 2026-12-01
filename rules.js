(function (root) {
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const terms = value => clean(value).split(/[,，;；\n]+/).map(clean).filter(Boolean);
  function match(text, include, exclude) {
    const subject = clean(text).toLowerCase();
    return (!terms(include).length || terms(include).some(x => subject.includes(x.toLowerCase()))) &&
      !terms(exclude).some(x => subject.includes(x.toLowerCase()));
  }
  function eligible(candidate, rule) {
    return match(candidate.gpu, rule.include, rule.exclude) &&
      match(candidate.spec, rule.specInclude, rule.specExclude) &&
      candidate.cpu >= rule.minCpu && candidate.memory >= rule.minMemory &&
      candidate.idle >= rule.gpuCount;
  }
  function validate(rule) {
    if (!(Number.isInteger(rule.gpuCount) && rule.gpuCount >= 1 && rule.gpuCount <= 8)) throw new Error('GPU 数量须为 1–8');
    if (!(Number.isFinite(rule.minCpu) && rule.minCpu >= 0 && Number.isFinite(rule.minMemory) && rule.minMemory >= 0)) throw new Error('CPU 和内存下限须为非负数');
    if (!(Number.isFinite(rule.interval) && rule.interval >= 1 && rule.interval <= 300)) throw new Error('轮询间隔须为 1–300 秒');
    if (rule.stopMode && !['duration', 'datetime'].includes(rule.stopMode)) throw new Error('请选择有效的停止方式');
    if (rule.stopMode === 'datetime') {
      if (!(Number.isFinite(rule.stopAt) && rule.stopAt > Date.now())) throw new Error('请选择未来的停止日期和时间');
    } else if (!(Number.isFinite(rule.minutes) && rule.minutes >= 1 && rule.minutes <= 1440)) throw new Error('运行时间须为 1–1440 分钟');
  }
  const deadline = (rule, now = Date.now()) => rule.stopMode === 'datetime' ? rule.stopAt : now + rule.minutes * 60000;
  const api = { clean, terms, match, eligible, validate, deadline };
  root.AutoGPURules = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
