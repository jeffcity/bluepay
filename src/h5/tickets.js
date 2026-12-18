// Local counterpart of the merchant work order list, submit, detail and reply actions.
(() => {
  const h5 = window.mrqH5;
  const { state, icon } = h5;
  const statuses = ['未处理','处理中','已解决'];
  const titles = ['充值未到账','订单查询','账户问题','其他问题'];
  const now = () => new Date().toLocaleString('sv-SE');
  function tickets() {
    state.ticketsByMerchant ??= new Map();
    const id = state.merchant;
    if (!state.ticketsByMerchant.has(id)) {
      const sample = id === 'beauty-a' ? [
        { no:'202609030001', title:'充值未到账', description:'充值记录已提交，请帮忙核对到账时间。', time:'2026-09-03 10:18:26', status:1,
          replies:[{support:true, text:'正在核对，请补充充值截图。', time:'2026-09-03 10:23:52', unread:true}] },
        { no:'202609020002', title:'订单查询', description:'请核实会员的充值信息。', time:'2026-09-02 09:36:21', status:0,
          recharge:['演示会员 02','669.00 CNY','USDT','2026-09-02 09:32:18'], replies:[] },
        { no:'202609010003', title:'账户问题', description:'如何查看钱包流水？', time:'2026-09-01 09:10:30', status:2,
          replies:[{support:true,text:'进入钱包记录后，切换到钱包流水即可查看。',time:'2026-09-01 09:16:45'}] }
      ] : [];
      state.ticketsByMerchant.set(id, sample);
    }
    return state.ticketsByMerchant.get(id);
  }
  const count = t => t.replies.filter(r => r.support && r.unread).length;
  h5.unreadTickets = () => tickets().reduce((n,t) => n + count(t),0);

  h5.openTickets = () => {
    h5.tabs(false);
    document.body.dataset.view = 'tickets';
    const app = $('app');
    const items = tickets();
    let status = -1, search = '';
    const previews = [];
    const clearImages = () => previews.splice(0).forEach(url => URL.revokeObjectURL(url));
    function images(files = [], removable = false) {
      return files.map((f,i) => {
        const url = URL.createObjectURL(f);
        previews.push(url);
        return `<div class="ticket-photo"><button type="button" data-photo><img src="${esc(url)}" alt="附件 ${i+1}"></button>${removable ? `<button type="button" data-remove="${i}" aria-label="移除附件 ${i+1}">×</button>` : ''}</div>`;
      }).join('');
    }
    function view(title,content,back,action = '') {
      clearImages();
      app.innerHTML = `<header class="ticket-head"><button id="ticketBack" aria-label="返回">${icon('back')}</button><h1>${title}</h1>${action}</header>
        <section class="ticket-sheet">${content}</section>
        <dialog id="ticketPreview" aria-label="附件预览"><img alt="工单附件"><button aria-label="关闭预览">${icon('close')}</button></dialog>`;
      $('ticketBack').onclick = back;
      $('ticketPreview').onclick = () => $('ticketPreview').close();
      app.onclick = e => {
        const photo = e.target.closest('[data-photo]');
        if (!photo) return;
        $('ticketPreview').querySelector('img').src = photo.querySelector('img').src;
        $('ticketPreview').showModal();
      };
      window.scrollTo(0,0);
    }
    const flag = t => `<span class="ticket-state s${t.status}">${statuses[t.status]}</span>`;
    function list() {
      view('我的工单', `<input type="search" id="ticketSearch" aria-label="搜索工单" placeholder="搜索工单号或标题" value="${esc(search)}">
        <div id="ticketFilters">${['全部',...statuses].map((name,i)=>`<button data-status="${i-1}">${name}</button>`).join('')}</div>
        <div id="ticketList"></div>`, () => h5.go('beauty-h5-me'),
        `<button id="ticketAdd" class="ticket-submit">${icon('plus')}新增工单</button>`);
      function draw() {
        for (const b of $('ticketFilters').children) b.setAttribute('aria-pressed',Number(b.dataset.status) === status);
        $('ticketList').innerHTML = items.map((t,index) => {
          if ((status !== -1 && status !== t.status) || ![t.no,t.title].some(s => s.toLowerCase().includes(search.trim().toLowerCase()))) return '';
          const recent = t.replies.at(-1);
          const note = recent ? (recent.text || '[图片]') : t.description;
          return `<button class="ticket-card" data-ticket="${index}">
            <strong>${esc(t.title)}${count(t) ? `<small>${count(t)}</small>` : ''}</strong>${flag(t)}
            <span>${recent ? '最新回复　' : ''}${esc(note)}</span>
            <time>${esc(t.no)} · ${esc(t.time)}</time></button>`;
        }).join('') || '<p class="ticket-empty">暂无符合条件的工单</p>';
      }
      $('ticketSearch').oninput = e => { search=e.target.value; draw(); };
      $('ticketFilters').onclick = e => { if (e.target.matches('button')) {status=Number(e.target.dataset.status);draw();} };
      $('ticketList').onclick = e => {
        const btn=e.target.closest('[data-ticket]');
        if (btn) detail(items[btn.dataset.ticket]);
      };
      $('ticketAdd').onclick = () => {
        view('新增工单', `<form id="ticketForm"><label>工单标题<input id="ticketTitle" list="ticketTitles" required maxlength="10" placeholder="选择或输入标题，最多 10 字"></label>
          <datalist id="ticketTitles">${titles.map(t=>`<option value="${t}"></option>`).join('')}</datalist></form>`, list);
        compose();
      };
      draw();
    }
    function detail(t) {
      t.replies.forEach(r => { if(r.support) r.unread=false; });
      const fields = [['工单号',t.no],['创建时间',t.time],['创建人',t.recharge?'客服':'商户']];
      if (t.recharge) ['会员账号','充值金额','充值方式','充值时间'].forEach((key,i)=>fields.push([key,t.recharge[i]]));
      view('工单详情', `<div class="ticket-meta"><strong>${esc(t.title)}</strong>${flag(t)}</div>
        <dl>${fields.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        <div class="ticket-body">${esc(t.description)}</div><div id="ticketImages"></div>
        <h2>回复记录</h2><div id="ticketReplies"></div>
        ${t.status===2 ? '<p class="ticket-empty">工单已解决</p>' : '<form id="ticketForm"></form>'}`, list);
      $('ticketImages').innerHTML = images(t.images);
      $('ticketReplies').innerHTML = t.replies.map(r => `<article class="${r.support?'support':'mine'}">
        <time>${r.support?'客服':'我'}　${esc(r.time)}</time><div class="ticket-body">${esc(r.text)}</div>${images(r.images)}</article>`).join('') || '<p>暂无回复</p>';
      if (t.status !== 2) compose(t);
    }
    function compose(t) {
      const form = $('ticketForm'), files = [];
      form.insertAdjacentHTML('beforeend', `<label>${t?'回复内容':'工单描述'}<textarea id="ticketText" maxlength="500" rows="${t?3:5}" placeholder="最多 500 字" ${t?'':'required'}></textarea></label>
        <div id="ticketFiles"></div>
        <label class="ticket-attach">${icon('plus')}添加图片（最多 8 张）<input type="file" multiple accept="image/*" id="ticketUpload"></label>
        <div id="ticketError" role="alert"></div><button class="ticket-submit">${t?'发送回复':'提交工单'}</button>`);
      const error = $('ticketError');
      const preview = () => { $('ticketFiles').innerHTML=images(files,true); };
      $('ticketUpload').onchange = e => {
        const add = Array.from(e.target.files);
        e.target.value='';
        if (add.some(f=>!f.type.startsWith('image/'))) return error.textContent='请选择图片';
        if (files.length+add.length>8) return error.textContent='图片不能超过 8 张';
        error.textContent='';
        files.push(...add);
        preview();
      };
      $('ticketFiles').onclick = e => {
        const btn=e.target.closest('[data-remove]');
        if(btn) {files.splice(Number(btn.dataset.remove),1);preview();}
      };
      form.onsubmit = e => {
        e.preventDefault();
        if (tickets() !== items) return;
        const text=$('ticketText').value.trim();
        if (t) {
          if(t.status===2 || !items.includes(t)) return;
          if(!text && !files.length) return error.textContent='请输入回复内容或添加图片';
          t.replies.push({text,images:files,time:now()});
          t.status=1;
        } else {
          const title=$('ticketTitle').value.trim();
          if (!title || !text) return error.textContent='请填写工单标题和描述';
          t={title,description:text,images:files,time:now(),no:String(Date.now()),status:0,replies:[]};
          items.unshift(t);
          search=''; status=-1;
        }
        detail(t);
        if (t.replies.length) $('ticketReplies').lastElementChild.scrollIntoView({block:'center'});
      };
    }
    list();
  };
})();
