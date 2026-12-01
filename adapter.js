// DOM adapter matched to AutoDL Pro's public frontend (2026-10-30).
// No private API calls, cookies, credentials, or Vue internal state access.
(function (root) {
  const { clean } = root.AutoGPURules;
  const visible = el => {
    if (!el?.isConnected || !el.getClientRects().length) return false;
    for (let node = el; node instanceof Element; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (node.hidden || node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('inert') ||
          style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility) || style.opacity === '0') return false;
    }
    return true;
  };
  const all = (selector, scope = document) => [...scope.querySelectorAll(selector)].filter(visible);
  const text = el => clean(el?.innerText ?? el?.textContent);
  const enabled = el => el && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !el.classList.contains('is-disabled');
  const controls = scope => all('button, [role="button"], .el-button', scope);
  const button = (label, scope = document) => controls(scope).find(el => text(el) === label && enabled(el));
  function section(label) {
    return all('.sub-card, .el-form-item, .card').find(el => {
      const l = el.querySelector('.label, .el-form-item__label');
      return l && text(l).replace(/[:：]/g, '') === label;
    });
  }
  function options(scope) {
    if (!scope) return [];
    return all('label.el-radio, label.el-radio-button, [role="radio"], .st-radio-item', scope)
      .filter((el, i, list) => !list.some((p, j) => j !== i && p.contains(el)))
      .map(el => ({ el, label: text(el), selected: el.matches('.is-checked, [aria-checked="true"]') || Boolean(el.querySelector('input:checked')), enabled: enabled(el) }));
  }
  function regions() { return options(section('选择地区')); }
  function gpus() {
    return options(document.querySelector('.deploy-gpu-select')).map(o => {
      const stock = o.label.match(/\(\s*(\d+)\s*\/\s*(\d+)\s*\)/);
      return { ...o, gpu: clean(o.label.replace(/\([^)]*\)\s*$/, '')), idle: stock ? Number(stock[1]) : -1 };
    });
  }
  function specs() {
    return all('.deploy-machine-type-item').map(el => {
      const cols = [...el.children].map(text);
      const low = val => Number(String(val).match(/[\d.]+/)?.[0] ?? NaN);
      return { el, spec: cols[1] || '', cpu: low(cols[2]), memory: low(cols[3]),
        price: low(text(el.querySelector('.current-price'))),
        selected: Boolean(el.querySelector('input:checked, .is-checked')) };
    });
  }
  function instances() {
    return all('.instance-table .el-table__body-wrapper tr, .instance-table tbody tr').map(el => {
      const full = text(el);
      const idCell = text(el.querySelector('.region-name')?.nextElementSibling);
      const id = (/^[a-z\d][a-z\d-]{7,63}$/i.test(idCell) ? idCell : null) ||
        full.match(/\b[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}\b/i)?.[0] ||
        full.match(/\b[a-f\d]{12,32}\b/i)?.[0];
      if (!id) return null;
      const status = text(el.querySelector('.status')) || (full.match(/运行中|开机中|已关机|关机中|创建中|关机|启动失败/)?.[0] || '未知');
      return { id, name: text(el.querySelector('td'))?.slice(0, 110), status,
        gpu: full.match(/(?:RTX\s*)?(?:PRO\s*)?(?:5090|4090|3090|A100|A800|H100|H200|L20|6000)[^,，\n]{0,25}/i)?.[0] || '',
        summary: full.slice(0, 500), running: /运行中/.test(status) && !el.querySelector('.icon-wukamoshi'),
        starting: /开机中|创建中|启动中/.test(status), el, start: button('开机', el) };
    }).filter(Boolean).filter((row, i, list) => list.findIndex(x => x.id === row.id) === i);
  }
  function dialogs() {
    const candidates = all('.el-message-box, .el-dialog, [role="dialog"], [role="alertdialog"]');
    // Element Plus can put role=dialog on the wrapper as well as a nested panel.
    return candidates.filter(el => !candidates.some(other => other !== el && el.contains(other)))
      .filter(el => text(el) || controls(el).length);
  }
  function dialogKind(el) {
    const value = text(el);
    if (/验证码|安全验证|人机验证|余额不足|充值|违规|实名认证|续费|到期|协议/.test(value)) return 'manual';
    if (/确认开机吗\s*[？?]?/.test(value)) return 'start';
    if (/暂无可用GPU|暂无可用显卡|无可用GPU|无可用显卡|GPU资源不足|显卡资源不足|库存不足|资源已售罄|没有足够的GPU|没有足够的显卡/i.test(value)) return 'stock';
    return 'manual';
  }
  function messages() { return all('.el-message, .el-notification').map(text).join(' | '); }
  function config() {
    const scope = document.querySelector('.instance-pro-create');
    if (!scope) throw new Error('未识别到 Pro 创建实例表单，请等待页面加载');
    const entries = all('input, textarea, select', scope).filter(el =>
      !el.closest('.select-server .sub-card:nth-child(1), .gpu-type') && !['hidden','password','checkbox','radio'].includes(el.type)
    ).map(el => ({ label: el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.type || el.tagName, value: el.value }));
    const selected = all('.is-checked, [aria-selected="true"], .is-active', scope).filter(el =>
      !el.closest('.gpu-type') && !section('选择地区')?.contains(el)
    ).map(text).filter(Boolean);
    const count = options(section('GPU数量')).find(x => x.selected)?.label;
    return { entries, selected: [...new Set(selected)], gpuCount: Number(count?.match(/\d+/)?.[0] || 0),
      payg: Boolean(options(scope.querySelector('.pay-type')).find(x => x.selected && /按量/.test(x.label))),
      summary: [...new Set(selected)].join(' · ') + ' | ' + entries.filter(x => x.value).map(x => `${x.label}: ${x.value}`).join(' · ') };
  }
  function scan() {
    const mode = location.pathname === '/create/pro' ? 'create' : location.pathname === '/console/instance/pro/list' ? 'instances' : 'other';
    if (mode === 'other') throw new Error('请先打开已登录的 AutoDL Pro 实例列表或创建实例页面');
    return { mode, url: location.href, at: Date.now(),
      instances: mode === 'instances' ? instances().map(({ el, start, ...rest }) => rest) : [],
      regions: mode === 'create' ? regions().map(({ el, ...rest }) => rest) : [],
      gpus: mode === 'create' ? gpus().map(({ el, ...rest }) => rest) : [],
      specs: mode === 'create' ? specs().map(({ el, ...rest }) => rest) : [],
      config: mode === 'create' ? config() : null };
  }
  async function waitForScan(timeout = 12000, interval = 200) {
    const path = location.pathname;
    const end = Date.now() + timeout;
    do {
      if (location.pathname !== path) throw new Error('扫描时页面已切换，请在目标页面重新扫描');
      if (!['/create/pro', '/console/instance/pro/list'].includes(path)) return scan();
      if (path === '/console/instance/pro/list') {
        const table = all('.instance-table')[0];
        const loading = table && all('.el-loading-mask, [aria-busy="true"]', table).length;
        if (table && !loading) {
          const data = scan();
          if (data.instances.length || all('.el-table__empty-block, .el-empty, .empty-tip', table).some(el => /暂无|无数据|没有|empty|no data/i.test(text(el)))) return data;
        }
      } else if (all('.instance-pro-create').length && regions().length && config().gpuCount) {
        return scan();
      }
      if (Date.now() >= end) break;
      await new Promise(resolve => setTimeout(resolve, interval));
    } while (true);
    throw new Error('页面列表仍在加载或结构未识别，请等待加载完成后再次扫描，无需重新打开页面');
  }
  root.AutoGPUAdapter = { all, text, enabled, button, section, options, regions, gpus, specs, instances, dialogs, dialogKind, messages, config, scan, waitForScan };
})(globalThis);
