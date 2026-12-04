/* Orbit English: janela contínua, scrollspy e órbitas com inércia. */
'use strict';
(() => {
  const root=document.documentElement, cosmos=document.getElementById('cosmos');
  const sections=['inicio','revisar','plano','foco','pratica','biblioteca','config'].map(id=>document.getElementById(id));
  const names=['VISÃO GERAL','FLASHCARDS','PLANO DE ESTUDO','POMODORO','FALA & ESCRITA','BIBLIOTECA','CONFIGURAÇÕES'];
  const hashes=['inicio','flashcards','plano','pomodoro','fala-escrita','biblioteca','configuracoes'];
  const nav=[...document.querySelectorAll('.nav-item[data-page]')];
  if(!cosmos||sections.some(s=>!s))return;
  const motionQuery=window.matchMedia?matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
  const prefersReduced=()=>!!motionQuery.matches;
  const isLite=()=>root.classList.contains('lite');
  const theme=document.getElementById('theme-toggle'),meta=document.querySelector('meta[name="theme-color"]');
  function themeUI(){const light=root.dataset.theme==='light';theme.setAttribute('aria-label',light?'Ativar tema escuro':'Ativar tema claro');theme.setAttribute('aria-pressed',String(light));theme.title=light?'Ativar tema escuro':'Ativar tema claro';if(meta){const color=getComputedStyle(root).getPropertyValue('--bg').trim();if(color)meta.content=color;}}
  theme.addEventListener('click',()=>{root.dataset.theme=root.dataset.theme==='light'?'dark':'light';try{localStorage.setItem('orbit-theme',root.dataset.theme)}catch(e){}themeUI()});themeUI();

  // Renderiza uma vez cada seção; o estado e os formulários não são recriados ao rolar.
  pages.inicio();pages.revisar();pages.plano();pages.foco();pages.pratica();pages.biblioteca();pages.config();
  const sectionByHash=hash=>{const key=decodeURIComponent((hash||'').replace(/^#/,''));let i=hashes.indexOf(key);if(i<0)i=sections.findIndex(s=>s.id===key);return i};
  const sidebar=document.querySelector('.sidebar');
  let layoutDirty=true,positions=[],active=-1,readyForSpy=false;
  function measure(){
    if(window.innerWidth<=720){const h=Math.ceil(sidebar.getBoundingClientRect().height);root.style.setProperty('--mobile-nav-height',h+'px');root.style.setProperty('--sticky-offset',(h+56)+'px');}
    else{root.style.removeProperty('--mobile-nav-height');root.style.removeProperty('--sticky-offset')}
    const offset=parseFloat(getComputedStyle(root).getPropertyValue('--sticky-offset'))||82;
    positions=sections.map(s=>Math.max(0,s.getBoundingClientRect().top+(window.scrollY||0)-offset));layoutDirty=false;
  }
  if(window.ResizeObserver){const ro=new ResizeObserver(()=>{layoutDirty=true});ro.observe(sidebar);sections.forEach(s=>ro.observe(s))}
  window.addEventListener('resize',()=>{layoutDirty=true},{passive:true});
  let reviewSignature='',customSignature='';
  function reviewKey(){return JSON.stringify([state.srs,state.newDays,state.custom])}
  function setActive(index,updateHash=true){
    if(index<0||index>=sections.length||index===active)return;
    const previous=active;active=index;
    sections.forEach((s,i)=>s.classList.toggle('active',i===index));
    nav.forEach((n,i)=>{n.classList.toggle('active',i===index);if(i===index)n.setAttribute('aria-current','location');else n.removeAttribute('aria-current')});
    if(window.innerWidth<=720){const n=nav[index],bar=n.parentElement,a=n.getBoundingClientRect(),b=bar.getBoundingClientRect();bar.scrollTo({left:bar.scrollLeft+a.left-b.left-(b.width-a.width)/2,behavior:prefersReduced()?'auto':'smooth'})}
    document.getElementById('crumb').textContent=names[index];cosmos.dataset.page=sections[index].id;
    // Sincroniza mudanças feitas em outra seção, sem destruir texto em edição.
    if(index===1&&previous!==-1&&reviewSignature!==reviewKey()){pages.revisar();reviewSignature=reviewKey();layoutDirty=true}
    if(index===4&&previous!==-1&&practiceTab==='palavras'&&customSignature!==JSON.stringify(state.custom)){pages.pratica();customSignature=JSON.stringify(state.custom);layoutDirty=true}
    if(index===6&&previous!==-1){pages.config();layoutDirty=true}
    if(updateHash){const hash='#'+hashes[index];if(location.hash!==hash)history.replaceState(history.state,'',location.pathname+location.search+hash)}
  }
  function findActive(){const anchor=window.innerHeight*.34;let found=0;for(let i=0;i<sections.length;i++){if(sections[i].getBoundingClientRect().top<=anchor)found=i;else break}setActive(found)}
  if('IntersectionObserver' in window){const spy=new IntersectionObserver(()=>{if(readyForSpy)findActive()},{root:null,rootMargin:'-25% 0px -55% 0px',threshold:0});sections.forEach(s=>spy.observe(s));}
  else window.addEventListener('scroll',()=>{if(readyForSpy)findActive()},{passive:true});
  // As chamadas dos botões do app passam agora a navegar pela janela.
  go=function(page){const i=sections.findIndex(s=>s.id===page);if(i<0)return;sections[i].scrollIntoView({behavior:prefersReduced()?'auto':'smooth',block:'start'});};
  document.querySelector('.brand').addEventListener('click',e=>{e.preventDefault();go('inicio')});
  window.addEventListener('hashchange',()=>{const i=sectionByHash(location.hash);if(i>=0)sections[i].scrollIntoView({behavior:prefersReduced()?'auto':'smooth',block:'start'})});
  const requested=sectionByHash(location.hash);
  requestAnimationFrame(()=>{measure();if(requested>=0){sections[requested].scrollIntoView({behavior:'auto',block:'start'});setActive(requested,false)}else setActive(0,false);reviewSignature=reviewKey();customSignature=JSON.stringify(state.custom);readyForSpy=true;});

  // Conteúdo reaparece quando entra novamente na janela; sem Observer fica sempre visível.
  if('IntersectionObserver' in window&&!prefersReduced()&&!isLite()){
    const reveal=new IntersectionObserver(entries=>entries.forEach(e=>e.target.classList.toggle('motion-in',e.isIntersecting)),{threshold:.05});
    function observeItems(){document.querySelectorAll('.page-heading,.page-intro,.section-title,.orbit-marquee,.stats>.panel,.dashboard-grid>.panel,.content-grid>.panel,.content-grid>div>.panel,.library-link,#review>.panel').forEach((el,i)=>{if(el.dataset.continuousObserved)return;el.dataset.continuousObserved='1';el.classList.add('motion-item');el.style.setProperty('--motion-delay',Math.min(i%4,3)*55+'ms');reveal.observe(el)})}
    observeItems();root.classList.add('continuous-ready');new MutationObserver(observeItems).observe(document.getElementById('main'),{childList:true,subtree:true});
  }

  let seed=314159;function random(){seed=seed*16807%2147483647;return (seed-1)/2147483646}
  function createStars(id,n){const el=document.getElementById(id),frag=document.createDocumentFragment();for(let i=0;i<n;i++){const x=document.createElement('i');x.className='orbit-star';x.style.left=(random()*100).toFixed(1)+'%';x.style.top=(random()*100).toFixed(1)+'%';x.style.setProperty('--twinkle-duration',(3+random()*6).toFixed(1)+'s');x.style.setProperty('--twinkle-delay',(-random()*8).toFixed(1)+'s');frag.appendChild(x)}el.appendChild(frag)}
  createStars('stars-far',28);createStars('stars-near',12);
  const stage=cosmos.querySelector('.cosmos-stage'),planes=[...cosmos.querySelectorAll('.solar-plane')],spins=[...cosmos.querySelectorAll('.scroll-rotation')],planets=[...cosmos.querySelectorAll('.planet')],tones=[...cosmos.querySelectorAll('.planet-tone')],traveler=cosmos.querySelector('.traveler');
  const far=document.getElementById('stars-far'),near=document.getElementById('stars-near');
  // Presets por seção: posição, raio, inclinação, orientação, órbita do viajante,
  // mistura violeta/ciano e ganhos independentes para os três anéis.
  const presets=[
    {x:0,y:0,scale:1,tilt:64,axis:-18,px:95,py:-45,color:.8,idle:[1,-.5,.4],gain:[.15,-.25,.4]},
    {x:-45,y:35,scale:1.12,tilt:57,axis:12,px:130,py:25,color:.12,idle:[-1,.8,.6],gain:[-.2,.20,.36]},
    {x:15,y:-35,scale:.88,tilt:69,axis:-8,px:-80,py:54,color:.65,idle:[.6,-.8,1],gain:[.16,-.23,.28]},
    {x:-70,y:-10,scale:1.18,tilt:61,axis:19,px:56,py:-90,color:.95,idle:[-.4,.3,-.6],gain:[-.14,.18,-.24]},
    {x:30,y:22,scale:.94,tilt:53,axis:-25,px:-110,py:-15,color:.15,idle:[1,.4,-.8],gain:[.21,.16,-.32]},
    {x:-20,y:-50,scale:1.05,tilt:72,axis:5,px:35,py:95,color:.9,idle:[-.5,-.8,.4],gain:[-.18,-.12,.25]},
    {x:50,y:18,scale:.8,tilt:58,axis:-32,px:-40,py:-95,color:.35,idle:[.3,.7,-.5],gain:[.12,.20,-.2]}
  ];
  const mix=(a,b,t)=>a+(b-a)*t,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function progressFor(y){if(positions.length!==sections.length)return 0;for(let i=0;i<positions.length-1;i++){if(y<positions[i+1])return i+clamp((y-positions[i])/Math.max(1,positions[i+1]-positions[i]),0,1)}return sections.length-1}
  function interpolate(p){const i=Math.floor(p),t=p-i,a=presets[i],b=presets[Math.min(i+1,presets.length-1)],out={};for(const key of ['x','y','scale','tilt','axis','px','py','color'])out[key]=mix(a[key],b[key],t);out.gain=a.gain.map((v,j)=>mix(v,b.gain[j],t));out.idle=a.idle.map((v,j)=>mix(v,b.idle[j],t));return out}
  const debug=new URLSearchParams(location.search).has('debug')?document.createElement('output'):null;
  if(debug){debug.className='orbit-debug';debug.setAttribute('aria-label','Diagnóstico de rolagem');document.body.appendChild(debug)}
  let target=Math.max(0,window.scrollY||0),current=target,velocity=0,angles=[0,0,0],frame=0,lastDebug=0,lastDraw='',lastFrameTime=0;
  function loop(time){
    frame=0;if(document.hidden)return;
    target=Math.max(0,window.scrollY||0);if(layoutDirty)measure();
    const before=current;current+=(target-current)*.08;const distance=current-before;
    velocity=velocity*.86+distance*.14;const p=progressFor(current),preset=interpolate(p),strength=prefersReduced()?.18:1;
    const dt=lastFrameTime?Math.min(50,Math.max(0,time-lastFrameTime))/1000:0;lastFrameTime=time;
    for(let i=0;i<3;i++)angles[i]=(angles[i]+((distance+velocity*.18)*preset.gain[i]+dt*preset.idle[i])*strength)%360;
    const signature=[current.toFixed(2),p.toFixed(4),...angles.map(v=>v.toFixed(2)),prefersReduced(),isLite()].join('|');
    if(signature!==lastDraw&&!isLite()){
      const rad=[.52,.74,.98];stage.style.transform=`translate3d(${preset.x.toFixed(1)}px,${preset.y.toFixed(1)}px,0) rotate(${(p*5).toFixed(2)}deg) scale(${preset.scale.toFixed(3)})`;
      planes.forEach((el,i)=>{el.style.transform=`rotateX(${preset.tilt.toFixed(2)}deg) rotateZ(${preset.axis.toFixed(2)}deg) scale(${rad[i]})`});
      spins.forEach((el,i)=>{el.style.transform=`rotate(${angles[i].toFixed(2)}deg)`});
      planets.forEach((el,i)=>{el.style.transform=`rotate(${-angles[i].toFixed(2)}deg)`});
      traveler.style.transform=`translate3d(${preset.px.toFixed(1)}px,${preset.py.toFixed(1)}px,0)`;
      tones.forEach((el,i)=>{el.style.opacity=String(i===1?1-preset.color:preset.color)});
      const parallax=prefersReduced()?0:1;far.style.transform=`translate3d(0,${(-current*.018*parallax%55).toFixed(1)}px,0)`;near.style.transform=`translate3d(0,${(-current*.045*parallax%90).toFixed(1)}px,0)`;
      lastDraw=signature;
    }
    if(debug&&time-lastDebug>100){debug.textContent=`scrollY: ${Math.round(target)}px\nprogresso: ${(p+1).toFixed(2)} / ${sections.length}\nseção: ${active>=0?sections[active].id:'inicio'}\nmovimento reduzido: ${prefersReduced()?'sim':'não'}`;lastDebug=time}
    frame=requestAnimationFrame(loop);
  }
  function visibility(){root.classList.toggle('motion-paused',document.hidden);if(document.hidden){if(frame)cancelAnimationFrame(frame);frame=0;lastFrameTime=0}else if(!frame){layoutDirty=true;lastDraw='';frame=requestAnimationFrame(loop)}}
  document.addEventListener('visibilitychange',visibility);visibility();
})();
