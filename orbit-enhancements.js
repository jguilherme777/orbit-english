/* Orbit English — movimentos e cards pessoais. app.js e cards.js continuam independentes. */
'use strict';
(() => {
  const reduced = () => document.documentElement.classList.contains('lite') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const loader = $('#orbit-loader'), count = $('#loader-count'), bar = $('#loader-bar');
  const releaseLoader = () => { if (!loader || loader.classList.contains('is-done')) return; loader.classList.add('is-done'); setTimeout(() => loader.remove(), reduced() ? 0 : 520); };
  if (loader) {
    if (reduced()) releaseLoader();
    else {
      const begin = performance.now();
      const tick = time => { if (!loader.isConnected) return; const p = Math.min(1, (time - begin) / 1000), eased = 1 - Math.pow(1-p, 3); count.textContent = Math.round(eased * 100) + '%'; bar.style.transform = `scaleX(${eased})`; if (p < 1) requestAnimationFrame(tick); else releaseLoader(); };
      requestAnimationFrame(tick);
      setTimeout(releaseLoader, 3000); // segurança se a aba ficar suspensa
    }
  }

  // Uma máscara por linha deliberada, preservando os destaques e o layout.
  document.querySelectorAll('.page-heading h1,.page-intro h1').forEach(title => {
    const nodes = [...title.childNodes], fragments = []; let group = [];
    const push = () => { if (group.length) { fragments.push(group); group = []; } };
    nodes.forEach(node => { if (node.nodeName === 'BR') push(); else group.push(node); }); push();
    if (!fragments.length) return; title.replaceChildren();
    fragments.forEach((nodes, i) => { const mask = document.createElement('span'), inner = document.createElement('span'); mask.className='title-mask'; inner.className='title-inner'; inner.style.setProperty('--stagger', `${i*100}ms`); nodes.forEach(n=>inner.appendChild(n)); mask.appendChild(inner); title.appendChild(mask); });
  });

  // O observer apenas altera classes. O deslocamento/opacidade ficam no CSS.
  let observer = null;
  if ('IntersectionObserver' in window && !reduced()) {
    observer = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-visible'); observer.unobserve(e.target); } }), {threshold:.08});
    const scan = () => document.querySelectorAll('.page.active .stats .panel,.page.active .dashboard-grid .panel,.page.active .section-title,.page.active .content-grid > .panel,.page.active .library-link').forEach((el,i) => {
      if (el.dataset.motionObserved) return; el.dataset.motionObserved='1'; el.style.setProperty('--stagger', `${Math.min(i,4)*55}ms`); el.classList.add('reveal-pending'); observer.observe(el);
    });
    new MutationObserver(scan).observe(document.querySelector('main'), {childList:true,subtree:true}); scan();
  }
  if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
    document.addEventListener('pointermove', e => { const b=e.target.closest('.primary,.small-button'); if (!b) return; const r=b.getBoundingClientRect(); b.style.setProperty('--mag-x', `${Math.max(-3,Math.min(3,(e.clientX-r.left-r.width/2)*.035))}px`); b.style.setProperty('--mag-y', `${Math.max(-3,Math.min(3,(e.clientY-r.top-r.height/2)*.035))}px`); b.classList.add('magnetic'); }, {passive:true});
    document.addEventListener('pointerout', e => { const b=e.target.closest('.magnetic'); if(b && !b.contains(e.relatedTarget)) {b.classList.remove('magnetic');b.style.removeProperty('--mag-x');b.style.removeProperty('--mag-y');} });
  }
  const originalGo = go; let navigationToken = 0;
  go = function(page) {
    if (!pages[page]) return; const active=document.querySelector('.page.active'); const token=++navigationToken;
    if (!active || active.id===page || reduced()) { if(active)active.classList.remove('is-leaving'); originalGo(page); return; }
    active.classList.add('is-leaving');
    setTimeout(() => { if(token!==navigationToken)return; active.classList.remove('is-leaving'); window.scrollTo({top:0,behavior:'instant'}); originalGo(page); }, 180);
  };

  // A fala é sintetizada no aparelho, não cria nem envia arquivos de áudio.
  let voices=[];
  const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const getVoices = () => { if(canSpeak) voices=speechSynthesis.getVoices(); };
  if(canSpeak) { getVoices(); if(speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged',getVoices); }
  function voiceForEnglish() {
    const us=voices.filter(v=>/^en[-_]us$/i.test(v.lang));
    return us.find(v=>/natural|enhanced|neural|premium/i.test(v.name)) || us.find(v=>v.localService) || us[0] || null;
  }
  speak = function(text,rate=.9) {
    if(!canSpeak){notify('Áudio indisponível neste navegador.');return false;}
    try { getVoices(); const u=new SpeechSynthesisUtterance(String(text)); u.lang='en-US'; u.rate=rate; const v=voiceForEnglish(); if(v)u.voice=v; u.onerror=()=>notify('Não foi possível reproduzir o áudio neste navegador.'); speechSynthesis.cancel(); speechSynthesis.speak(u); return true; }
    catch(e){notify('Não foi possível reproduzir o áudio.');return false;}
  };
  const speechOf = c => c.custom ? c.fields[0] : c.type==='cloze' ? c.fields[0].replace(/\{\{c\d+::.*?\}\}/g,' blank ') : c.type==='listening' ? c.fields[0] : c.fields[0].replace(/<[^>]*>/g,' ');
  const norm = s => String(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US');
  const duplicate = (front,exceptId='') => CARDS.some(c => c.id!==exceptId && norm(c.custom?c.fields[0]:c.type==='listening'?c.fields[1]:c.fields[0])===norm(front));
  const parseTags = text => String(text||'').split(',').map(t=>t.trim()).filter(Boolean).slice(0,50);
  const tagsFor = c => Array.isArray(c.tags)?c.tags:typeof c.tags==='string'?parseTags(c.tags):[];
  const idFor = () => 'custom-'+Date.now()+'-'+Math.random().toString(36).slice(2,10);
  let editingId=null, modalOrigin=null;
  const modal=$('#card-modal'), form=$('#card-form'), error=$('#card-error');
  function openModal(id=null,values=null) {
    editingId=id; modalOrigin=document.activeElement;
    const c=state.custom.find(x=>x.id===id) || values || {};
    $('#modal-title').textContent=id?'Editar card':'Adicionar card';
    $('#card-front').value=c.word||''; $('#card-back').value=c.meaning||''; $('#card-example').value=c.context||''; $('#card-tags').value=tagsFor(c).join(', '); error.textContent=''; modal.hidden=false; document.body.style.overflow='hidden'; $('#card-front').focus();
  }
  function closeModal() { modal.hidden=true;document.body.style.overflow='';if(modalOrigin && modalOrigin.isConnected)modalOrigin.focus(); }
  $('#modal-close').onclick=closeModal;$('#modal-cancel').onclick=closeModal;
  modal.addEventListener('click',e=>{if(e.target===modal)closeModal()});
  modal.addEventListener('keydown',e=>{ if(e.key==='Escape'){e.preventDefault();closeModal();return} if(e.key!=='Tab')return;const focusable=[...modal.querySelectorAll('button,input,textarea')].filter(x=>!x.disabled);const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()} });
  function storeCustom(c,id=null) {
    const previous=state.custom.slice(), idx=id?state.custom.findIndex(x=>x.id===id):-1;
    if(id && idx<0)return false;
    if(idx>=0)state.custom[idx]={...state.custom[idx],...c,id}; else state.custom.push({...c,id:idFor()});
    if(!save()){state.custom=previous;return false;} syncCustom(); dashboard(); return true;
  }
  form.addEventListener('submit',e=>{
    e.preventDefault(); const word=$('#card-front').value.trim(),meaning=$('#card-back').value.trim(),context=$('#card-example').value.trim(),tags=parseTags($('#card-tags').value);
    if(!word||!meaning){error.textContent='Preencha o Front e o Back.';return;}
    if(duplicate(word,editingId||'')){error.textContent='Já existe um card com este Front.';return;}
    const isNew=!editingId; if(!storeCustom({word,meaning,context,tags},editingId))return;
    closeModal(); if($('#revisar').classList.contains('active'))renderReview(); if($('#pratica').classList.contains('active'))renderPractice();
    if(isNew){ if(speak(word))notify('Card salvo! O áudio usa a voz do navegador.'); }else notify('Card atualizado; seu histórico foi preservado.');
  });

  // TSV com campos entre aspas, incluindo tabulações e quebras de linha.
  const tsvField = x => `"${String(x??'').replace(/"/g,'""')}"`;
  function exportTSV() {
    if(!state.custom.length){notify('Não há cards pessoais para exportar.');return;}
    const rows=state.custom.map(c=>[c.word,c.meaning,tagsFor(c).map(t=>t.replace(/\s+/g,'_')).join(' ')].map(tsvField).join('\t'));
    download('orbit-cards-anki.tsv','#separator:tab\n#html:false\n#tags column:3\n'+rows.join('\n')+'\n','text/tab-separated-values;charset=utf-8');
    notify('TSV exportado. O campo Exemplo não está incluído.');
  }
  function parseTSV(raw) {
    raw=raw.replace(/^\uFEFF/,''); const lines=raw.split(/\r?\n/); while(lines[0]?.startsWith('#'))lines.shift(); raw=lines.join('\n');
    const rows=[];let row=[],field='',quoted=false,afterQuote=false;
    for(let i=0;i<raw.length;i++){const ch=raw[i];if(quoted){if(ch==='"'&&raw[i+1]==='"'){field+='"';i++}else if(ch==='"'){quoted=false;afterQuote=true}else field+=ch;}
      else if(ch==='"'&&!field&&!afterQuote)quoted=true;
      else if(ch==='\t'){row.push(field);field='';afterQuote=false;}
      else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&raw[i+1]==='\n')i++;row.push(field);if(row.some(x=>x.trim()))rows.push(row);row=[];field='';afterQuote=false;}
      else {if(afterQuote)throw Error('Formato TSV inválido após aspas.');field+=ch;}}
    if(quoted)throw Error('Campo com aspas não fechado.'); if(field||row.length){row.push(field);if(row.some(x=>x.trim()))rows.push(row);} return rows;
  }
  async function importTSV(file) {
    if(!file)return;if(file.size>5*1024*1024){notify('Arquivo maior que 5 MB.');return;}
    try { let rows=parseTSV(await file.text()); if(rows[0]&&norm(rows[0][0])==='front'&&norm(rows[0][1])==='back')rows.shift();
      const seen=new Set(CARDS.map(c=>norm(c.custom?c.fields[0]:c.type==='listening'?c.fields[1]:c.fields[0]))), add=[];let skipped=0;
      for(const row of rows){const word=(row[0]||'').trim(),meaning=(row[1]||'').trim(),key=norm(word);if(!word||!meaning||row.length>3||seen.has(key)){skipped++;continue}seen.add(key);const tags=(row[2]||'').split(/[\s,]+/).filter(Boolean).slice(0,50);add.push({id:idFor(),word,meaning,context:'',tags});}
      if(!add.length){notify(`Nenhum card importado; ${skipped} linha(s) ignorada(s).`);return;}
      const prev=state.custom.slice(); state.custom.push(...add);if(!save()){state.custom=prev;return}syncCustom();dashboard();renderReview();notify(`${add.length} card(s) importado(s); ${skipped} ignorado(s).`);
    }catch(e){notify('Não foi possível ler o TSV: '+e.message)}
  }
  function deleteCustom(id) {
    const index=state.custom.findIndex(c=>c.id===id);if(index<0||!confirm('Excluir este card e seu histórico de revisão?'))return;
    const previous=state.custom.slice(), oldSrs=state.srs[id]; state.custom.splice(index,1);delete state.srs[id];
    if(!save()){state.custom=previous;if(oldSrs)state.srs[id]=oldSrs;return}if(current?.id===id){current=null;revealed=false;session=false}syncCustom();dashboard();renderReview();notify('Card excluído.');
  }
  function personalList() {
    return `<div class="panel box" style="margin-top:14px"><div class="panel-label">SEUS CARDS <span>✦</span></div><h2 style="margin:14px 0">Biblioteca pessoal · ${state.custom.length}</h2><p class="muted">O TSV exporta Front, Back e Tags. O exemplo e o histórico ficam apenas no backup JSON.</p><div class="btn-row"><button class="primary" id="addCard">Adicionar card <span>＋</span></button><button class="secondary" id="exportTSV">Exportar TSV</button><label class="secondary" style="cursor:pointer">Importar TSV<input id="importTSV" type="file" accept=".tsv,.txt,text/tab-separated-values,text/plain" hidden></label></div><div class="personal-list">${state.custom.map(c=>`<div class="unit personal-card"><div class="personal-details"><b>${esc(c.word)}</b><br><small>${esc(c.meaning)}</small>${c.context?`<br><small>Ex.: ${esc(c.context)}</small>`:''}${tagsFor(c).length?`<br><small>Tags: ${esc(tagsFor(c).join(', '))}</small>`:''}</div><div class="personal-actions"><button class="secondary" data-edit-card="${esc(c.id)}">Editar</button><button class="secondary" data-delete-card="${esc(c.id)}">Excluir</button></div></div>`).join('')}</div>${!state.custom.length?'<p class="muted" style="margin-top:14px">Nenhum card pessoal ainda.</p>':''}</div>`;
  }
  // Monta as duas faces sem reexecutar renderReview ao revelar.
  function faces(c) {
    let front,back;
    if(c.custom){const source=state.custom.find(x=>x.id===c.id);front=`<div class="question">${esc(c.fields[0])}</div>`;back=`<div class="question">${esc(c.fields[0])}</div><div class="answer"><p>${esc(c.fields[2])}</p>${source?.context?`<div class="note">${esc(source.context)}</div>`:''}${source&&tagsFor(source).length?`<p class="muted" style="margin-top:12px">${esc(tagsFor(source).join(' · '))}</p>`:''}</div>`;}
    else {const was=revealed; revealed=false;front=content(c);revealed=true;back=content(c);revealed=was;const clean=s=>{const t=document.createElement('div');t.innerHTML=s;t.querySelectorAll('.btn-row').forEach(x=>x.remove());return t.innerHTML};front=clean(front);back=clean(back);}
    const audio=canSpeak?'<button type="button" class="secondary flash-audio" data-audio>♫ Ouvir em inglês</button>':'<p class="muted flash-audio">Áudio indisponível neste navegador.</p>';
    return `<div class="flash-scene flash-enter"><div class="flash-shell${revealed?' is-flipped':''}"><div class="flash-face flash-front" ${revealed?'aria-hidden="true" inert':''}>${front}${audio}</div><div class="flash-face flash-back" ${!revealed?'aria-hidden="true" inert':''}>${back}${audio}</div></div></div>`;
  }
  let reviewToken=0;
  renderReview=function(){
    reviewToken++;const due=dueCards().length,fresh=Math.min(newCards().length,availableNew()),optionsU=units.map((u,i)=>`<option value="${i+1}" ${filterUnit==i+1?'selected':''}>${String(i+1).padStart(2,'0')} · ${esc(u.title)}</option>`).join(''),optionsT=Object.entries(TYPES).map(([k,v])=>`<option value="${k}" ${filterType===k?'selected':''}>${v}</option>`).join('');
    const grades=[['again','De novo'],['hard','Difícil'],['good','Bom'],['easy','Fácil']];
    const ratings=current?grades.map(([k,v])=>`<button data-grade="${k}">${v}<small>${intervalText(schedule(state.srs[current.id],k,Date.now()),Date.now())}</small></button>`).join(''):'';
    const body=current?`<div class="pills"><span class="pill">${current.custom?'PESSOAL':String(current.unit).padStart(2,'0')+' · '+esc(units[current.unit-1].title)}</span><span class="pill alt">${TYPES[current.type]}</span></div>${faces(current)}<div id="revealArea" ${revealed?'hidden':''}><button class="primary" id="reveal">Mostrar resposta <span>→</span></button></div><div id="ratingArea" ${revealed?'':'hidden'}><p class="muted">Como foi sua lembrança? Avalie antes de avançar.</p><div class="rating">${ratings}</div></div><div class="btn-row"><button class="secondary" id="stopReview">Encerrar sessão</button></div>`:`<div class="review-card"><span class="eyebrow">REVISÃO INTELIGENTE</span><div class="question" style="margin-top:13px">${session?'Por enquanto, tudo em dia.':'O que vamos aprender hoje?'}</div><div class="subquestion">${due} para revisar agora · ${fresh} novos disponíveis hoje</div></div>${available()?'<button class="primary" id="startReview">Começar a estudar <span>↗</span></button>':'<p class="muted">Não há cartões disponíveis agora. Volte mais tarde ou ajuste os filtros.</p>'}`;
    $('#review').innerHTML=`<div class="content-grid"><div class="panel box"><div class="panel-label">SUA SESSÃO <span>✦</span></div><div class="controls"><label>Unidade<select id="unitFilter"><option value="all">Todas as unidades</option><option value="personal" ${filterUnit==='personal'?'selected':''}>Meus cards</option>${optionsU}</select></label><label>Tipo de cartão<select id="typeFilter"><option value="all">Todos os tipos</option>${optionsT}</select></label></div>${body}</div><div><div class="panel box"><div class="panel-label">COMO FUNCIONA <span>↗</span></div><h3>Primeiro, tente lembrar.</h3><p class="muted">Responda mentalmente ou em voz alta. Só então revele e avalie sua resposta.</p><h3>Depois, volte no momento certo.</h3><p class="muted">O intervalo muda conforme sua avaliação. Até ${MAX_NEW} cartões novos por dia; revisões vencidas têm prioridade.</p><div class="progress-line"><i style="width:${100*Object.keys(state.srs).length/CARDS.length}%"></i></div><p class="muted">${Object.keys(state.srs).length} de ${CARDS.length} cartões iniciados</p></div><div class="hint" style="margin-top:12px">✦ ${canSpeak?'O áudio usa a voz disponível no navegador; a pronúncia pode variar.':'Seu navegador não oferece áudio por voz sintetizada.'}</div></div></div>${personalList()}`;
    $('#unitFilter').onchange=e=>{filterUnit=e.target.value;current=null;session=false;renderReview()};$('#typeFilter').onchange=e=>{filterType=e.target.value;current=null;session=false;renderReview()};
    if($('#startReview'))$('#startReview').onclick=()=>{session=true;current=nextCard();revealed=false;renderReview()};
    if($('#stopReview'))$('#stopReview').onclick=()=>{current=null;revealed=false;session=false;renderReview();dashboard()};
    if($('#reveal'))$('#reveal').onclick=()=>{revealed=true;const shell=$('.flash-shell'),f=$('.flash-front'),b=$('.flash-back');shell.classList.add('is-flipped');f.setAttribute('aria-hidden','true');f.setAttribute('inert','');b.removeAttribute('aria-hidden');b.removeAttribute('inert');$('#revealArea').hidden=true;$('#ratingArea').hidden=false;};
    document.querySelectorAll('[data-audio]').forEach(b=>b.onclick=()=>{if(current)speak(speechOf(current),current.type==='listening'?1:.9)});
    document.querySelectorAll('[data-grade]').forEach(b=>b.onclick=()=>{if(!current||!revealed)return;const id=current.id,grade=b.dataset.grade,previous=state.srs[id],newCount=state.newDays[today()]||0,previousActivity=state.history[today()];if(!previous)state.newDays[today()]=newCount+1;state.srs[id]=schedule(previous,grade);state.history[today()]=true;if(!save()){if(previous)state.srs[id]=previous;else delete state.srs[id];state.newDays[today()]=newCount;if(previousActivity===undefined)delete state.history[today()];else state.history[today()]=previousActivity;return}document.querySelectorAll('[data-grade]').forEach(x=>x.disabled=true);const token=reviewToken,scene=$('.flash-scene');if(scene)scene.classList.add('flash-exit');const proceed=()=>{if(token!==reviewToken)return;revealed=false;current=nextCard();renderReview();dashboard()};if(reduced())proceed();else setTimeout(proceed,230)});
    $('#addCard').onclick=()=>openModal();$('#exportTSV').onclick=exportTSV;$('#importTSV').onchange=e=>{importTSV(e.target.files[0]);e.target.value=''};
    document.querySelectorAll('[data-edit-card]').forEach(b=>b.onclick=()=>openModal(b.dataset.editCard));document.querySelectorAll('[data-delete-card]').forEach(b=>b.onclick=()=>deleteCustom(b.dataset.deleteCard));
  };
  pages.revisar=renderReview;
  // A antiga tela de palavras continua funcional, mas passa pela mesma validação.
  document.addEventListener('click',e=>{if(e.target.id!=='addWord')return;e.preventDefault();e.stopImmediatePropagation();const word=$('#word').value.trim(),meaning=$('#meaning').value.trim(),context=$('#context').value.trim();if(!word||!meaning){notify('Preencha a palavra e o significado.');return}if(duplicate(word)){notify('Já existe um card com este Front.');return}if(storeCustom({word,meaning,context,tags:[]})){renderPractice();if(speak(word))notify('Card adicionado à revisão!')}},true);
})();

/* Tema e sistema solar: camadas independentes preservam o estudo e o Pomodoro. */
(() => {
  const root=document.documentElement, cosmos=document.getElementById('cosmos'), toggle=document.getElementById('theme-toggle');
  if(!cosmos||!toggle)return;
  const meta=document.querySelector('meta[name="theme-color"]');
  function themeUI(){const light=root.dataset.theme==='light';toggle.setAttribute('aria-label',light?'Ativar tema escuro':'Ativar tema claro');toggle.setAttribute('aria-pressed',String(light));toggle.title=light?'Ativar tema escuro':'Ativar tema claro';if(meta){const color=getComputedStyle(root).getPropertyValue('--bg').trim();if(color)meta.content=color;}}
  toggle.addEventListener('click',()=>{root.dataset.theme=root.dataset.theme==='light'?'dark':'light';try{localStorage.setItem('orbit-theme',root.dataset.theme)}catch(e){}themeUI()});
  themeUI();
  // Distribuição determinística para evitar reposicionamento aleatório a cada interação.
  let seed=314159;const rand=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646};
  function stars(id,n){const el=document.getElementById(id),frag=document.createDocumentFragment();for(let i=0;i<n;i++){const star=document.createElement('i');star.className='orbit-star';star.style.left=(rand()*100).toFixed(1)+'%';star.style.top=(rand()*100).toFixed(1)+'%';star.style.setProperty('--twinkle-duration',(3+rand()*6).toFixed(1)+'s');star.style.setProperty('--twinkle-delay',(-rand()*8).toFixed(1)+'s');frag.appendChild(star)}el.appendChild(frag)}
  stars('stars-far',28);stars('stars-near',12);
  const reduced=()=>root.classList.contains('lite')||(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
  let target=window.scrollY||0, current=target, frame=0;
  const supportsTimeline=!!(window.CSS&&CSS.supports&&CSS.supports('animation-timeline','scroll()'));
  function paintScroll(){
    frame=0;if(document.hidden||reduced())return;
    current+=(target-current)*.14;
    // O timeline nativo controla os anéis; o fallback usa esta variável com inércia.
    if(!supportsTimeline)cosmos.style.setProperty('--scroll-angle',(current*.13).toFixed(2)+'deg');
    else {const range=Math.max(1,document.documentElement.scrollHeight-window.innerHeight);cosmos.style.setProperty('--inertia-angle',((current-target)/range*360).toFixed(2)+'deg');}
    cosmos.style.setProperty('--parallax-far',(-Math.min(current*.025,35)).toFixed(1)+'px');
    cosmos.style.setProperty('--parallax-near',(-Math.min(current*.055,70)).toFixed(1)+'px');
    if(Math.abs(target-current)>.1)frame=requestAnimationFrame(paintScroll);
  }
  function queueScroll(){target=Math.max(0,window.scrollY||0);if(!frame&&!document.hidden&&!reduced())frame=requestAnimationFrame(paintScroll)}
  window.addEventListener('scroll',queueScroll,{passive:true});queueScroll();
  document.addEventListener('visibilitychange',()=>{root.classList.toggle('motion-paused',document.hidden);if(document.hidden&&frame){cancelAnimationFrame(frame);frame=0}else if(!document.hidden)queueScroll()});
  root.classList.toggle('motion-paused',document.hidden);
  const previousGo=go;let travelTimer=0;
  go=function(page){
    if(!pages[page])return;
    if(cosmos.dataset.page!==page){cosmos.dataset.page=page;cosmos.classList.remove('traveling');clearTimeout(travelTimer);if(!reduced()){void cosmos.offsetWidth;cosmos.classList.add('traveling');travelTimer=setTimeout(()=>cosmos.classList.remove('traveling'),1150)}}
    previousGo(page);
  };
})();
