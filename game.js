'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const canvas = $('field'), ctx = canvas.getContext('2d'), arena = $('arena');
  const STAGES = [
    {name:'Pine Valley',goal:8,time:35,speed:112,spawn:1.20,sky:['#83bed3','#e7d8a6'],far:'#8ba9a6',mid:'#577f79',near:'#274f52',grass:'#1b4040',sun:'#fff1bd'},
    {name:'Golden Marsh',goal:10,time:36,speed:144,spawn:1.02,sky:['#e7a36b','#f8d99d'],far:'#ba9a82',mid:'#8b7b65',near:'#52654d',grass:'#394c3d',sun:'#fff1b0'},
    {name:'Blue Ridge',goal:12,time:38,speed:177,spawn:.90,sky:['#607eae','#ced9db'],far:'#9cadd0',mid:'#546b91',near:'#344c6c',grass:'#273b54',sun:'#e9f0ff'},
    {name:'Crimson Pass',goal:14,time:39,speed:205,spawn:.82,sky:['#b86d80','#ffd1a4'],far:'#ba8f99',mid:'#795c7d',near:'#493d61',grass:'#362f4e',sun:'#ffe7ac'},
    {name:'Moonlit Coast',goal:16,time:42,speed:245,spawn:.72,sky:['#253b64','#7292b0'],far:'#55698e',mid:'#344d73',near:'#263a59',grass:'#1b2b43',sun:'#e4f1ec'}
  ];
  const store = {
    get(k,fallback){try{return localStorage.getItem('dustin-balen.'+k) ?? fallback;}catch{return fallback;}},
    set(k,v){try{localStorage.setItem('dustin-balen.'+k,String(v));}catch{}}
  };
  let best = Math.max(0,Math.floor(Number(store.get('best',0))||0));
  let muted = store.get('muted','false')==='true', audio;
  let width=900,height=500,dpr=1,mode='menu',stageIndex=0,score=0,hits=0,shots=0,totalHits=0,combo=0,time=STAGES[0].time,spawnIn=.2,clock=0;
  let birds=[],particles=[],floaters=[],keys=new Set(),aim={x:450,y:230,visible:false},last=performance.now(),hudTimer=0,deferredInstall=null;
  const random=(a,b)=>a+Math.random()*(b-a), clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
  const stage=()=>STAGES[stageIndex];
  function resize(){
    const bounds=arena.getBoundingClientRect(); const oldW=width,oldH=height;
    width=Math.max(1,bounds.width);height=Math.max(1,bounds.height);dpr=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    for(const bird of birds){bird.x*=width/oldW;bird.baseY*=height/oldH;bird.y*=height/oldH;}
    aim.x=clamp(aim.x*width/oldW,0,width);aim.y=clamp(aim.y*height/oldH,0,height);
    draw();
  }
  function updateHUD(){
    $('score').textContent=String(score).padStart(4,'0');$('best').textContent=String(best).padStart(4,'0');
    $('stage').textContent=(stageIndex+1)+' / '+STAGES.length;
    $('goal').textContent=hits+' / '+stage().goal+' birds';
    $('progress').style.width=100*hits/stage().goal+'%';
    const t=Math.max(0,Math.ceil(time));$('time').textContent=Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
    $('time').classList.toggle('danger',t<=8);
    $('location').textContent=stage().name.toUpperCase();
    $('combo').textContent=combo>=2?combo+' HIT STREAK · +'+((Math.min(combo-1,5))*2)+' BONUS':'';
    $('pause').disabled=mode!=='playing'&&mode!=='paused';
    $('pause').textContent=mode==='paused'?'▶':'Ⅱ';
    $('pause').setAttribute('aria-label',mode==='paused'?'Resume game':'Pause game');
  }
  function record(){if(score>best){best=score;store.set('best',best);}}
  function setSound(){ $('sound').querySelector('.tool-label').textContent=muted?'Sound off':'Sound on';$('soundIcon').textContent=muted?'♩':'♪';$('sound').setAttribute('aria-label',muted?'Unmute sound':'Mute sound');$('sound').title=muted?'Unmute sound':'Mute sound';}
  function unlockAudio(){if(muted)return;try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;audio??=new AC();if(audio.state==='suspended')audio.resume().catch(()=>{});}catch{}}
  function sfx(kind){
    if(muted||!audio||audio.state!=='running')return;
    try{
      // Short, synthesized arcade effects; no recordings, music, or external audio.
      const now=audio.currentTime, o=audio.createOscillator(), g=audio.createGain();
      const hit=kind==='hit', gold=kind==='gold', win=kind==='win';
      o.type=hit||gold||win?'sine':'triangle';o.frequency.setValueAtTime(gold?740:hit?500:win?620:125,now);o.frequency.exponentialRampToValueAtTime(gold?1250:hit?780:win?1020:55,now+.10);
      g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime(.10,now+.008);g.gain.exponentialRampToValueAtTime(.0001,now+.15);o.connect(g);g.connect(audio.destination);o.start(now);o.stop(now+.16);
    }catch{}
  }
  function showPanel({eyebrow,title,text,primary,secondary='',stats=false,hint=false}){
    $('overlayEyebrow').textContent=eyebrow;$('overlayTitle').innerHTML=title;
    $('overlayTitle').classList.toggle('compact',mode!=='menu');
    $('overlayText').textContent=text;$('primary').innerHTML=primary+' <span aria-hidden="true">▶</span>';
    $('secondary').textContent=secondary;$('secondary').hidden=!secondary;$('controlHint').hidden=!hint;
    $('panelStats').hidden=!stats;
    if(stats){const accuracy=shots?Math.round(totalHits/shots*100):0;$('panelStats').innerHTML='<div>Score<strong>'+score+'</strong></div><div>Accuracy<strong>'+accuracy+'%</strong></div>';}
    $('overlay').hidden=false;$('primary').focus({preventScroll:true});updateHUD();
  }
  function hidePanel(){ $('overlay').hidden=true;canvas.focus({preventScroll:true}); }
  function menu(){
    mode='menu';stageIndex=0;score=0;hits=0;shots=0;totalHits=0;combo=0;time=stage().time;birds=[];particles=[];floaters=[];aim.visible=false;
    showPanel({eyebrow:'THE SKY IS YOUR PLAYGROUND',title:'Dustin<br><em>Balen</em>',text:'Take aim. Hit flying birds. Master all five stages and beat your high score.',primary:'Play game',hint:true});
  }
  function startStage(index,newGame=false){
    if(newGame){score=0;shots=0;totalHits=0;}
    stageIndex=index;hits=0;combo=0;time=stage().time;spawnIn=.15;birds=[];particles=[];floaters=[];mode='playing';aim.visible=false;hidePanel();updateHUD();
  }
  function pause(){
    if(mode==='playing'){
      mode='paused';keys.clear();showPanel({eyebrow:'TAKE A BREATHER',title:'Paused',text:'Your score and time are safe. Ready when you are.',primary:'Resume game',secondary:'Main menu'});
    }else if(mode==='paused'){mode='playing';hidePanel();updateHUD();}
  }
  function complete(){
    record();combo=0;mode=stageIndex===STAGES.length-1?'won':'clear';sfx('win');
    if(mode==='won')showPanel({eyebrow:'ALL FIVE STAGES CLEARED',title:'Sky<br><em>champion!</em>',text:'Amazing work! You conquered every stage.',primary:'Play again',secondary:'Main menu',stats:true});
    else showPanel({eyebrow:stage().name.toUpperCase()+' CLEARED',title:'Stage <em>'+String(stageIndex+1)+'</em> clear!',text:'Next up: '+STAGES[stageIndex+1].name+'. Targets fly faster from here.',primary:'Next stage',secondary:'Main menu',stats:true});
  }
  function gameOver(){
    mode='over';record();combo=0;showPanel({eyebrow:'TIME IS UP',title:'Game<br><em>over</em>',text:'You reached stage '+(stageIndex+1)+'. Try again and beat your best!',primary:'Try again',secondary:'Main menu',stats:true});
  }
  function spawn(){
    const s=stage(),dir=Math.random()<.62?1:-1,r=clamp(Math.min(width,height)*.055,16,39)*random(.87,1.15);
    const gold=Math.random()<.18;
    // Keep flights within the visible sky and away from HUD overlays.
    const y=random(height*.15,height*.67);
    birds.push({x:dir===1?-r*2:width+r*2,y,baseY:y,r,dir,gold,speed:s.speed*clamp(width/850,.60,1.22)*random(.85,1.16)*(gold?1.11:1),phase:random(0,Math.PI*2),age:0,color:Math.floor(random(0,3))});
  }
  function fire(x,y){
    if(mode!=='playing')return;unlockAudio();shots++;
    let hitIndex=-1,bestDist=Infinity;
    birds.forEach((b,i)=>{
      const dx=(x-b.x)/(b.r*1.28+5),dy=(y-b.y)/(b.r*.94+5),distance=dx*dx+dy*dy;
      if(distance<=1&&distance<bestDist){hitIndex=i;bestDist=distance;}
    });
    if(hitIndex>=0){
      const b=birds.splice(hitIndex,1)[0];hits++;totalHits++;combo++;
      const points=(b.gold?20:10)+Math.min(combo-1,5)*2;score+=points;record();
      for(let i=0;i<16;i++){const a=random(0,Math.PI*2),v=random(28,125);particles.push({x:b.x,y:b.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:random(.3,.65),max:.65,size:random(2,6),color:b.gold?'#ffdc83':['#e9f2d8','#aacad3','#fff5da'][i%3]});}
      floaters.push({x:b.x,y:b.y-12,label:'+'+points,life:.9,color:b.gold?'#ffe095':'#ffffff'});
      sfx(b.gold?'gold':'hit');updateHUD();
      if(hits>=stage().goal)complete();
    }else{
      combo=0;floaters.push({x,y,label:'MISS',life:.45,color:'#ffe0cc'});sfx('miss');updateHUD();
    }
    particles.push({ring:true,x,y,life:.25,max:.25,size:8,color:'#fff5ce'});
  }
  function drawMountain(color,base,peaks){
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,height);
    ctx.lineTo(0,height*base);
    for(const [x,y]of peaks)ctx.lineTo(x*width,y*height);
    ctx.lineTo(width,height*base);ctx.lineTo(width,height);ctx.closePath();ctx.fill();
  }
  function pine(x,y,h,color){
    ctx.fillStyle=color;ctx.fillRect(x-h*.028,y-h*.02,h*.056,h*.13);
    ctx.beginPath();ctx.moveTo(x,y-h);for(let i=0;i<3;i++){ctx.lineTo(x+h*(.12+i*.042),y-h*(.61-i*.24));ctx.lineTo(x+h*(.055+i*.025),y-h*(.65-i*.22));}ctx.lineTo(x+h*.24,y);ctx.lineTo(x-h*.24,y);for(let i=2;i>=0;i--){ctx.lineTo(x-h*(.055+i*.025),y-h*(.65-i*.22));ctx.lineTo(x-h*(.12+i*.042),y-h*(.61-i*.24));}ctx.closePath();ctx.fill();
  }
  function cloud(x,y,s,alpha){
    ctx.fillStyle='rgba(255,255,255,'+alpha+')';ctx.beginPath();
    ctx.ellipse(x,y,s*1.3,s*.28,0,0,Math.PI*2);ctx.ellipse(x-s*.45,y-s*.13,s*.62,s*.35,0,0,Math.PI*2);ctx.ellipse(x+s*.13,y-s*.22,s*.62,s*.45,0,0,Math.PI*2);ctx.ellipse(x+s*.64,y-s*.09,s*.52,s*.29,0,0,Math.PI*2);ctx.fill();
  }
  function drawScenery(){
    const s=stage(),g=ctx.createLinearGradient(0,0,0,height);g.addColorStop(0,s.sky[0]);g.addColorStop(.75,s.sky[1]);g.addColorStop(1,s.sky[1]);ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
    const sx=width*.78,sy=height*.25,sr=Math.min(width,height)*.092;
    const glow=ctx.createRadialGradient(sx,sy,sr*.5,sx,sy,sr*2.5);glow.addColorStop(0,s.sun+'60');glow.addColorStop(1,s.sun+'00');ctx.fillStyle=glow;ctx.fillRect(0,0,width,height);
    ctx.fillStyle=s.sun;ctx.beginPath();ctx.arc(sx,sy,sr,0,Math.PI*2);ctx.fill();
    if(stageIndex===4){ctx.fillStyle='#e5f3f9';for(let i=0;i<23;i++){const x=((i*127+43)%997)/997*width,y=((i*71+29)%547)/547*height*.42;ctx.globalAlpha=.3+(i%3)*.2;ctx.fillRect(x,y,1.6,1.6);}ctx.globalAlpha=1;}
    for(let i=0;i<5;i++){const x=((i*width*.32+clock*(7+i%2*4))%(width+250))-125;cloud(x,height*(.13+(i%3)*.10),clamp(width*.062,30,82),stageIndex===4?.12:.30);}
    drawMountain(s.far,.80,[[.07,.52],[.13,.56],[.22,.39],[.30,.54],[.37,.48],[.47,.61],[.56,.42],[.64,.54],[.76,.43],[.88,.60],[.94,.49]]);
    drawMountain(s.mid,.89,[[.06,.68],[.15,.58],[.23,.67],[.35,.72],[.44,.57],[.53,.69],[.63,.62],[.72,.75],[.84,.58],[.94,.66]]);
    drawMountain(s.near,.98,[[.09,.84],[.19,.81],[.31,.9],[.45,.79],[.55,.85],[.65,.80],[.8,.89],[.92,.77]]);
    for(let i=0;i<34;i++){const x=(i+.15)*width/33;const y=height*(.91+.035*Math.sin(i*.71));const h=height*(.08+(i*37%11)*.007);pine(x,y,h,s.near);}
    ctx.fillStyle=s.grass;ctx.beginPath();ctx.moveTo(0,height*.93);ctx.quadraticCurveTo(width*.24,height*.89,width*.47,height*.94);ctx.quadraticCurveTo(width*.72,height*.98,width,height*.91);ctx.lineTo(width,height);ctx.lineTo(0,height);ctx.fill();
    for(let i=0;i<9;i++){const x=(i*.123+.015)*width,y=height*(.99-.018*(i%3));pine(x,y,height*(.12+.042*(i%4)),s.grass);}
  }
  function ellipse(x,y,rx,ry,fill,rot=0){
    ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(x,y,rx,ry,rot,0,Math.PI*2);ctx.fill();
  }
  function drawBird(b){
    const {x,y,r,dir,gold}=b,flap=Math.sin(b.age*12+b.phase),pal=gold?['#b87422','#ffcd64','#f7a83d','#fff0ac']:[['#486372','#92bfce','#597e92','#eff4df'],['#70493c','#d5a477','#a66b48','#fff1c9'],['#415a52','#81a78b','#567f67','#eaf0ca']][b.color||0];
    ctx.save();ctx.translate(x,y);ctx.scale(r*dir,r);
    ctx.globalAlpha=.17;ellipse(-.04,.38,1.0,.3,'#152c39');ctx.globalAlpha=1;
    // Tail feathers, wings, rounded body and head form an original cartoon bird.
    ctx.fillStyle=pal[0];ctx.beginPath();ctx.moveTo(-.52,-.05);ctx.lineTo(-1.26,-.26);ctx.lineTo(-1.06,.10);ctx.lineTo(-1.23,.30);ctx.lineTo(-.47,.22);ctx.closePath();ctx.fill();
    const wingTip=-.40-flap*.55;
    ctx.fillStyle=pal[2];ctx.beginPath();ctx.moveTo(-.4,.06);ctx.quadraticCurveTo(-.07,wingTip-.12,-.55,wingTip-.32);ctx.quadraticCurveTo(.46,wingTip,.50,.02);ctx.closePath();ctx.fill();
    ellipse(-.1,.08,.82,.42,pal[0],-.06);ellipse(-.03,.02,.76,.34,pal[1],-.06);
    ellipse(.21,.21,.48,.23,pal[3],-.10);
    const frontTip=.33+flap*.55;
    ctx.fillStyle=pal[2];ctx.beginPath();ctx.moveTo(.22,-.01);ctx.quadraticCurveTo(-.17,frontTip+.23,-.74,frontTip+.11);ctx.quadraticCurveTo(-.40,.03,-.12,-.14);ctx.closePath();ctx.fill();
    ctx.strokeStyle=pal[0];ctx.lineWidth=.045;ctx.beginPath();ctx.moveTo(-.27,.08);ctx.lineTo(-.48,frontTip*.65);ctx.stroke();
    ellipse(.58,-.11,.35,.34,pal[1]);ellipse(.65,-.04,.23,.23,pal[3]);
    ctx.fillStyle='#e9a951';ctx.beginPath();ctx.moveTo(.85,-.12);ctx.lineTo(1.18,-.03);ctx.lineTo(.86,.08);ctx.closePath();ctx.fill();
    ellipse(.72,-.19,.075,.082,'#142d36');ellipse(.744,-.217,.023,.023,'#fff');
    if(gold){ctx.strokeStyle='#fff1a6';ctx.lineWidth=.035;ctx.beginPath();ctx.arc(.04,.02,1.36,0,Math.PI*2);ctx.stroke();}
    ctx.restore();
  }
  function draw(){
    if(!width||!height)return;ctx.setTransform(dpr,0,0,dpr,0,0);drawScenery();
    if(mode==='menu'){
      for(const b of [{x:width*.15,y:height*.29,r:clamp(height*.055,16,37),dir:1,gold:false,age:clock,phase:2,color:1},{x:width*.86,y:height*.46,r:clamp(height*.075,19,44),dir:-1,gold:true,age:clock,phase:1,color:0},{x:width*.72,y:height*.15,r:clamp(height*.045,13,29),dir:1,gold:false,age:clock,phase:3,color:0}])drawBird(b);
    }
    for(const b of birds)drawBird(b);
    for(const p of particles){
      ctx.globalAlpha=clamp(p.life/p.max,0,1);
      if(p.ring){ctx.strokeStyle=p.color;ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,p.size+(1-p.life/p.max)*25,0,Math.PI*2);ctx.stroke();}
      else{ctx.fillStyle=p.color;ctx.beginPath();ctx.ellipse(p.x,p.y,p.size,p.size*.5,p.vx*.03,0,Math.PI*2);ctx.fill();}
    }
    for(const f of floaters){ctx.globalAlpha=Math.min(1,f.life*3);ctx.font='900 20px system-ui';ctx.textAlign='center';ctx.strokeStyle='#1c334c';ctx.lineWidth=4;ctx.strokeText(f.label,f.x,f.y);ctx.fillStyle=f.color;ctx.fillText(f.label,f.x,f.y);}
    ctx.globalAlpha=1;
    if(mode==='playing'&&aim.visible){ctx.strokeStyle='#152d3e';ctx.lineWidth=4;crosshair();ctx.strokeStyle='#fff6cf';ctx.lineWidth=1.6;crosshair();}
  }
  function crosshair(){const {x,y}=aim;ctx.beginPath();ctx.arc(x,y,13,0,Math.PI*2);ctx.moveTo(x-21,y);ctx.lineTo(x-9,y);ctx.moveTo(x+9,y);ctx.lineTo(x+21,y);ctx.moveTo(x,y-21);ctx.lineTo(x,y-9);ctx.moveTo(x,y+9);ctx.lineTo(x,y+21);ctx.stroke();}
  function frame(now){
    const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
    if(mode==='playing'||mode==='menu'){clock+=dt;}
    if(mode==='playing'){
      time-=dt;spawnIn-=dt;
      if(time<=0){time=0;gameOver();}
      else{
        if(spawnIn<=0){spawn();spawnIn=stage().spawn*random(.83,1.16);}
        for(const b of birds){b.age+=dt;b.x+=b.dir*b.speed*dt;b.y=b.baseY+Math.sin(b.age*2.3+b.phase)*b.r*.49;}
        birds=birds.filter(b=>b.x>-b.r*3&&b.x<width+b.r*3);
        const dx=(keys.has('arrowright')||keys.has('d')?1:0)-(keys.has('arrowleft')||keys.has('a')?1:0),dy=(keys.has('arrowdown')||keys.has('s')?1:0)-(keys.has('arrowup')||keys.has('w')?1:0);
        if(dx||dy){aim.visible=true;aim.x=clamp(aim.x+dx*dt*420,0,width);aim.y=clamp(aim.y+dy*dt*420,0,height);}
      }
      hudTimer+=dt;if(hudTimer>.1){hudTimer=0;updateHUD();}
    }
    if(mode!=='paused'){
      for(const p of particles){p.life-=dt;if(!p.ring){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=130*dt;}}
      particles=particles.filter(p=>p.life>0);
      for(const f of floaters){f.life-=dt;f.y-=27*dt;}floaters=floaters.filter(f=>f.life>0);
    }
    draw();requestAnimationFrame(frame);
  }
  function pointerPos(e){const rect=canvas.getBoundingClientRect();return {x:(e.clientX-rect.left)*width/rect.width,y:(e.clientY-rect.top)*height/rect.height};}
  canvas.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'||e.pointerType==='pen'){Object.assign(aim,pointerPos(e));aim.visible=true;}});
  canvas.addEventListener('pointerleave',()=>{aim.visible=false;});
  canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();canvas.focus({preventScroll:true});Object.assign(aim,pointerPos(e));aim.visible=e.pointerType!=='touch';fire(aim.x,aim.y);});
  document.addEventListener('keydown',e=>{
    if(e.target.closest('button,a')&&e.key!=='Escape')return;
    const k=e.key.toLowerCase();
    if(k==='escape'||k==='p'){e.preventDefault();pause();return;}
    if(mode!=='playing')return;
    if(['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d',' '].includes(k)){e.preventDefault();if(k===' '&&!e.repeat){aim.visible=true;fire(aim.x,aim.y);}else keys.add(k);}
  });
  document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='playing')pause();keys.clear();});
  window.addEventListener('blur',()=>{keys.clear();if(mode==='playing')pause();});
  $('primary').addEventListener('click',()=>{unlockAudio();if(mode==='paused')pause();else if(mode==='clear')startStage(stageIndex+1);else startStage(0,true);});
  $('secondary').addEventListener('click',menu);
  $('pause').addEventListener('click',pause);
  $('sound').addEventListener('click',()=>{muted=!muted;store.set('muted',muted);setSound();unlockAudio();});
  $('fullscreen').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{}});
  if(!document.fullscreenEnabled)$('fullscreen').hidden=true;
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('install').hidden=false;});
  $('install').addEventListener('click',async()=>{if(!deferredInstall)return;const event=deferredInstall;deferredInstall=null;$('install').hidden=true;try{await event.prompt();await event.userChoice;}catch{}});
  window.addEventListener('appinstalled',()=>{$('install').hidden=true;deferredInstall=null;});
  if('serviceWorker'in navigator&&['https:','http:'].includes(location.protocol))window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('Offline cache unavailable:',e)));
  if('ResizeObserver'in window)new ResizeObserver(resize).observe(arena);else window.addEventListener('resize',resize);
  setSound();resize();menu();requestAnimationFrame(frame);
})();
