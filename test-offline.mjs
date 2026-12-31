import {createServer} from 'node:http'
import fs from 'node:fs'
import {webkit,chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const files={'/':'text/html','/index.html':'text/html','/icon.png':'image/png','/manifest.webmanifest':'application/manifest+json','/sw.js':'text/javascript'}
const url='http://127.0.0.1:18754/suiye-reader/'
let stopped=false,requests=[]
const server=createServer((req,res)=>{
 const name=req.url.split('?')[0].replace(/^\/suiye-reader\//,'/')
 if(req.method!=='GET')requests.push(req.method)
 if(!files[name]||stopped){res.writeHead(503);res.end();return}
 res.writeHead(200,{'Content-Type':files[name]})
 res.end(fs.readFileSync('docs'+(name==='/'?'/index.html':name)))
})
await new Promise(r=>server.listen(18754,'127.0.0.1',r))
console.log(url,(await fetch(url)).status)
async function test(engine){
 stopped=false
 const browser=await engine.launch(engine===webkit||process.platform!=='win32'?{headless:true}:{channel:'msedge',headless:true})
 try{
  const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1'})
  context.setDefaultTimeout(10000)
  const p=await context.newPage()
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))})
  p.on('pageerror',e=>console.log(e.message))
  await p.goto(url)
  await p.waitForSelector('#offline[data-state=ready]')
  await p.screenshot({path:'主屏幕安装-'+engine.name()+'.png'})
  await p.click('#install button')
  await p.setInputFiles('#files',{name:'离线测试.txt',mimeType:'text/plain',buffer:Buffer.from('第一章 开始\n第一页\n第二章 测试\n这段文字需要在离线后看到。')})
  await p.waitForSelector('a[download="离线测试.epub"]');await p.click('#options .solid')
  await p.click('#next');await p.click('#mark');await p.click('#back')
  await p.waitForSelector('#hero:has-text("第二章")')
  await p.close()
  stopped=true;await context.setOffline(true)
  const q=await context.newPage()
  await q.goto(url)
  await q.waitForSelector('#offline[data-state=ready]')
  await q.click('#hero')
  await q.waitForSelector('#mark.active')
  assert.ok((await q.innerText('article')).includes('这段文字需要在离线后看到'))
  await q.screenshot({path:'离线续读-'+engine.name()+'.png'})
  console.log(engine.name(),'offline reopen + resume + bookmark passed')
 }finally{await browser.close();stopped=false}
}
try{
 for(const engine of [chromium,webkit]){try{await test(engine)}catch(e){console.error(e.message);process.exitCode=1}}
 assert.deepEqual(requests,[])
}finally{if(process.argv.includes('--serve'))console.log('Serving',url);else server.close()}
