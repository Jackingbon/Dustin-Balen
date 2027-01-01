// Dependency-free game logic smoke test using a small DOM/Canvas test double.
// Run: node tests/smoke.cjs
const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
let scheduled=[],now=0,positions=[],saved={},listeners={};
class El{
 constructor(id){this.id=id;this.hidden=false;this.disabled=false;this.textContent='';this.innerHTML='';this.style={};this.events={};this.classList={toggle(){}};}
 addEventListener(type,fn){this.events[type]=fn;}
 setAttribute(){}
 focus(){}
 querySelector(){return new El('label');}
 getBoundingClientRect(){return {left:0,top:0,width:1000,height:540};}
 click(){this.events.click({});}
}
const map=new Map(),get=id=>map.get(id)||map.set(id,new El(id)).get(id);
const drawing=new Proxy({canvas:get('field'),translate(x,y){positions.push({x,y});},createLinearGradient(){return {addColorStop(){}}},createRadialGradient(){return {addColorStop(){}}}},{get(o,k){return k in o?o[k]:()=>{};}});
get('field').getContext=()=>drawing;
const document={getElementById:get,addEventListener:(k,f)=>listeners[k]=f,fullscreenEnabled:false,hidden:false};
const window={addEventListener:(k,f)=>listeners[k]=f};
const sandbox={document,window,location:{protocol:'file:'},navigator:{},performance:{now:()=>now},devicePixelRatio:1,localStorage:{getItem:k=>saved[k]??null,setItem:(k,v)=>saved[k]=v},requestAnimationFrame:f=>scheduled.push(f),console,Math,ResizeObserver:class{observe(){}}};
vm.runInNewContext(fs.readFileSync(path.join(root,'game.js'),'utf8'),sandbox);
function step(n=1){for(let i=0;i<n;i++){now+=50;positions=[];let f=scheduled.shift();assert(f,'frame scheduled');f(now);}}
function clickBird(){const b=positions.find(b=>b.x>25&&b.x<975&&b.y>25&&b.y<515);if(!b)return false;get('field').events.pointerdown({button:0,pointerType:'mouse',clientX:b.x,clientY:b.y,preventDefault(){}});return true;}
assert.match(get('overlayTitle').innerHTML,/Dustin/);
get('primary').click();
assert.equal(get('overlay').hidden,true);
for(let stage=1;stage<=5;stage++){
 let attempts=0;
 while(get('overlay').hidden&&attempts++<1000){step();clickBird();}
 assert.equal(get('overlay').hidden,false,'stage result displayed');
 assert.match(get('overlayTitle').innerHTML,stage===5?/champion/i:/clear/i);
 assert.equal(get('stage').textContent,stage+' / 5');
 console.log('PASS: stage',stage,'cleared, score',get('score').textContent);
 if(stage<5)get('primary').click();
}
assert(Number(saved['dustin-balen.best'])>0);
get('primary').click();step(20);get('pause').click();
assert.equal(get('overlayTitle').innerHTML,'Paused');
const time=get('time').textContent;step(100);assert.equal(get('time').textContent,time);
get('primary').click();assert.equal(get('overlay').hidden,true);
step(800);assert.match(get('overlayTitle').innerHTML,/over/);
get('primary').click();step(10);
get('field').events.pointerdown({button:0,pointerType:'touch',clientX:990,clientY:530,preventDefault(){}});
assert.equal(get('score').textContent,'0000');
get('sound').click();assert.equal(saved['dustin-balen.muted'],'true');
const preventDefault=()=>{};
listeners.keydown({target:{closest:()=>false},key:'Escape',preventDefault});assert.match(get('overlayTitle').innerHTML,/Paused/);
console.log('PASS: pause/resume, game over, score persistence, sound preference, touch input.');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
assert.equal(manifest.name,'Dustin Balen');assert.equal(manifest.scope,'./');assert.equal(manifest.start_url,'./');
for(const icon of manifest.icons){const b=fs.readFileSync(path.join(root,icon.src));const sz=icon.sizes.split('x').map(Number);assert.equal(b.readUInt32BE(16),sz[0]);assert.equal(b.readUInt32BE(20),sz[1]);}
console.log('PASS: manifest scope, start URL and icon dimensions.');
