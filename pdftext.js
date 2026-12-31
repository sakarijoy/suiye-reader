import {gunzipSync} from 'fflate'
import {unbase,fail} from './books.js'
const normalize=s=>s.replace(/[\u0000-\u0008\u000b-\u001f\u00ad\u200b]/g,'').replace(/[ \t]+/g,' ').replace(/(?<=[\u3000-\u9fff，。、！？：；“”]) +(?=[\u3000-\u9fff，。、！？：；“”])/g,'').trim()
const heading=/^(?:第[零〇一二两三四五六七八九十百千\d０-９]+[章节回篇卷部幕]|[一二三四五六七八九十]+、|序言|前言|后记|尾声|译者序|引言|序章|chapter\s+\w+|prologue|epilogue)/i
const folio=/^[-—·•\s]*(?:第\s*)?\d{1,4}(?:\s*页)?[-—·•\s]*$/
const join=(a,b)=>/[a-z]-$/i.test(a)&&/^[a-z]/.test(b)?a.slice(0,-1)+b:a+(/[a-z0-9.,;:]$/i.test(a)&&/^[a-z0-9]/i.test(b)?' ':'')+b
const median=a=>a.length?a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]:0
function group(items,view){
  const fragments=[]
  for(const part of items){
    if(!part.str?.trim())continue
    const [, , , ,x,y]=part.transform
    const [left,top]=view.convertToViewportPoint(x,y)
    fragments.push({x:left,y:top,h:part.height||10,w:part.width,s:part.str})
  }
  fragments.sort((a,b)=>a.y-b.y||a.x-b.x)
  const groups=[]
  for(const f of fragments){
    let row=groups.at(-1)
    if(!row||Math.abs(f.y-row[0].y)>.38*Math.max(f.h,row[0].h))groups.push(row=[])
    row.push(f)
  }
  return groups.map(row=>{
    row.sort((a,b)=>a.x-b.x)
    const {x,y,h}=row[0]
    let s='',end=x
    for(const f of row){
      if(f.x-end>h*.21)s+=' '
      s+=f.s;end=f.x+f.w
    }
    return {s:normalize(s),x,y,h,end,edge:y<.1*view.height||y>.92*view.height}
  }).filter(r=>r.s)
}
function paragraphs(rows,repeat){
  const clean=rows.filter(r=>!r.edge||(!folio.test(r.s)&&!repeat.has(r.s)))
  const left=Math.min(...clean.map(r=>r.x))
  const right=Math.max(...clean.map(r=>r.end))
  const h=median(clean.map(r=>r.h))
  const step=median(clean.slice(1).map((r,i)=>r.y-clean[i].y))
  const out=[]
  let prev
  for(const r of clean){
    const head=r.s.length<65&&(heading.test(r.s)||r.h>h*1.28)
    const newPara=!prev||prev.head||head||r.x-left>h*1.15||r.y-prev.y>Math.max(step*1.43,h*2.4)||right-prev.end>h*1.8
    if(newPara)out.push({s:r.s,head})
    else out.at(-1).s=join(out.at(-1).s,r.s)
    prev={...r,head}
  }
  return out
}
function makeOCR(lang){
  const code=OCR_ENGINE+'\n'+String.raw`
let core,api
onmessage=async({data})=>{
  try{
    if(!core){
      core=await TesseractCore({printErr:()=>{}})
      core.FS.writeFile('/'+data.lang+'.traineddata',data.model)
      api=new core.TessBaseAPI()
      if(api.Init('/',data.lang,1)!==0)throw Error('无法加载本地文字识别模型')
      api.SetPageSegMode(3)
    }
    const ptr=core._malloc(data.pixels.length)
    let text=''
    try{
      core.HEAPU8.set(data.pixels,ptr)
      api.SetImage(ptr,data.w,data.h,1,data.w)
      api.SetSourceResolution(200)
      api.GetUTF8Text()
      text=api.GetTSVText(0)
      api.Clear()
    }finally{core._free(ptr)}
    postMessage({text})
  }catch(e){postMessage({error:String(e)})}
}
`
  const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
  const worker=new Worker(url)
  let initial=true
  return {
    async page(page){
      const base=page.getViewport({scale:1})
      const view=page.getViewport({scale:Math.min(3,1650/base.width,2400/base.height)})
      const c=document.createElement('canvas')
      c.width=Math.ceil(view.width);c.height=Math.ceil(view.height)
      const ctx=c.getContext('2d',{willReadFrequently:true})
      await page.render({canvasContext:ctx,viewport:view}).promise
      const w=c.width,h=c.height,pixels=new Uint8Array(w*h)
      const data=ctx.getImageData(0,0,w,h).data
      c.width=c.height=1
      let ink=0
      for(let i=0;i<pixels.length;i++){
        pixels[i]=(data[4*i]+data[4*i+1]*2+data[4*i+2])>>2
        if(pixels[i]<165)ink++
      }
      if(ink<90)return []
      const model=initial?gunzipSync(unbase(OCR_MODELS[lang])):null
      initial=false
      const text=await new Promise((res,rej)=>{
        worker.onmessage=({data})=>data.error?rej(Error('文字识别失败，请尝试电脑端转换')):res(data.text)
        worker.onerror=()=>rej(Error('此浏览器无法启动离线文字识别，请用电脑上的 Edge 或 Chrome'))
        worker.postMessage({model,lang,pixels,w,h},model?[model.buffer,pixels.buffer]:[pixels.buffer])
      })
      const rows=new Map()
      for(const l of text.split(/\r?\n/)){
        const a=l.split('\t')
        if(a[0]!=='5'||!a[11]?.trim())continue
        const key=a.slice(1,5).join('-')
        const x=+a[6],y=+a[7],end=x+(+a[8]),height=+a[9]
        if(!rows.has(key))rows.set(key,{s:'',x,y,end,h:height,edge:y<h*.085||y>h*.93})
        const row=rows.get(key)
        if(row.s&&x-row.end>height*.16)row.s+=' '
        row.s+=a[11];row.end=end;row.h=Math.max(row.h,height)
      }
      return [...rows.values()].map(r=>({...r,s:normalize(r.s)})).filter(r=>r.s&&!(r.edge&&/^[|｜\s\d.-]+$/.test(r.s)))
    },
    close(){worker.terminate();URL.revokeObjectURL(url)}
  }
}
export async function reflow(doc,notify,{lang='chi_sim',force=false,signal}={}){
  const pages=[],freq=new Map(),missed=[]
  let ocr,scans=0
  function check(){if(signal?.aborted)fail('已停止转换')}
  try{
    for(let i=1;i<=doc.numPages;i++){
      check()
      notify('正在提取正文　'+i+' / '+doc.numPages)
      if(i%4===1)await new Promise(r=>setTimeout(r,0))
      const page=await doc.getPage(i)
      try{
        let rows=[]
        try{rows=group((await page.getTextContent()).items,page.getViewport({scale:1}))}catch{}
        const raw=rows.map(r=>r.s).join('')
        const need=force||!rows.some(r=>!r.edge&&/[\p{L}\p{N}]/u.test(r.s))||/[\ufffd\ue000-\uf8ff]{2}/.test(raw)
        if(need){
          notify('正在识别扫描页　'+i+' / '+doc.numPages+'\\n请保持页面打开')
          ocr??=makeOCR(lang)
          const recognized=await ocr.page(page)
          if(recognized.length)rows=recognized
          scans++
        }
        for(const s of new Set(rows.filter(r=>r.edge&&r.s.length<60).map(r=>r.s)))freq.set(s,(freq.get(s)||0)+1)
        pages.push(rows)
      }finally{page.cleanup()}
    }
  }finally{ocr?.close()}
  check()
  const repeated=new Set([...freq].filter(([,n])=>n>=Math.max(3,doc.numPages*.28)).map(([s])=>s))
  let parts=[],part,len=0,count=0
  for(const [i,rows] of pages.entries()){
    const blocks=paragraphs(rows,repeated)
    if(!blocks.length){missed.push(i+1);continue}
    for(const [k,{s,head}] of blocks.entries()){
      if(!part||head||len>=12000){
        part={title:head?s:'正文 · 原书第 '+(i+1)+' 页',lines:[]}
        parts.push(part);len=0
      }
      if(!head&&k===0&&typeof part.lines.at(-1)==='string'&&!/[。？！…：；.!?）”」]$/.test(part.lines.at(-1)))part.lines[part.lines.length-1]=join(part.lines.at(-1),s)
      else part.lines.push(head?{h:s}:s)
      len+=s.length;count+=s.length
    }
  }
  if(!count)fail('未识别出可读文字，请检查扫描清晰度或更换识别语言')
  return {parts,stats:{count,scans,missed,total:pages.length}}
}
