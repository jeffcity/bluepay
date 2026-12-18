// Keep the existing wallet actions, order calculations, permissions and persistence.
(() => {
  const icon = name => window.mrqH5.icon(name);
  const node = (tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text != null) el.textContent = text;
    return el;
  };

  // Expose both legs of a freeze, even when the available amount stays unchanged.
  ledgerTable = function mobileLedger(s, rows) {
    const change = n => `<td class="${n < 0 ? 'negative' : n > 0 ? 'positive' : ''}">${n > 0 ? '+' : ''}${fmt(n)}</td>`;
    const body = rows.map(row => {
      const attribute = creditForLedger(s,row) ? 'data-credit-detail' : 'data-detail';
      return `<tr><td>${esc(row.time)}</td><td>${esc(row.type)}</td><td>${esc(row.coin)}</td>
        ${change(row.amount)}${change(row.frozenChange || 0)}<td>${fmt(row.balance)}</td>
        <td>${esc(row.order)}</td><td><button class="link" ${attribute}="${esc(row.order)}">详情</button></td></tr>`;
    }).join('');
    return `<div class="table-wrap"><table><thead><tr><th>时间</th><th>业务类型</th><th>币种</th>
      <th>可用变动</th><th>冻结变动</th><th>变动后可用</th><th>关联订单</th><th>操作</th></tr></thead>
      <tbody>${body || '<tr><td colspan="8" class="empty">暂无符合条件的流水</td></tr>'}</tbody></table></div>`;
  };

  const localTopup = detail;
  detail = function mobileTopupDetail(id) {
    const s = getState();
    const o = s.topups.find(item => item.id === id && item.snapshot);
    if (!o) return localTopup(id);
    if (o.merchant !== currentMerchant) return toast('无权查看该充值订单');
    openModal('钱包充值详情', kv('订单号',esc(o.id)) + kv('商户',esc(merchant(s,o.merchant).name)) +
      kv('状态',badge(o.status)) + kv('收款数量',fmt(o.amount)+' USDT') +
      kv('手续费',fmt(o.fee)+' USDT') + kv('入账数量',fmt(o.net)+' USDT',true) +
      kv('创建时间',esc(o.time)) + kv('过期时间',esc(o.expiry)) + kv('完成时间',esc(o.completed)) +
      kv('收款地址','已脱敏') + kv('付款地址','已脱敏') + kv('交易哈希','已脱敏'));
  };

  const localPoints = creditDetail;
  creditDetail = function mobilePointsDetail(id) {
    const s = getState();
    const o = s.creditOrders.find(item => item.id === id && item.snapshot);
    if (!o) return localPoints(id);
    if (o.merchant !== currentMerchant || !walletCreditDebit(s,o)) return toast('无权查看该上分订单');
    openModal('钱包上分详情', kv('订单号',esc(o.id)) + kv('商户',esc(o.merchantName)) +
      kv('状态',creditBadge(o.status)) + kv('上分方式',creditMethodName(s,o)) +
      kv('扣款数量',fmt(o.amount)+' USDT') + kv('基础汇率',fmt(o.rate)) +
      kv('上浮汇率',fmt(o.floating)) + kv('手续费率',fmt(o.bps)+'%') +
      kv('上分金额',fmt(o.cny)+' CNY',true) + kv('创建时间',esc(o.time)) +
      kv('派发时间',esc(o.dispatched)) + kv('完成时间',esc(o.completed)) +
      kv('结果来源',esc(o.resultSource)) + kv('备注',esc(o.remark)));
  };

  function prepareFilters(panel) {
    const search = panel.querySelector('#searchInput');
    const query = panel.querySelector('#queryRecords');
    const reset = panel.querySelector('#resetFilters');
    const controls = [...panel.querySelectorAll('select')];
    const more = node('div', 'wv-options');
    more.id = 'walletRecordOptions';
    more.append(...controls, reset);

    const toggle = node('button', 'wv-filter');
    toggle.innerHTML = icon('filter') + '筛选';
    toggle.setAttribute('aria-controls', more.id);
    function expand(open) {
      toggle.setAttribute('aria-expanded', String(open));
      more.hidden = !open;
    }
    toggle.onclick = () => expand(more.hidden);
    expand(controls.some(select => select.value));

    search.type = 'search';
    search.enterKeyHint = 'search';
    search.onkeydown = event => {
      if (event.key === 'Enter' && !event.isComposing) query.click();
    };
    query.setAttribute('aria-label', '查询');
    query.innerHTML = icon('search');
    panel.replaceChildren(search, query, toggle, more);
  }

  // Reflow each row using its column labels. Retain the original detail buttons.
  function prepareList(wrap) {
    const table = wrap.querySelector('table');
    const columns = [...table.tHead.rows[0].cells].map(cell => cell.textContent);
    const list = node('div', 'wv-list');
    list.setAttribute('aria-live', 'polite');
    for (const row of table.tBodies[0].rows) {
      if (row.querySelector('.empty')) {
        list.append(node('p', 'wv-empty', row.textContent));
        continue;
      }
      const fields = Object.fromEntries(columns.map((key, i) => [key, row.cells[i]]));
      const card = node('article', 'wv-item');
      const header = node('header', 'wv-line');
      const footer = node('footer', 'wv-line');
      const details = row.querySelector('button');
      const ledger = Boolean(fields['业务类型']);
      const currency = fields['币种']?.textContent || '';
      header.append(node('strong', '', (fields['业务类型'] || fields['订单号']).textContent));
      if (ledger) {
        header.append(node('strong', '', currency));
      } else {
        header.append(fields['状态'].firstElementChild);
      }
      card.append(header);
      for (const [label, cell] of Object.entries(fields)) {
        if (['时间','提交时间','订单号','状态','业务类型','币种','操作'].includes(label)) continue;
        const field = node('div', 'wv-line');
        const unit = ['账户余额','收款数量','入账数量'].includes(label) ? currency :
          label === 'USDT数量' ? 'USDT' : label === '上分金额 CNY' ? 'CNY' : '';
        const value = cell.textContent + (unit && cell.textContent !== '—' ? ' ' + unit : '');
        field.append(node('span', '', label.replace(' CNY','')), node('b', cell.className, value));
        card.append(field);
      }
      footer.append(node('time', '', (fields['时间'] || fields['提交时间']).textContent));
      if (details) {
        details.insertAdjacentHTML('beforeend', icon('chevron'));
        footer.append(details);
      }
      card.append(footer);
      list.append(card);
    }
    wrap.replaceWith(list);
  }

  window.prepareWalletView = function(view,s) {
    const app = document.getElementById('app');
    const sheet = app.querySelector('.card');
    sheet.classList.add('wv-sheet');
    // Merchant selection is available in 我的 across all wallet views.
    app.querySelector('.demo-tools')?.remove();
    const head = node('header', 'wv-head');
    const back = app.querySelector('#backHome');
    if (back) {
      back.setAttribute('aria-label', '返回钱包首页');
      back.innerHTML = icon('back');
      head.append(back);
    }
    head.append(node('h1', '', document.getElementById('pageTitle').textContent));
    if (view !== 'receipt') {
      head.append(node('span', '', document.getElementById('accountName').textContent));
    }
    app.prepend(head);
    if (view === 'records') {
      sheet.querySelector('.card-title').remove();
      sheet.querySelector('[data-record-tab="topups"]').textContent = '钱包充值';
      sheet.querySelector('[data-record-tab="credits"]').textContent = '钱包上分';
      prepareFilters(sheet.querySelector('.filters'));
      prepareList(sheet.querySelector('.table-wrap'));
      const pager = sheet.querySelector('.section-head');
      pager.classList.add('wv-pager');
      pager.removeAttribute('style');
      pager.querySelectorAll('button').forEach(button => button.addEventListener('click', () => window.scrollTo(0, 0)));
    } else if (view === 'topup') {
      sheet.querySelector('.section-head').remove();
      const m = merchant(s, currentMerchant);
      sheet.querySelector('.balance-note').textContent = '可用余额 ' + fmt(m.usdt - m.frozen) + ' USDT';
    }
  };
})();
