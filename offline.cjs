// Simulated service-worker lifecycle and offline fetch smoke test.
// Run: node tests/offline.cjs
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),base='https://example.test/dustin-balen/',events={},cacheMap=new Map();
class FakeCache{
  constructor(){this.entries=new Map();}
  async addAll(urls){for(const url of urls){const pathname=new URL(url).pathname.slice(new URL(base).pathname.length),file=pathname||'index.html';assert(fs.existsSync(path.join(root,file)),'missing precache asset '+file);this.entries.set(url,new Response(fs.readFileSync(path.join(root,file))));}}
  async match(req,options={}){let u=typeof req==='string'?req:req.url;const found=this.entries.get(u);if(found)return found.clone();if(options.ignoreSearch){u=u.split('?')[0];const match=this.entries.get(u);if(match)return match.clone();}return undefined;}
  async put(req,res){this.entries.set(typeof req==='string'?req:req.url,res);}
}
let offline=true,claimed=false,skipped=false;
const caches={async open(name){if(!cacheMap.has(name))cacheMap.set(name,new FakeCache());return cacheMap.get(name);},async keys(){return [...cacheMap.keys()]},async delete(name){return cacheMap.delete(name);}};
const self={location:{href:base+'sw.js'},addEventListener:(e,f)=>events[e]=f,skipWaiting:async()=>{skipped=true},clients:{claim:async()=>{claimed=true}}};
const sandbox={URL,Response,self,caches,fetch:async()=>{if(offline)throw Error('offline');return new Response('online content');}};
vm.runInNewContext(fs.readFileSync(path.join(root,'sw.js'),'utf8'),sandbox);
async function life(event){let p;events[event]({waitUntil:v=>p=v});await p;}
async function request(url,mode='navigate'){let p;events.fetch({request:{url,method:'GET',mode},respondWith:v=>p=v});return await p;}
(async()=>{
 await caches.open('dustin-balen-old');await caches.open('unrelated-app');
 await life('install');assert(skipped);await life('activate');assert(claimed);assert(!(await caches.keys()).includes('dustin-balen-old'));assert((await caches.keys()).includes('unrelated-app'));
 const home=await request(base);assert.match(await home.text(),/Dustin Balen/);
 const privacy=await request(base+'privacy.html');assert.match(await privacy.text(),/Privacy Policy/);
 const js=await request(base+'game.js','cors');assert.match(await js.text(),/const STAGES/);
 assert.equal(await request('https://elsewhere.test/'),undefined);
 console.log('PASS: service worker precache file paths, activation and simulated offline navigation/assets at a GitHub Pages-style subpath.');
})().catch(e=>{console.error(e);process.exitCode=1});
