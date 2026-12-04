/* Navegação contínua: todas as seções permanecem sempre no documento. */
'use strict';
function go(id){
  const el=document.getElementById(id);if(!el)return;
  const reduced=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'});
}
(() => {
  const root=document.documentElement, ids=['visao-geral','flashcards','plano','pomodoro','fala-escrita','biblioteca','configuracoes'];
  const sections=ids.map(id=>document.getElementById(id)),names=['VISÃO GERAL','FLASHCARDS','PLANO DE ESTUDO','POMODORO','FALA & ESCRITA','BIBLIOTECA','CONFIGURAÇÕES'];
  if(sections.some(s=>!s))return;
  const nav=[...document.querySelectorAll('.nav-item[data-page]')], rail=[...document.querySelectorAll('.progress-rail a')],sidebar=document.querySelector('.sidebar');
  const media=window.matchMedia?matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
  const lite=()=>root.classList.contains('lite');
  const theme=document.getElementById('theme-toggle'),meta=document.querySelector('meta[name="theme-color"]');
  function themeUI(){const light=root.dataset.theme==='light';theme.setAttribute('aria-label',light?'Ativar tema escuro':'Ativar tema claro');theme.setAttribute('aria-pressed',String(light));theme.title=light?'Ativar tema escuro':'Ativar tema claro';if(meta){const value=getComputedStyle(root).getPropertyValue('--bg').trim();if(value)meta.content=value}}
  theme.addEventListener('click',()=>{root.dataset.theme=root.dataset.theme==='light'?'dark':'light';try{localStorage.setItem('orbit-theme',root.dataset.theme)}catch(e){}themeUI()});themeUI();
  // Monta todos os conteúdos uma única vez, em vez de alternar telas.
  ids.forEach(id=>pages[id]());
  const titles=sections.map(s=>s.querySelector('.page-heading,.page-intro')), bg=document.getElementById('saturn-image');
  const state3d=window.orbitScroll={progress:0,velocity:0,active:ids[0],fps:0,webgl:'carregando'};
  let positions=[],titleBoxes=[],dirty=true,current=Math.max(0,window.scrollY||0),velocity=0,active=-1,frame=0,lastDebug=0,started=false,lastUpdate=0;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function measure(){
    if(innerWidth<=720){const h=Math.ceil(sidebar.getBoundingClientRect().height);root.style.setProperty('--mobile-nav-height',h+'px');root.style.setProperty('--sticky-offset',(h+56)+'px')}
    else{root.style.removeProperty('--mobile-nav-height');root.style.removeProperty('--sticky-offset')}
    const offset=parseFloat(getComputedStyle(root).getPropertyValue('--sticky-offset'))||82,y=window.scrollY||0;
    positions=sections.map(s=>Math.max(0,s.getBoundingClientRect().top+y-offset));
    titleBoxes=titles.map(e=>{const r=e.getBoundingClientRect();return {top:r.top+y,height:r.height}});dirty=false;
  }
  if(window.ResizeObserver){const ro=new ResizeObserver(()=>{dirty=true});ro.observe(sidebar);sections.forEach(s=>ro.observe(s))}
  window.addEventListener('resize',()=>{dirty=true},{passive:true});
  function getProgress(y){for(let i=0;i<positions.length-1;i++){if(y<positions[i+1])return i+clamp((y-positions[i])/Math.max(1,positions[i+1]-positions[i]),0,1)}return 6}
  let reviewVersion='',customVersion='';
  function reviewKey(){return JSON.stringify([state.srs,state.newDays,state.custom])}
  function activate(i,updateUrl=true){
    if(i<0||i===active)return;const previous=active;active=i;state3d.active=ids[i];
    nav.forEach((n,j)=>{n.classList.toggle('active',j===i);if(j===i)n.setAttribute('aria-current','location');else n.removeAttribute('aria-current')});
    rail.forEach((n,j)=>{n.classList.toggle('active',j===i);if(j===i)n.setAttribute('aria-current','location');else n.removeAttribute('aria-current')});
    document.getElementById('crumb').textContent=names[i];
    if(innerWidth<=720){const n=nav[i],bar=n.parentElement,a=n.getBoundingClientRect(),b=bar.getBoundingClientRect();bar.scrollTo({left:bar.scrollLeft+a.left-b.left-(b.width-a.width)/2,behavior:media.matches?'auto':'smooth'})}
    if(i===1&&previous!==-1&&reviewVersion!==reviewKey()){pages.flashcards();reviewVersion=reviewKey();dirty=true}
    if(i===4&&previous!==-1&&practiceTab==='palavras'&&customVersion!==JSON.stringify(state.custom)){pages['fala-escrita']();customVersion=JSON.stringify(state.custom);dirty=true}
    if(i===6&&previous!==-1){pages.configuracoes();dirty=true}
    if(updateUrl&&location.hash!=='#'+ids[i])history.replaceState(history.state,'',location.pathname+location.search+'#'+ids[i]);
  }
  function locate(){const marker=innerHeight*.5;let found=0;for(let i=0;i<sections.length;i++){if(sections[i].getBoundingClientRect().top<=marker)found=i;else break}return found}
  // O rAF calcula o ponto central de cada viewport; nenhum observer oculta conteúdo.
  nav.forEach(n=>n.addEventListener('click',()=>go(n.dataset.page)));
  document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.go)));
  document.querySelector('.brand').addEventListener('click',e=>{e.preventDefault();go(ids[0])});
  rail.forEach((a,i)=>a.addEventListener('click',e=>{e.preventDefault();go(ids[i])}));
  const aliases={inicio:'visao-geral',revisar:'flashcards',foco:'pomodoro',pratica:'fala-escrita',config:'configuracoes'};
  let requested='';try{requested=decodeURIComponent(location.hash.slice(1))}catch(e){}requested=aliases[requested]||requested;
  requestAnimationFrame(()=>{measure();const i=ids.indexOf(requested);if(i>=0){sections[i].scrollIntoView({behavior:'auto',block:'start'});current=Math.max(0,window.scrollY||0);activate(i,false)}else activate(0,false);reviewVersion=reviewKey();customVersion=JSON.stringify(state.custom);started=true});
  const debug=new URLSearchParams(location.search).has('debug')?document.createElement('output'):null;
  if(debug){debug.className='orbit-debug';debug.setAttribute('aria-label','Diagnóstico da página');document.body.appendChild(debug)}
  setTimeout(()=>{if(state3d.webgl==='carregando')state3d.webgl='indisponível (imagem)'},8000);
  function update(time){
    frame=0;if(document.hidden)return;if(dirty)measure();
    const target=Math.max(0,window.scrollY||0),old=current;const elapsed=lastUpdate?clamp(time-lastUpdate,0,100):16.67;lastUpdate=time;current+=(target-current)*(1-Math.pow(.92,elapsed/16.67));velocity=velocity*.86+(current-old)*.14;
    const p=getProgress(current);state3d.progress=p;state3d.velocity=media.matches?0:velocity;
    if(started)activate(locate());
    if(!media.matches&&!lite()){
      const amount=clamp(target/Math.max(1,document.documentElement.scrollHeight-innerHeight),0,1);
      bg.style.transform=`translate3d(0,${(-amount*30).toFixed(1)}px,0) rotate(${(amount*.5).toFixed(2)}deg) scale(${(1+amount*.15).toFixed(3)})`;
      titleBoxes.forEach((b,i)=>{const top=b.top-target,bottom=top+b.height,entry=clamp((innerHeight-top)/(innerHeight*.32),0,1),exit=clamp((bottom+80)/180,0,1),visible=Math.min(entry,exit);titles[i].style.opacity=visible.toFixed(3);titles[i].style.transform=`translate3d(0,${((1-entry)*24-(1-exit)*12).toFixed(1)}px,0) scale(${(.97+visible*.03).toFixed(3)})`});
    }else{bg.style.transform='';titles.forEach(t=>{t.style.opacity='';t.style.transform=''})}
    if(debug&&time-lastDebug>150){debug.textContent=`scrollY: ${Math.round(target)}px\nseção: ${state3d.active}\nprogresso: ${(p+1).toFixed(2)} / 7\nFPS: ${state3d.fps||'—'}\nWebGL: ${state3d.webgl}\nmovimento reduzido: ${media.matches?'sim':'não'}`;lastDebug=time}
    frame=requestAnimationFrame(update);
  }
  function visibility(){root.classList.toggle('motion-paused',document.hidden);if(document.hidden){if(frame)cancelAnimationFrame(frame);frame=0;lastUpdate=0}else if(!frame){dirty=true;frame=requestAnimationFrame(update)}}
  document.addEventListener('visibilitychange',visibility);visibility();
})();
