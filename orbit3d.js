/* Saturno procedural em Three.js 0.170.0. A fotografia permanece como fallback. */
import * as THREE from 'three';
const root=document.documentElement,canvas=document.getElementById('saturn-canvas');
const bridge=window.orbitScroll;
if(canvas&&bridge)start().catch(error=>{console.warn('Orbit 3D indisponível:',error);root.classList.remove('webgl-ready');bridge.webgl='indisponível (imagem)';bridge.fps=0});
async function start(){
  const mobile=matchMedia('(max-width: 720px)').matches,reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let renderer,scene,camera,planet,rings,atmosphere,starLayers=[],moons=[],orbitGroup,globeGroup;
  let frame=0,lastTime=0,lastRender=0,fpsFrames=0,fpsStamp=0,disposed=false,contextLost=false;
  const resources=new Set(),track=x=>(resources.add(x),x);
  function visibleFallback(message){if(root.classList.contains('webgl-ready'))root.classList.remove('webgl-ready');bridge.webgl=message;bridge.fps=0}
  function sampleImage(){
    return new Promise(resolve=>{
      const img=new Image();let finished=false;const finish=x=>{if(finished)return;finished=true;clearTimeout(timer);resolve(x)};
      const timer=setTimeout(()=>finish(null),4000);
      img.onload=()=>{try{const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);const cx=Math.floor(c.width*.5),data=x.getImageData(cx,0,1,c.height).data,p=[];
        // Faixa vertical central; pixels quase pretos não definem as bandas.
        for(let y=Math.floor(c.height*.24);y<Math.floor(c.height*.78);y+=4){const i=y*4,r=data[i],g=data[i+1],b=data[i+2];if(Math.max(r,g,b)>48&&r+g+b>90)p.push([r,g,b])}
        if(p.length<8)return finish(null);const colors=[];for(let i=0;i<12;i++)colors.push(p[Math.floor(i*(p.length-1)/11)]);finish(colors);
      }catch(e){finish(null)}};img.onerror=()=>finish(null);img.src='assets/saturn.jpg';
    });
  }
  const sampled=await sampleImage();bridge.amostra=sampled?'imagem':'paleta padrão';
  const fallback=[[48,38,56],[116,78,53],[174,121,69],[228,178,101],[181,132,76],[92,73,66],[152,109,69],[224,168,94],[122,91,68],[63,55,66],[154,112,72],[210,158,86]];
  const colors=sampled||fallback;
  // Hash determinístico evita flicker ao recriar a textura.
  let seed=90210;const random=()=>{seed=seed*16807%2147483647;return(seed-1)/2147483646};
  function sphereTexture(){const c=document.createElement('canvas');c.width=1024;c.height=512;const ctx=c.getContext('2d');
    const image=ctx.createImageData(c.width,c.height);for(let y=0;y<c.height;y++){const phase=y/c.height*(colors.length-1),i=Math.floor(phase),t=phase-i,a=colors[i],b=colors[Math.min(i+1,colors.length-1)];
      const stripe=(Math.sin(y*.15)*.09+Math.sin(y*.051)*.08+Math.sin(y*.39)*.025),brightness=.56+stripe;
      for(let x=0;x<c.width;x++){const n=(random()-.5)*11,idx=(y*c.width+x)*4;for(let k=0;k<3;k++)image.data[idx+k]=Math.max(0,Math.min(255,(a[k]*(1-t)+b[k]*t)*brightness+n));image.data[idx+3]=255}}
    ctx.putImageData(image,0,0);const tx=track(new THREE.CanvasTexture(c));tx.colorSpace=THREE.SRGBColorSpace;tx.wrapS=THREE.RepeatWrapping;tx.anisotropy=mobile?1:4;return tx}
  function ringTexture(){const c=document.createElement('canvas');c.width=2048;c.height=1;const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,1);
    for(let x=0;x<c.width;x++){const u=x/(c.width-1),index=x*4;let light=.34+.17*Math.sin(u*88)+.13*Math.sin(u*239)+.09*Math.sin(u*601)+(random()-.5)*.13;light=Math.max(.16,Math.min(.95,light));
      im.data[index]=Math.round(230*light);im.data[index+1]=Math.round(184*light);im.data[index+2]=Math.round(126*light);let alpha=(u<.025||u>.985)?0:Math.min(1,u*12,(1-u)*16)*(.72+(random()-.5)*.18);
      if((u>.58&&u<.625)||(u>.28&&u<.288))alpha*=.07;im.data[index+3]=Math.round(255*alpha)}
    ctx.putImageData(im,0,0);const tx=track(new THREE.CanvasTexture(c));tx.colorSpace=THREE.SRGBColorSpace;return tx}
  const sphereMap=sphereTexture(),ringMap=ringTexture();
  try{renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false,powerPreference:'default'});const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');const gpu=info?String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)):'';const software=/swiftshader|llvmpipe|software/i.test(gpu);renderer.setPixelRatio(Math.min(devicePixelRatio||1,software?.35:mobile?1.25:2));renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;renderer.shadowMap.enabled=!software;renderer.shadowMap.type=THREE.PCFShadowMap;
    scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(43,innerWidth/innerHeight,.1,100);camera.position.set(0,2.7,8.8);
    scene.add(new THREE.AmbientLight(0x7e86bb,.58));const key=new THREE.DirectionalLight(0xffd7a0,3.0);key.position.set(-4,6,7);key.castShadow=true;key.shadow.mapSize.set(mobile?256:512,mobile?256:512);key.shadow.camera.left=-4;key.shadow.camera.right=4;key.shadow.camera.top=4;key.shadow.camera.bottom=-4;key.shadow.camera.near=.1;key.shadow.camera.far=30;key.shadow.bias=-.0003;scene.add(key);
    const rim=new THREE.DirectionalLight(0x4fd1ff,.65);rim.position.set(5,0,-5);scene.add(rim);
    globeGroup=new THREE.Group();scene.add(globeGroup);
    const sphereGeom=track(new THREE.SphereGeometry(1,mobile?32:64,mobile?24:48)),sphereMat=track(new THREE.MeshStandardMaterial({map:sphereMap,roughness:.88,metalness:.02}));planet=new THREE.Mesh(sphereGeom,sphereMat);planet.castShadow=true;planet.receiveShadow=true;globeGroup.add(planet);
    // O UV radial mapeia a imagem horizontal de 1px até o raio dos anéis.
    const inner=1.35,outer=2.62,ringGeom=track(new THREE.RingGeometry(inner,outer,mobile?96:192,3));const pos=ringGeom.attributes.position,uv=ringGeom.attributes.uv;
    for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),dist=Math.sqrt(x*x+y*y);uv.setXY(i,(dist-inner)/(outer-inner),(Math.atan2(y,x)+Math.PI)/(Math.PI*2))}uv.needsUpdate=true;
    const ringMat=track(new THREE.MeshStandardMaterial({map:ringMap,side:THREE.DoubleSide,transparent:true,alphaTest:.015,depthWrite:false,roughness:.92}));rings=new THREE.Mesh(ringGeom,ringMat);rings.rotation.x=-Math.PI/2;rings.receiveShadow=true;const tilt=new THREE.Group();tilt.rotation.z=THREE.MathUtils.degToRad(27);tilt.add(rings);globeGroup.add(tilt);
    // Sombra projetada leve também cobre o caso em que o renderizador é por software.
    const shadowMaterial=track(new THREE.ShaderMaterial({vertexShader:'varying vec2 p; void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'varying vec2 p;void main(){float strip=1.0-smoothstep(0.25,0.90,abs(p.y));float side=smoothstep(0.6,1.5,p.x);float fade=1.0-smoothstep(1.8,2.7,length(p));gl_FragColor=vec4(0.01,0.015,0.03,strip*side*fade*0.58);}',transparent:true,depthWrite:false,side:THREE.DoubleSide}));const shadow=new THREE.Mesh(ringGeom,shadowMaterial);shadow.rotation.x=-Math.PI/2;shadow.position.y=.01;shadow.renderOrder=2;tilt.add(shadow);
    const atmGeom=track(new THREE.SphereGeometry(1.045,mobile?28:48,mobile?20:32));const atmMat=track(new THREE.ShaderMaterial({uniforms:{tint:{value:new THREE.Color('#4fd1ff')},strength:{value:.35}},vertexShader:'varying vec3 n; varying vec3 v; void main(){vec4 p=modelViewMatrix*vec4(position,1.0); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); gl_Position=projectionMatrix*p;}',fragmentShader:'varying vec3 n; varying vec3 v; uniform vec3 tint; uniform float strength; void main(){float edge=pow(1.0-abs(dot(normalize(n),normalize(v))),3.0);gl_FragColor=vec4(tint,edge*strength);}',transparent:true,side:THREE.BackSide,depthWrite:false,blending:THREE.AdditiveBlending}));atmosphere=new THREE.Mesh(atmGeom,atmMat);globeGroup.add(atmosphere);
    orbitGroup=new THREE.Group();orbitGroup.rotation.set(.55,.1,.45);globeGroup.add(orbitGroup);
    for(let i=0;i<7;i++){const rx=2.9+i*.14,ry=rx*.79,points=[];for(let j=0;j<=128;j++){const q=j/128*Math.PI*2;points.push(new THREE.Vector3(Math.cos(q)*rx,Math.sin(q)*ry,0))}const geometry=track(new THREE.BufferGeometry().setFromPoints(points)),mat=track(new THREE.LineBasicMaterial({color:0x8b7cff,transparent:true,opacity:.15,depthWrite:false})),line=new THREE.Line(geometry,mat);orbitGroup.add(line);const moonGeom=track(new THREE.SphereGeometry(.045,mobile?8:12,mobile?6:10)),moonMat=track(new THREE.MeshStandardMaterial({color:0x4fd1ff,emissive:0x4fd1ff,emissiveIntensity:.3})),moon=new THREE.Mesh(moonGeom,moonMat);orbitGroup.add(moon);moons.push({mesh:moon,rx,ry,line,phase:i*1.7});}
    for(let layer=0;layer<3;layer++){const count=(mobile||software)?120+layer*40:320+layer*150,points=[];for(let i=0;i<count;i++){const z=2*random()-1,theta=random()*Math.PI*2,radius=18+layer*8+random()*6,h=Math.sqrt(1-z*z);points.push(radius*h*Math.cos(theta),radius*z,radius*h*Math.sin(theta))}const geom=track(new THREE.BufferGeometry());geom.setAttribute('position',new THREE.Float32BufferAttribute(points,3));const mat=track(new THREE.PointsMaterial({color:0xffffff,size:mobile?.055:.045,transparent:true,opacity:.35,depthWrite:false,sizeAttenuation:true})),stars=new THREE.Points(geom,mat);scene.add(stars);starLayers.push(stars)}
  }catch(e){dispose();throw e}
  const viewpoints=[{yaw:0,pitch:.23,r:9.1},{yaw:.28,pitch:.34,r:8.6},{yaw:-.38,pitch:.5,r:8.1},{yaw:.18,pitch:.15,r:8.9},{yaw:1.05,pitch:.5,r:8.5},{yaw:2.7,pitch:.3,r:9.1},{yaw:3.55,pitch:.36,r:9.5}];
  let lowFrames=0,startedAt=performance.now(),baseFov=43;const targetCamera=new THREE.Vector3(),targetAccent=new THREE.Color(),targetCyan=new THREE.Color(),accent=new THREE.Color(),cyan=new THREE.Color();let isLight=false;
  function readTheme(){const s=getComputedStyle(root);targetAccent.set(s.getPropertyValue('--accent').trim()||'#8B7CFF');targetCyan.set(s.getPropertyValue('--accent-2').trim()||'#4FD1FF');isLight=root.dataset.theme==='light';atmosphere.material.blending=isLight?THREE.NormalBlending:THREE.AdditiveBlending;atmosphere.material.needsUpdate=true}
  readTheme();accent.copy(targetAccent);cyan.copy(targetCyan);const themeObserver=new MutationObserver(readTheme);themeObserver.observe(root,{attributes:true,attributeFilter:['data-theme']});
  function resize(){const w=innerWidth,h=innerHeight,isPortrait=w/h<.8;renderer.setSize(w,h,false);camera.aspect=w/h;baseFov=isPortrait?56:43;camera.fov=baseFov;camera.updateProjectionMatrix();globeGroup.position.x=isPortrait?0:2.0;globeGroup.position.y=isPortrait?-.45:0;globeGroup.scale.setScalar(isPortrait?.87:1)}
  function toggleLite(){if(root.classList.contains('lite')){visibleFallback('modo leve (imagem)')}else if(!contextLost&&!disposed){bridge.webgl='ativo';if(!root.classList.contains('webgl-ready'))root.classList.add('webgl-ready')}}
  const liteObserver=new MutationObserver(toggleLite);liteObserver.observe(root,{attributes:true,attributeFilter:['class']});
  function contextLostHandler(e){e.preventDefault();contextLost=true;visibleFallback('contexto perdido (imagem)');if(frame)cancelAnimationFrame(frame);frame=0}
  canvas.addEventListener('webglcontextlost',contextLostHandler,false);
  function render(time){frame=0;if(disposed||contextLost||document.hidden)return;if(root.classList.contains('lite')){lastTime=time;frame=requestAnimationFrame(render);return}
    if(mobile&&time-lastRender<1000/30){frame=requestAnimationFrame(render);return}lastRender=time;const dt=lastTime?Math.min(.05,(time-lastTime)/1000):0;lastTime=time;
    const p=THREE.MathUtils.clamp(bridge.progress||0,0,6),i=Math.floor(p),fraction=p-i,a=viewpoints[i],b=viewpoints[Math.min(i+1,6)];
    const yaw=THREE.MathUtils.lerp(a.yaw,b.yaw,fraction),pitch=THREE.MathUtils.lerp(a.pitch,b.pitch,fraction),r=THREE.MathUtils.lerp(a.r,b.r,fraction)*(innerWidth/innerHeight<.8?1.17:1);
    targetCamera.set(Math.sin(yaw)*Math.cos(pitch)*r,Math.sin(pitch)*r,Math.cos(yaw)*Math.cos(pitch)*r);
    const damping=1-Math.exp(-dt*2.7);camera.position.lerp(targetCamera,damping);camera.lookAt(0,0,0);
    const wantedFov=baseFov+(reduced.matches?0:Math.min(2,Math.abs(bridge.velocity)*.025));const nextFov=THREE.MathUtils.lerp(camera.fov,wantedFov,Math.min(1,dt*2.5));if(Math.abs(nextFov-camera.fov)>.01){camera.fov=nextFov;camera.updateProjectionMatrix()}
    const speed=reduced.matches?.012:.045;planet.rotation.y+=dt*speed;globeGroup.rotation.y+=(dt*.012)+(reduced.matches?0:THREE.MathUtils.clamp(bridge.velocity,-20,20)*.00022);
    const wobble=reduced.matches?0:THREE.MathUtils.clamp(bridge.velocity,-20,20)*.0015;globeGroup.rotation.z=THREE.MathUtils.lerp(globeGroup.rotation.z,wobble,.07);
    accent.lerp(targetAccent,Math.min(1,dt*2));cyan.lerp(targetCyan,Math.min(1,dt*2));atmosphere.material.uniforms.tint.value.copy(cyan);atmosphere.material.uniforms.strength.value=isLight?.19:.37;
    moons.forEach((m,j)=>{const angle=m.phase+time*.00009*(j%2?-1:1)+p*.35;m.mesh.position.set(Math.cos(angle)*m.rx,Math.sin(angle)*m.ry,0);const focus=j===Math.round(p);const wanted=focus?1.8:1;m.mesh.scale.setScalar(THREE.MathUtils.lerp(m.mesh.scale.x,wanted,.08));m.mesh.material.color.copy(cyan);m.mesh.material.emissive.copy(focus?accent:cyan);m.mesh.material.emissiveIntensity=focus?.8:.2;m.line.material.color.copy(accent);m.line.material.opacity=focus?.45:.14});
    starLayers.forEach((s,j)=>{s.material.color.copy(j===1?cyan:accent);s.material.opacity=(isLight?.2:.36)+Math.sin(time*.0007+j*1.7)*.05;s.rotation.y+=dt*(j+1)*.001});
    renderer.render(scene,camera);fpsFrames++;if(time-fpsStamp>=1000){bridge.fps=Math.round(fpsFrames*1000/(time-fpsStamp));fpsFrames=0;fpsStamp=time;
      if(time-startedAt>5000&&bridge.fps<8)lowFrames++;else lowFrames=0;
      if(lowFrames>=3){visibleFallback('imagem (baixo desempenho)');dispose();return}}frame=requestAnimationFrame(render);
  }
  function visibility(){if(document.hidden){if(frame)cancelAnimationFrame(frame);frame=0;lastTime=0}else if(!frame&&!disposed&&!contextLost){lastTime=0;frame=requestAnimationFrame(render)}}
  function dispose(){if(disposed)return;disposed=true;if(frame)cancelAnimationFrame(frame);frame=0;for(const r of resources)if(r&&typeof r.dispose==='function')r.dispose();if(renderer)renderer.dispose();if(bridge)bridge.fps=0}
  function teardown(e){if(e.persisted)return;window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);canvas.removeEventListener('webglcontextlost',contextLostHandler);themeObserver.disconnect();liteObserver.disconnect();dispose()}
  window.addEventListener('resize',resize,{passive:true});document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',teardown,{once:true});resize();renderer.render(scene,camera);toggleLite();visibility();
}
