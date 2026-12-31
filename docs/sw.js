const root=new URL('./',self.location.href)
const prefix='suiye-offline-'+root.pathname+'-'
const VERSION=prefix+'1.4.0'
const shell=new URL('./index.html',root).href
async function install(){
  const cache=await caches.open(VERSION)
  const result=await fetch(root.href,{cache:'reload',credentials:'same-origin'})
  if(!result.ok||result.redirected||!result.headers.get('content-type')?.includes('text/html'))throw Error('无法获取书架')
  const text=await result.clone().text()
  if(!text.includes('name="suiye"')||!text.includes('suiye-offline-1.4.0')||!text.includes('</html>'))throw Error('阅读器文件不完整')
  const headers=new Headers({'Content-Type':'text/html; charset=utf-8'})
  for(const key of ['Content-Security-Policy','Referrer-Policy','X-Content-Type-Options'])if(result.headers.has(key))headers.set(key,result.headers.get(key))
  await cache.put(shell,new Response(text,{headers}))
  await Promise.all(['icon.png','manifest.webmanifest'].map(file=>cache.add(new URL(file,root).href).catch(()=>{})))
  await self.skipWaiting()
}
self.addEventListener('install',e=>e.waitUntil(install()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  await self.clients.claim()
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==VERSION)await caches.delete(key)
})()))
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url)
  if(u.origin!==root.origin||!u.pathname.startsWith(root.pathname)||e.request.method!=='GET')return
  const name=u.pathname.slice(root.pathname.length)
  if(name==='suiye-cache-check'){
    e.respondWith((async()=>{
      const cached=await (await caches.open(VERSION)).match(shell)
      return new Response(cached?VERSION:'',{headers:{'Cache-Control':'no-store'}})
    })());return
  }
  if((name===''||name==='index.html')&&e.request.mode==='navigate'){
    e.respondWith((async()=>{
      const c=await caches.open(VERSION)
      return (await c.match(shell))||fetch(e.request)
    })())
  }else if(['icon.png','manifest.webmanifest'].includes(name)){
    e.respondWith((async()=>await (await caches.open(VERSION)).match(e.request,{ignoreSearch:true})||fetch(e.request))())
  }
})
