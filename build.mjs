import fs from 'node:fs'
import {build} from 'esbuild'
import {zipSync,zlibSync} from 'fflate'
import {crc32} from 'node:zlib'
const read=p=>fs.readFileSync(p,'utf8')
const out='docs/'
fs.mkdirSync(out,{recursive:true})
const assets={}
const pdf='node_modules/pdfjs-dist/'
for(const folder of ['cmaps','standard_fonts']){
  for(const f of fs.readdirSync(pdf+folder))if(!f.startsWith('LICENSE'))assets[f]=fs.readFileSync(pdf+folder+'/'+f).toString('base64')
}
// Some older books omit optional EXTH metadata. Stop on truncated KF8 text records.
const kindleCompatibility={name:'kindle-compatibility',setup(builder){
  builder.onLoad({filter:/mobi-parser.*index\.browser\.mjs$/},({path})=>({
    contents:read(path)
      .replace('this.exth.boundary','this.exth?.boundary')
      .replaceAll('const data = this.mobiFile.loadTextBuffer(index);',
        'const data = this.mobiFile.loadTextBuffer(index); if(!data.length)throw Error("电子书正文缺失");')
  }))
}}
const compiled=await build({entryPoints:['app.js'],plugins:[kindleCompatibility],write:false,bundle:true,minify:true,platform:'browser',format:'iife',target:['safari16','chrome110'],logOverride:{'empty-import-meta':'silent'},legalComments:'inline'})
const models=Object.fromEntries(['chi_sim','eng'].map(l=>[l,fs.readFileSync('node_modules/@tesseract.js-data/'+l+'/4.0.0_best_int/'+l+'.traineddata.gz').toString('base64')]))
const engine=read('node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js')
const script='const OCR_ENGINE='+JSON.stringify(engine)+',OCR_MODELS='+JSON.stringify(models)+',PDF_ASSETS='+JSON.stringify(assets)+';\n'+compiled.outputFiles[0].text
const num=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(type,bytes){
 const raw=Buffer.concat([Buffer.from(type),bytes])
 return Buffer.concat([num(bytes.length),raw,num(crc32(raw))])
}
let seed=6432
const noise=Buffer.from(Array.from({length:81*80},(_,i)=>i%81===0?0:((seed=seed*16807%2147483647)%256)))
const grain=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([num(80),num(80),Buffer.from([8,0,0,0,0])])),chunk('IDAT',zlibSync(noise)),chunk('IEND',Buffer.alloc(0))]).toString('base64')
const licenses=['fflate/LICENSE','pdfjs-dist/LICENSE','pdfjs-dist/cmaps/LICENSE','pdfjs-dist/standard_fonts/LICENSE_FOXIT','pdfjs-dist/standard_fonts/LICENSE_LIBERATION','@lingo-reader/mobi-parser/LICENSE','@lingo-reader/shared/LICENSE','events/LICENSE','path-browserify/LICENSE','sax/LICENSE.md'].map(f=>f+'\n'+read('node_modules/'+f)).join('\n\n')
const notices=licenses+'\nTesseract.js Core, Tesseract OCR and tessdata (chi_sim and eng), Apache-2.0\n'+read('node_modules/tesseract.js-core/LICENSE')
const html=read('index.html').replace('/*CSS*/',()=>read('style.css').replace('GRAIN',grain)).replace('/*JS*/',()=>script.replace(/<\/script/gi,'<\\/script')).replace(/<\/body>(?=<\/html>\s*$)/,()=>'<template id="licenses">'+notices.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template></body>')
function offline(){
  const status=document.getElementById('offline')
  const hint=document.getElementById('install')
  const standalone=window.navigator.standalone||matchMedia('(display-mode: standalone)').matches
  const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
  if(ios&&!standalone){
    hint.hidden=false
    hint.querySelector('button').onclick=()=>hint.hidden=true
  }
  let running=false
  const worker=navigator.serviceWorker
  const check=async()=>{
    if(!worker?.controller)return false
    try{
      const res=await fetch('./suiye-cache-check',{cache:'no-store'})
      return res.ok&&(await res.text()).startsWith('suiye-offline-')
    }catch{return false}
  }
  async function prepare(){
    if(running)return
    running=true
    status.textContent='正在准备离线阅读…'
    status.dataset.state='pending'
    try{
      if(!worker)throw Error()
      const cached=await check()
      if(!cached){
        await Promise.race([(async()=>{
          await worker.register('./sw.js',{scope:'./',updateViaCache:'none'})
          await worker.ready
          for(let i=0;i<35;i++){
            if(await check())return
            await new Promise(r=>setTimeout(r,150))
          }
          throw Error()
        })(),new Promise((_,bad)=>setTimeout(()=>bad(Error()),20000))])
      }else if(navigator.onLine)worker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>{})
      status.textContent='仅本机保存 · 离线已就绪'
      status.dataset.state='ready'
    }catch{
      status.textContent='离线未就绪 · 联网后点此重试'
      status.dataset.state='failed'
    }finally{running=false}
  }
  status.onclick=()=>{if(status.dataset.state==='ready'){
    status.textContent='请保留原书，清除网站数据会移除书架'
    setTimeout(()=>{status.textContent='仅本机保存 · 离线已就绪'},3600)
  }else prepare()}
  window.addEventListener('online',()=>{if(status.dataset.state!=='ready')prepare()})
  if(worker)worker.addEventListener('controllerchange',()=>{if(!running)prepare()})
  document.getElementById('import').addEventListener('click',()=>{
    if(standalone&&navigator.storage?.persist)navigator.storage.persist().catch(()=>{})
  })
  prepare()
}
const head='<link rel="manifest" href="./manifest.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="随页"><meta name="theme-color" content="#f8f6ef"><link rel="apple-touch-icon" href="./icon.png"><link rel="icon" href="./icon.png">'
const css='body{font-size:16px}.start svg{display:none}.start{font-size:14px}.hint{font-size:14px}#offline{min-height:28px;font-size:14px}#offline[data-state=failed]{color:var(--accent)}#install{border:1px solid var(--line);background:var(--card);font-size:14px;padding:13px 16px;margin:0 0 16px;border-radius:14px;line-height:1.65}#install button{float:right;font-size:14px;color:var(--accent);min-height:26px;margin-left:10px}#install strong{display:block;margin-bottom:4px;font-size:16px}.hint{gap:5px}#bottom{gap:5px;padding-bottom:calc(var(--safe) + 8px)}'
const msg='<aside id="install" hidden><button>收起</button><strong>先添加到主屏幕，再导入书籍</strong>用 Safari 打开，点「共享」→「添加到主屏幕」。从新图标进入，等下方显示「离线已就绪」再选书。两个入口的书架可能不同。</aside>'
const page=html
  .replace('connect-src blob:', "connect-src 'self' blob:")
  .replace('img-src blob:',"img-src 'self' blob:")
  .replace('worker-src blob:',"worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'")
  .replace('</head>',head+'<style>'+css+'</style></head>')
  .replace('<div id="warning"',msg+'<div id="warning"')
  .replace('仅保存在本机 · 离线可读','<button id="offline" aria-live="polite">正在准备离线阅读…</button>')
  .replace('<script>',()=>'<script>/* suiye-offline-1.5.0 */('+offline.toString()+')();</script><script>')
fs.writeFileSync(out+'index.html',page)
for(const f of ['sw.js','manifest.webmanifest'])fs.copyFileSync(f,out+f)
fs.writeFileSync(out+'.nojekyll','')
const w=512,buf=Buffer.alloc(w*(1+w*3))
for(let y=0;y<w;y++)for(let x=0;x<w;x++){
  const dx=Math.abs(x-256)
  const page=dx>11&&dx<170&&y>164+66*((170-dx)/159)**2&&y<340+66*((170-dx)/159)**2
  const sun=dx**2+(y-147)**2<52**2
  const color=page?0xffefc9:sun?0xef9462:0x17483e
  buf.writeUIntBE(color,y*(1+w*3)+1+3*x,3)
}
fs.writeFileSync(out+'icon.png',Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([num(512),num(512),Buffer.from([8,2,0,0,0])])),chunk('IDAT',zlibSync(buf)),chunk('IEND',Buffer.alloc(0))]))
