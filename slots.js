'use strict';
const slotFilter = {mode:'推出日期', tag:'', query:''};
const slotNotes = {feel:'我的試玩感受', feature:'核心特色', anticipation:'期待感從哪裡來', good:'優點', bad:'缺點', idea:'值得借鏡的設計', more:'補充紀錄／來源連結'};
const slotName = g => g.name || '未命名虎機';
const slotUrl = m => 'api/slots/' + encodeURIComponent(m.file);
const slotTags = g => g.tags.length ? g.tags : ['未分類'];
const slotMedia = m => m.video
  ? `<video controls preload="metadata" src="${slotUrl(m)}"></video>`
  : `<a target="_blank" rel="noopener" href="${slotUrl(m)}"><img src="${slotUrl(m)}" loading="lazy"></a>`;

async function slotView(id, edit) {
  document.title = '老虎機試玩紀錄｜慶宜的競品規格庫';
  const hash = location.hash;
  app.innerHTML = '讀取中…';
  const db = await getJSON('api/slots', null);
  if (hash !== location.hash) return;
  if (!db) { app.textContent = '無法讀取本機試玩紀錄，請確認編輯服務。'; return; }
  const games = db.games.sort((a,b)=> b.release.localeCompare(a.release) || slotName(a).localeCompare(slotName(b),'zh-TW'));
  const back = '<a href="#/slots">‹ 老虎機</a>';
  if (!id) return slotHome(games);
  const game = id==='new' ? {id:crypto.randomUUID(),tags:[],links:{},media:[]} : games.find(g=>g.id===id);
  if (!game) {app.innerHTML=back+'　找不到這筆紀錄';return;}
  if (edit || id==='new') return slotEditor(db,game,back);
  const links = games.filter(g=>Object.hasOwn(game.links,g.id));
  app.innerHTML=`<section class="sl">${back}
    <div class="sl-row"><h1>${esc(slotName(game))}</h1><a class="btn primary" href="#/slots/${id}/edit">編輯紀錄</a></div>
    <p>${esc(game.vendor||'遊戲商未填')}　推出 ${game.release||'日期未填'}　試玩 ${game.play||'日期未填'}</p>
    <p>${game.tags.map(t=>`<span>${esc(t)}</span>`).join(' ')}</p>
    <div class="sl-grid">${Object.entries(slotNotes).filter(([k])=>game[k]).map(([k,v])=>`<article><b>${v}</b><div>${esc(game[k])}</div></article>`).join('')}</div>
    <div class="sl-grid">${game.media.map(m=>`<article>${slotMedia(m)}<div>${esc(m.caption)}</div></article>`).join('')}</div>
    ${links.length?'<h2>關聯虎機</h2>':''}${links.map(g=>`<p><a href="#/slots/${g.id}">${esc(slotName(g))} ↗</a>　${esc(game.links[g.id])}</p>`).join('')}</section>`;
}

function slotHome(games) {
  const f=slotFilter;
  const tags=[...new Set(games.flatMap(slotTags))];
  if (!tags.includes(f.tag)) f.tag='';
  app.innerHTML=`<section class="sl">
    <div class="sl-row"><h1>老虎機 <small>已試玩 ${games.length} 款</small></h1><a class="btn primary" href="#/slots/new">＋ 新增試玩</a></div>
    <div class="sl-row sl-tools">${['推出日期','玩法分組','遊戲商分組'].map(m=>`<button class="btn ${f.mode===m?'primary':''}" data-mode="${m}">${m==='推出日期'?'推出日期 ↓ 近到遠':m}</button>`).join('')}
    <select aria-label="玩法篩選"><option value="">全部玩法</option>${tags.map(t=>`<option ${t===f.tag?'selected':''}>${esc(t)}</option>`).join('')}</select>
    <input type="search" placeholder="搜尋遊戲、遊戲商、心得…" value="${esc(f.query)}"></div><div id="slotList"></div></section>`;
  function draw(){
    const groups=new Map();
    for(const g of games){
      if(f.tag&&!slotTags(g).includes(f.tag)) continue;
      if(![g.name,g.vendor,...g.tags,...Object.keys(slotNotes).map(k=>g[k]),...g.media.map(m=>m.caption),...Object.values(g.links)].join(' ').toLowerCase().includes(f.query.trim().toLowerCase())) continue;
      const keys=f.mode==='玩法分組'?(f.tag?[f.tag]:slotTags(g)):f.mode==='遊戲商分組'?[g.vendor||'遊戲商未填']:[''];
      for(const k of keys){
        if(!groups.has(k)) groups.set(k,[]);
        groups.get(k).push(g);
      }
    }
    $('#slotList').innerHTML=[...groups].map(([k,list])=>`${k?`<h2>${esc(k)} <small>${list.length} 款</small></h2>`:''}
      <div class="sl-cards">${list.map(g=>{
        const img=g.media.find(m=>!m.video);
        return `<a href="#/slots/${g.id}"><div class="sl-cover">${img?`<img loading="lazy" src="${slotUrl(img)}">`:esc(Array.from(slotName(g))[0])}</div>
          <section><small>${esc(g.vendor)}　${g.release||'推出日期未填'}</small><b>${esc(slotName(g))}</b>${esc(g.tags.join(' · '))}</section></a>`;
      }).join('')}</div>`).join('')||`<article class="sl-empty">${games.length?'沒有符合條件的虎機':'<h2>記下第一款玩過的虎機</h2><p>先貼一張截圖或一句心得，其他欄位隨時可以補。</p><a class="btn primary" href="#/slots/new">新增試玩</a>'}</article>`;
  }
  $$('[data-mode]',app).forEach(b=>b.onclick=()=>{f.mode=b.dataset.mode;slotHome(games);});
  $('select',app).onchange=e=>{f.tag=e.target.value;draw();};
  $('input',app).oninput=e=>{f.query=e.target.value;draw();};
  draw();
}

function slotEditor(db,g,back){
  const others=db.games.filter(x=>x.id!==g.id);
  const fresh=!db.games.includes(g);
  app.innerHTML=`<form class="sl">${back}
  <div class="sl-row"><h1>${fresh?'新增試玩':'編輯試玩'} <small>所有欄位皆可留空</small></h1><button class="btn primary">儲存到本機</button></div>
  <article class="sl-fields">${Object.entries({name:'遊戲名稱',vendor:'遊戲商',release:'推出日期',play:'試玩日期',tags:'玩法（用逗號或頓號分隔）'}).map(([k,v])=>`<label>${v}<input name="${k}" type="${['play','release'].includes(k)?'date':'text'}" value="${esc(k==='tags'?g.tags.join('、'):g[k])}" ${k==='vendor'?'list="vendors"':''}></label>`).join('')}
  <datalist id="vendors">${[...new Set(others.map(x=>x.vendor))].map(v=>`<option value="${esc(v)}">`).join('')}</datalist></article>
  <h2>截圖與錄影</h2><article>直接貼上（Ctrl + V）或選取圖片、MP4、WebM、MOV。第一張圖片作為封面。
  <input type="file" multiple accept="image/*,video/mp4,video/webm,video/quicktime"><div id="mediaList" class="sl-grid"></div></article>
  <h2>企劃觀察</h2><div class="sl-grid">${Object.entries(slotNotes).map(([k,v])=>`<label>${v}<textarea name="${k}" rows="3">${esc(g[k])}</textarea></label>`).join('')}</div>
  <h2>關聯虎機</h2><article><select id="slOther"><option value="">${others.length?'選擇其他玩過的虎機':'新增另一款虎機後即可關聯'}</option></select><div id="slLinks"></div></article>
  <div class="sl-row"><button class="btn primary">儲存到本機</button>${fresh?'':'<button class="btn" type="button" id="slDelete">刪除紀錄</button>'}</div></form>`;
  const form=$('form.sl');
  form.oninput=()=>S.dirty=true;
  function relations(){
    const sel=$('#slOther');
    sel.length=1;
    $('#slLinks').replaceChildren();
    for(const x of others){
      if(!Object.hasOwn(g.links,x.id)){sel.add(new Option([x.vendor,slotName(x)].filter(Boolean).join(' · '),x.id));continue;}
      const row=document.createElement('div');
      row.className='sl-row';
      row.innerHTML=`<b>${esc(slotName(x))}</b><input placeholder="關聯原因（選填）" value="${esc(g.links[x.id])}"><button type="button" class="btn">取消關聯</button>`;
      $('input',row).oninput=e=>g.links[x.id]=e.target.value;
      $('button',row).onclick=()=>{delete g.links[x.id];S.dirty=true;relations();};
      $('#slLinks').append(row);
    }
    sel.value='';
  }
  relations();
  $('#slOther').onchange=e=>{if(e.target.value){g.links[e.target.value]='';S.dirty=true;relations();}};
  const pending=new Map();
  function showMedia(){
    $('#mediaList').replaceChildren();
    for(const m of g.media){
      const row=document.createElement('section');
      row.innerHTML=`${slotMedia(m)}<input placeholder="畫面說明（選填）" value="${esc(m.caption)}"><button type="button" class="btn">移除</button>`;
      if(pending.has(m)){
        const url=pending.get(m).url;
        $('img,video',row).src=url;
        if($('a',row)) $('a',row).href=url;
      }
      $('input',row).oninput=e=>m.caption=e.target.value;
      $('button',row).onclick=()=>{g.media.splice(g.media.indexOf(m),1);S.dirty=true;showMedia();};
      $('#mediaList').append(row);
    }
  }
  showMedia();
  const cleanup=new MutationObserver(()=>{
    if(form.isConnected)return;
    cleanup.disconnect();
    document.removeEventListener('paste',pasteMedia);
    for(const p of pending.values())URL.revokeObjectURL(p.url);
  });
  cleanup.observe(app,{childList:true});
  function add(files){
    for(const file of files){
      if(!/^image\/|^video\/(mp4|webm|quicktime)$/.test(file.type)){toast('不支援這個格式');continue;}
      const m={video:file.type.startsWith('video/'),caption:''};
      pending.set(m,{file,url:URL.createObjectURL(file)});
      g.media.push(m);S.dirty=true;
    }
    showMedia();
  }
  $('input[type=file]',form).onchange=e=>{add(e.target.files);e.target.value='';};
  form.tabIndex=-1;form.focus({preventScroll:true});
  function pasteMedia(e){
    if(!form.inert && e.clipboardData.files.length){e.preventDefault();add(e.clipboardData.files);}
  }
  document.addEventListener('paste',pasteMedia);
  async function save(remove){
    const fields=new FormData(form);
    for(const [k,v] of fields) g[k]=v.trim();
    g.tags=[...new Set(g.tags.split(/[,，、\n]/).map(t=>t.trim()).filter(Boolean))];
    if(!remove&&fresh&&g.name&&others.some(x=>x.name===g.name&&x.vendor===g.vendor)&&!await ask('已有同名、同遊戲商的紀錄，仍要新增嗎？'))return;
    form.inert=true;
    try{
      if(!remove) for(const m of g.media){
        if(m.file)continue;
        const {file}=pending.get(m);
        const r=await fetch('api/slots/media',{method:'POST',body:m.video?file:await toWebp(file)});
        if(!r.ok)throw Error('附件儲存失敗');
        m.file=(await r.json()).name;
      }
      const r=await fetch('api/slots',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rev:db.rev,game:g,remove})});
      if(!r.ok)throw Error(r.status===409?'資料已在別處更新，請先複製心得，再重新整理。':'儲存失敗');
      S.dirty=false;
      toast(remove?'已移除紀錄':'已儲存到本機');
      location.hash=remove?'#/slots':'#/slots/'+g.id;
    }catch(e){toast(e.message,5000,'warn');}finally{form.inert=false;}
  }
  form.onsubmit=e=>{e.preventDefault();save(false);};
  if(!fresh)$('#slDelete').onclick=async()=>{if(await ask('刪除這筆紀錄與雙向關聯？本機附件檔會保留。',{danger:true})) save(true);};
}
