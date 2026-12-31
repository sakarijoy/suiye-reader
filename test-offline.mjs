import {createServer} from 'node:http'
import fs from 'node:fs'
import {webkit,chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const files={'/':'text/html','/index.html':'text/html','/icon.png':'image/png','/manifest.webmanifest':'application/manifest+json','/sw.js':'text/javascript'}
const url='http://127.0.0.1:18754/suiye-reader/'
let stopped=false,requests=[]
// Synthetic PDF with a ruled table and no text layer, generated offline.
function tablePDF(){
 const ops='2 w 60 130 480 480 re S 300 130 m 300 610 l S 60 370 m 540 370 l S\n'
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /Resources <<>> /MediaBox [0 0 600 800] /Contents 4 0 R >>',
  '<< /Length '+ops.length+' >>\nstream\n'+ops+'endstream'
 ]
 let bytes='%PDF-1.4\n',refs='0000000000 65535 f \n'
 for(const [i,obj] of objects.entries()){
  refs+=String(bytes.length).padStart(10,'0')+' 00000 n \n'
  bytes+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
 }
 return Buffer.from(bytes+'xref\n0 5\n'+refs+'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+bytes.length+'\n%%EOF\n')
}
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
  await q.click('#back')
  const titles=()=>q.locator('.caption').allTextContents()
  const choose=async label=>{
    await q.click('#sort')
    await q.locator('#options .option').filter({hasText:label}).click()
  }
  const countCopies=()=>q.evaluate(()=>new Promise(resolve=>{
    const req=indexedDB.open('SuiyeReader')
    req.onsuccess=()=>{
      const db=req.result,keys=db.transaction('library').objectStore('library').getAllKeys()
      keys.onsuccess=()=>{db.close();resolve(keys.result.filter(k=>k!=='index').length)}
    }
  }))
  await q.setInputFiles('#original-files',['版本10','版本2','另一册'].map(name=>({
    name:name+'.txt',mimeType:'text/plain',buffer:Buffer.from('第一章 开始\n测试正文')
  })))
  await q.waitForSelector('.caption:has-text("另一册")')
  assert.equal((await titles())[0],'离线测试')
  await choose('最近导入')
  assert.deepEqual((await titles()).slice(0,3),['另一册','版本2','版本10'])
  await choose('书名')
  const sorted=await titles()
  assert.ok(sorted.indexOf('版本2')<sorted.indexOf('版本10'))
  await choose('自定义顺序')
  await q.getByLabel('置顶《另一册》').click()
  await q.getByLabel('下移《另一册》').click()
  await q.click('.saveOrder')
  const order=await titles()
  assert.equal(order[1],'另一册')
  await q.reload()
  await q.waitForSelector('.caption')
  assert.deepEqual(await titles(),order)
  assert.ok((await q.innerText('#hero')).includes('离线测试'))
  assert.equal(await countCopies(),4)
  await q.click('#search');await q.fill('#query input','版本')
  await q.click('#layout');await q.click('#manage')
  await q.click('#selectAll')
  assert.equal(await q.locator('[aria-pressed=true]').count(),2)
  await q.click('#deleteSelected');await q.getByText('取消',{exact:true}).filter({visible:true}).click()
  assert.equal(await countCopies(),4)
  await q.click('#deleteSelected');await q.getByText('确认删除',{exact:true}).click()
  await q.waitForSelector('#manage')
  assert.equal(await countCopies(),2)
  assert.deepEqual(await titles(),order.filter(t=>!t.startsWith('版本')))
  await q.getByLabel('另一册 详情').click()
  await q.getByText('删除书籍',{exact:true}).click()
  await q.getByText('确认删除',{exact:true}).click()
  await q.waitForSelector('.caption:has-text("另一册")',{state:'detached'})
  await q.click('#layout');await q.setViewportSize({width:320,height:640})
  await q.screenshot({path:'书架排序-'+engine.name()+'.png'})
  assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth),320)
  await q.click('#manage')
  await q.locator('.open:has-text("山间来信")').click()
  await q.screenshot({path:'书架管理-'+engine.name()+'.png'})
  await q.click('#deleteSelected');await q.getByText('确认删除',{exact:true}).click()
  await q.waitForSelector('#manage')
  await q.reload();await q.waitForSelector('.caption')
  assert.equal((await titles()).length,3)
  assert.equal(await countCopies(),1)
  await q.click('#info');await q.getByText('恢复已删除的内置短篇').click()
  assert.equal((await titles()).length,4)
  await q.click('#hero');await q.waitForSelector('#mark.active')
  assert.ok((await q.innerText('article')).includes('这段文字需要在离线后看到'))
  console.log(engine.name(),'offline sort, selection, deletion, restore and retained bookmark passed')
  await q.click('#back')
  await q.setInputFiles('#files',{name:'table.pdf',mimeType:'application/pdf',buffer:tablePDF()})
  await q.waitForSelector('#options:has-text("已按原图保留 1 个带框表格")',{timeout:45000})
  await q.click('#options .solid')
  await q.waitForFunction(()=>document.querySelector('article img')?.naturalWidth>300)
  console.log(engine.name(),'table-only scan preserved offline')
 }finally{await browser.close();stopped=false}
}
try{
 for(const engine of [chromium,webkit]){try{await test(engine)}catch(e){console.error(e.message);process.exitCode=1}}
 assert.deepEqual(requests,[])
}finally{if(process.argv.includes('--serve'))console.log('Serving',url);else server.close()}
