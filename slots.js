'use strict';
const slotFilter = {mode:'矩陣', tag:'', query:''};
const slotNotes = {feel:'我的試玩感受', feature:'核心特色', anticipation:'期待感從哪裡來', good:'優點', bad:'缺點', idea:'值得借鏡的設計', more:'補充紀錄／來源連結'};
const slotName = g => g.name || '未命名虎機';
const slotUrl = m => 'api/slots/' + encodeURIComponent(m.file);
const slotTags = g => g.tags.length ? g.tags : ['未分類'];
const slotBlock = (m, src) => m.video
  ? `<video controls preload="metadata" src="${src}"></video>`
  : `<img src="${src}" loading="lazy" alt="">`;

async function slotView(id, edit, preset = {}) {
  document.title = '老虎機試玩紀錄｜慶宜的競品規格庫';
  const hash = location.hash;
  app.innerHTML = '讀取中…';
  const db = await getJSON('api/slots', null);
  if (hash !== location.hash) return;
  if (!db) { app.textContent = '無法讀取本機試玩紀錄，請確認編輯服務。'; return; }
  const games = db.games.sort((a,b)=> b.release.localeCompare(a.release) || slotName(a).localeCompare(slotName(b),'zh-TW'));
  const back = '<a href="#/slots">老虎機</a>';
  if (!id) return slotHome(games);
  const game = id==='new' ? {id:crypto.randomUUID(),vendor:preset.vendor||'',play:today(),tags:preset.tag?[preset.tag]:[],links:{},media:[]} : games.find(g=>g.id===id);
  if (!game) {app.innerHTML=back+'　找不到這筆紀錄';return;}
  if (edit || id==='new') return slotEditor(db,game,back);
  const links = games.filter(g=>Object.hasOwn(game.links,g.id));
  app.innerHTML=`<section class="sl spec">
    <div class="crumbs">${back}</div>
    <div class="spec-head">
      <div class="row1">
        <div class="title">
          <div class="brandline"><span>${esc(game.vendor||'遊戲商未填')}</span>${game.tags.map(t=>`<span class="grouptag alt">${esc(t)}</span>`).join('')}</div>
          <h1>${esc(slotName(game))}</h1></div>
        <div class="actions"><a class="btn primary" href="#/slots/${id}/edit">編輯</a></div>
      </div>
      <div class="meta"><span>推出 ${esc(game.release||'日期未填')}</span><span>試玩 ${esc(game.play||'日期未填')}</span><span>${game.media.length} 個截圖／錄影</span></div>
    </div>
    <div class="blocks">${game.media.map(m=>`<div class="block pair"><div class="pairgrid"><div class="imgbox">${slotBlock(m,slotUrl(m))}</div><div class="md">${md(m.caption)}</div></div></div>`).join('')}</div>
    <div class="sl-grid">${Object.entries(slotNotes).filter(([k])=>game[k]).map(([k,v])=>`<article><b>${v}</b><div>${esc(game[k])}</div></article>`).join('')}</div>
    ${links.length?'<h2>關聯虎機</h2>':''}${links.map(g=>`<p><a href="#/slots/${g.id}">${esc(slotName(g))} ↗</a>　${esc(game.links[g.id])}</p>`).join('')}</section>`;
}

function slotHome(games) {
  const f=slotFilter;
  const tags=[...new Set(games.flatMap(slotTags))];
  if (!tags.includes(f.tag)) f.tag='';
  app.innerHTML=`<section class="sl">
    <div class="sl-row"><h1>老虎機 <small>已試玩 ${games.length} 款</small></h1><a class="btn primary" href="#/slots/new">＋ 新增試玩</a></div>
    <div class="sl-row sl-tools">${['矩陣','推出日期','玩法分組','遊戲商分組'].map(m=>`<button class="btn ${f.mode===m?'primary':''}" data-mode="${m}">${m==='推出日期'?'推出日期 ↓ 近到遠':m}</button>`).join('')}
    <select aria-label="玩法篩選"><option value="">全部玩法</option>${tags.map(t=>`<option ${t===f.tag?'selected':''}>${esc(t)}</option>`).join('')}</select>
    <input type="search" placeholder="搜尋遊戲、遊戲商、心得…" value="${esc(f.query)}"></div><div id="slotList"></div></section>`;
  const hit=g=>(!f.tag||slotTags(g).includes(f.tag))
    &&[g.name,g.vendor,...g.tags,...Object.keys(slotNotes).map(k=>g[k]),...g.media.map(m=>m.caption),...Object.values(g.links)].join(' ').toLowerCase().includes(f.query.trim().toLowerCase());
  // 玩法（列）×遊戲商（欄）。編輯模式多一列一欄，用來登記還沒出現過的玩法或遊戲商
  function drawMatrix(){
    const noVendor='遊戲商未填', noTag='未分類', adding=S.gridAdd;
    const shown=games.filter(hit);
    const src=adding?games:shown;
    const vendors=[...new Set(src.map(g=>g.vendor||noVendor))].sort((a,b)=>(a===noVendor)-(b===noVendor)||a.localeCompare(b,'zh-TW'));
    const rows=(f.tag?[f.tag]:[...new Set(src.flatMap(slotTags))]).sort((a,b)=>(a===noTag)-(b===noTag)||a.localeCompare(b,'zh-TW'));
    const cols=adding?[...vendors.filter(v=>v!==noVendor||shown.some(g=>!g.vendor)),null]:vendors;
    const lines=adding&&!f.tag?[...rows,null]:rows;
    const cell=(t,v)=>{
      const list=t===null||v===null?[]:shown.filter(g=>(g.vendor||noVendor)===v&&slotTags(g).includes(t));
      const add=gridLink('#/slots/new?'+new URLSearchParams({vendor:v&&v!==noVendor?v:'',tag:t&&t!==noTag?t:''}),`新增試玩：${v||'新遊戲商'}｜${t||'新玩法'}`);
      return `<td class="${list.length?'':'empty'}">${list.map(g=>`<a class="cell-item ${g.media.length?'':'noimg'}" href="#/slots/${g.id}">${esc(slotName(g))}</a>`).join('')}${add}</td>`;
    };
    $('#slotList').innerHTML=`<div class="sub">${gridToggle()} 顯示 ${shown.length} 款　·　灰字＝還沒有截圖</div>
      ${lines.length&&cols.length?`<div class="matrix-wrap"><table class="matrix ${adding?'adding':''}">
      <thead><tr><th class="rowh">玩法</th>${cols.map(v=>`<th>${v===null?'＋ 新遊戲商':esc(v)}</th>`).join('')}</tr></thead>
      <tbody>${lines.map(t=>`<tr><th class="rowh">${t===null?'＋ 新玩法':`${esc(t)}<span class="cnt">${shown.filter(g=>slotTags(g).includes(t)).length} 款</span>`}</th>${cols.map(v=>cell(t,v)).join('')}</tr>`).join('')}</tbody></table></div>`
      :`<article class="sl-empty">${games.length?'沒有符合條件的虎機':'還沒有紀錄，打開「編輯模式」點格子，或按右上角「新增試玩」'}</article>`}`;
    bindGrid(drawMatrix);
  }
  function draw(){
    if(f.mode==='矩陣') return drawMatrix();
    const groups=new Map();
    for(const g of games){
      if(!hit(g)) continue;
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
  const uniq=list=>[...new Set(list.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-TW'));
  const vendors=uniq([...db.games.map(x=>x.vendor),g.vendor]);
  const tags=uniq([...db.games.flatMap(x=>x.tags),...g.tags]);
  app.innerHTML=`<form class="sl spec">
  <div class="crumbs">${back} › ${fresh?'新增試玩':'編輯試玩'}</div>
  <div class="spec-head"><div class="form">
    <label for="slVendor">遊戲商</label><div class="inline"><select id="slVendor"></select></div>
    <label>玩法</label><div class="filters" id="slTags"></div>
    <label for="slName">遊戲名稱</label><input type="text" id="slName" name="name" value="${esc(g.name)}" placeholder="例如：Books of Xmas 4">
    <label for="slRelease">推出日期</label><input type="date" id="slRelease" name="release" value="${esc(g.release)}">
    <label for="slPlay">試玩日期</label><input type="date" id="slPlay" name="play" value="${esc(g.play)}">
  </div></div>
  <div class="blocks" id="mediaList"></div>
  <div class="addbar"><label class="btn">＋ 截圖或錄影<input type="file" multiple accept="image/*,video/mp4,video/webm,video/quicktime" hidden></label>
    <span>在頁面任何地方按 Ctrl+V 貼圖，或把檔案拖進來，會自動新增一個圖文區塊；第一張圖是封面</span></div>
  <h2>企劃觀察</h2><div class="sl-grid">${Object.entries(slotNotes).map(([k,v])=>`<label>${v}<textarea name="${k}" rows="3">${esc(g[k])}</textarea></label>`).join('')}</div>
  <h2>關聯虎機</h2><article><select id="slOther"><option value="">${others.length?'選擇其他玩過的虎機':'新增另一款虎機後即可關聯'}</option></select><div id="slLinks"></div></article>
  <div class="savebar"><span class="hint">所有欄位都可以留空，按「儲存到本機」才會存檔</span>
    ${fresh?'':'<button class="btn danger" type="button" id="slDelete">刪除這筆紀錄</button>'}
    <a class="btn" href="${fresh?'#/slots':'#/slots/'+g.id}">取消</a>
    <button class="btn primary" type="button" id="slSave">儲存到本機</button></div></form>`;
  const form=$('form.sl');
  form.oninput=()=>S.dirty=true;
  function drawVendor(){
    $('#slVendor').innerHTML=`<option value="">— 選擇遊戲商 —</option>${vendors.map(v=>`<option value="${esc(v)}" ${v===g.vendor?'selected':''}>${esc(v)}</option>`).join('')}<option value="__add">＋ 新增遊戲商…</option>`;
  }
  drawVendor();
  $('#slVendor').onchange=async e=>{
    if(e.target.value!=='__add'){g.vendor=e.target.value;return;}
    const n=await askText('','',{title:'新增遊戲商',okText:'新增',placeholder:'遊戲商名稱'});
    if(n){g.vendor=n;S.dirty=true;if(!vendors.includes(n))vendors.push(n);}
    drawVendor();
  };
  function drawTags(){
    $('#slTags').innerHTML=tags.map(t=>`<button type="button" class="chip ${g.tags.includes(t)?'on':''}" aria-pressed="${g.tags.includes(t)}">${esc(t)}</button>`).join('')+'<button type="button" class="chip add">＋ 新增玩法</button>';
    $$('#slTags .chip').forEach((c,i)=>c.onclick=async()=>{
      if(i<tags.length){
        g.tags=g.tags.includes(tags[i])?g.tags.filter(t=>t!==tags[i]):[...g.tags,tags[i]];
      }else{
        const n=await askText('可以一次輸入多個，用逗號或頓號分隔。','',{title:'新增玩法',okText:'新增',placeholder:'例如：WAYS、集收'});
        const add=(n||'').split(/[,，、\n]/).map(t=>t.trim()).filter(Boolean);
        if(!add.length)return;
        for(const t of add){if(!tags.includes(t))tags.push(t);if(!g.tags.includes(t))g.tags.push(t);}
      }
      S.dirty=true;drawTags();
    });
  }
  drawTags();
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
    g.media.forEach((m,i)=>{
      const row=document.createElement('div');
      row.className='block pair';
      row.innerHTML=`<span class="blk-kind">圖文區塊${m===g.media.find(x=>!x.video)?'・封面':''}</span>
        <div class="blk-tools"><button type="button" class="btn small" title="上移" ${i?'':'disabled'}>↑</button>
        <button type="button" class="btn small" title="下移" ${i<g.media.length-1?'':'disabled'}>↓</button>
        <button type="button" class="btn small danger" title="刪除區塊">✕</button></div>
        <div class="pairgrid"><div class="imgbox">${slotBlock(m,pending.has(m)?pending.get(m).url:slotUrl(m))}</div>
        <textarea rows="6" placeholder="右側說明：這個畫面在演什麼（支援 Markdown，選填）">${esc(m.caption)}</textarea></div>`;
      $('textarea',row).oninput=e=>m.caption=e.target.value;
      const [up,down,del]=$$('.blk-tools button',row);
      const move=d=>{[g.media[i],g.media[i+d]]=[g.media[i+d],g.media[i]];S.dirty=true;showMedia();};
      up.onclick=()=>move(-1);
      down.onclick=()=>move(1);
      del.onclick=async()=>{
        if(!await ask('截圖和說明會一起移除（按「儲存到本機」前都還能按取消復原）。',{title:'刪除這個區塊？',okText:'刪除',danger:true}))return;
        g.media.splice(g.media.indexOf(m),1);S.dirty=true;showMedia();
      };
      $('#mediaList').append(row);
    });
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
  form.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();};
  form.ondrop=e=>{if(e.dataTransfer.files.length){e.preventDefault();add(e.dataTransfer.files);}};
  if(fresh&&(g.vendor||g.tags.length)) $('#slName').focus({preventScroll:true});  // 從矩陣格子進來，直接打名稱
  else{form.tabIndex=-1;form.focus({preventScroll:true});}
  function pasteMedia(e){
    if(!form.inert && e.clipboardData.files.length){e.preventDefault();add(e.clipboardData.files);}
  }
  document.addEventListener('paste',pasteMedia);
  async function save(remove){
    const fields=new FormData(form);
    for(const [k,v] of fields) g[k]=v.trim();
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
  form.onsubmit=e=>e.preventDefault();
  $('#slSave').onclick=()=>save(false);
  if(!fresh)$('#slDelete').onclick=async()=>{if(await ask('刪除這筆紀錄與雙向關聯？本機附件檔會保留。',{danger:true})) save(true);};
}
