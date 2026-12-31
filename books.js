import {unzipSync} from 'fflate'
import {initKf8File, initMobiFile} from '@lingo-reader/mobi-parser'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
import {WorkerMessageHandler} from 'pdfjs-dist/legacy/build/pdf.worker.mjs'
import {stories} from './stories.js'
globalThis.pdfjsWorker={WorkerMessageHandler}
export const formats='EPUB、TXT、PDF、MOBI、AZW3、AZW、DOCX、FB2、CBZ、HTML、HTM、MD'
export const limit=96*1024*1024
export function unbase(s) {
  const bin=atob(s), a=new Uint8Array(bin.length)
  for(let i=0;i<a.length;i++)a[i]=bin.charCodeAt(i)
  return a
}
export function base(a) {
  let s=''
  for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384))
  return btoa(s)
}
export function fail(msg){throw new Error(msg)}
function decode(buf){
  if(!buf)return ''
  const view=buf.subarray(0,150)
  const first=String.fromCharCode(...view)
  const enc=first.match(/(?:encoding|charset)=["']?([\w-]+)/i)?.[1]
  if(buf[0]===255&&buf[1]===254)return new TextDecoder('utf-16le').decode(buf)
  if(buf[0]===254&&buf[1]===255)return new TextDecoder('utf-16be').decode(buf)
  try{return new TextDecoder(enc||'utf-8',{fatal:true}).decode(buf)}
  catch{return new TextDecoder('gb18030').decode(buf)}
}
const xml=s=>new DOMParser().parseFromString(s,'application/xml')
const nodes=(d,name)=>Array.from(d?.getElementsByTagNameNS('*',name)||[])
const clean=s=>(s||'').replace(/\s+/g,' ').trim()
const label=(d,name)=>clean(nodes(d,name)[0]?.textContent)
const hd=/^(?:第[零〇一二两三四五六七八九十百千万廿壹贰叁肆伍陆柒捌玖拾\d０-９]+[卷章回篇节部集幕]|卷[一二三四五六七八九十\d]+|楔子|序言|引子|前言|尾声|后记|番外|序章|结语|chapter\s+\w+|prologue|epilogue)/i
function splitText(text,md=false){
  let parts=[], lines=[], title='', len=0
  function flush(){if(lines.length)parts.push({title:title||('正文'+(parts.length?' · '+(parts.length+1):'')),lines});lines=[];len=0}
  for(let l of text.split(/\r\n?|\n/)){
    l=l.trim()
    if(!l)continue
    if(l.length<72&&(hd.test(l)||md&&/^#{1,5}\s/.test(l))){
      flush();title=l.replace(/^#+\s+/,'');lines.push({h:title});continue
    }
    if(md)l=l.replace(/\*\*([^*]+)\*\*/g,'$1').replace(/!\[[^\]]*\]\(.*?\)/g,'')
    for(let j=0;j<l.length;j+=3000){
      if(len>14000){flush();title=''}
      let frag=l.slice(j,j+3000)
      lines.push(frag);len+=frag.length
    }
  }
  flush();return parts
}
function pathOf(base,src) {
  if(!src||/^(?:[a-z]+:|\/\/)/i.test(src))return ''
  let path=src.split(/[?#]/)[0]
  try{path=decodeURIComponent(path)}catch{}
  const out=path.startsWith('/')?[]:base.split('/').slice(0,-1)
  for(let s of path.split('/'))if(s==='..')out.pop();else if(s&&s!=='.')out.push(s)
  return out.join('/')
}
const imgtype=/\.(jpg|jpeg|gif|png|webp|avif|bmp)$/i
function archive(bytes,ext,urls){
  let size=0, count=0
  const entries=unzipSync(bytes,{filter:e=>{
    if(++count>18000)fail('压缩包内的文件过多')
    if(!(/\.(xml|rels|html?|xhtml|opf|ncx|xht|htm|fb2)$/i.test(e.name)||imgtype.test(e.name)))return false
    size+=e.originalSize
    if(size>180*1024*1024||e.originalSize>48*1024*1024)fail('解压后内容过大，请拆分成小文件')
    return true
  }})
  const names=Object.keys(entries)
  const text=p=>decode(entries[p])
  const cached=new Map()
  function img(p){
    if(!imgtype.test(p)||!entries[p])return ''
    if(!cached.has(p)){
      const type='image/'+p.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg')
      const u=URL.createObjectURL(new Blob([entries[p]],{type}))
      urls.push(u);cached.set(p,u)
    }
    return cached.get(p)
  }
  if(ext==='CBZ'){
    let pages=names.filter(n=>imgtype.test(n)&&!n.includes('__MACOSX')).sort((a,b)=>a.localeCompare(b,'zh',{numeric:true}))
    return {fixed:true,cover:img(pages[0]),parts:pages.map((p,i)=>({title:'第 '+(i+1)+' 页',load:()=>[{img:img(p)}]}))}
  }
  if(ext==='DOCX'){
    const rel=new Map(nodes(xml(text('word/_rels/document.xml.rels')),'Relationship').map(e=>[e.getAttribute('Id'),e.getAttribute('Target')]))
    let d=xml(text('word/document.xml')),parts=[],part
    for(const p of nodes(d,'p')){
      let s=nodes(p,'t').map(t=>t.textContent).join('').trim()
      let style=nodes(p,'pStyle')[0]?.getAttribute('w:val')||''
      let heading=s&&s.length<72&&(hd.test(s)||/^(?:Heading[12]|[12]|标题[12])$/i.test(style))
      if(!part||heading||part.lines.length>450){
        part={title:heading?s:'正文 '+(parts.length+1), lines:[]}
        parts.push(part)
      }
      if(s)part.lines.push(heading?{h:s}:s)
      for(const pic of nodes(p,'blip')){
        const url=img(pathOf('word/document.xml',rel.get(pic.getAttribute('r:embed'))))
        if(url)part.lines.push({img:url})
      }
    }
    return {parts:parts.filter(p=>p.lines.length)}
  }
  const opf=nodes(xml(text('META-INF/container.xml')),'rootfile')[0]?.getAttribute('full-path')||names.find(n=>/\.opf$/i.test(n))
  if(!opf)fail('找不到 EPUB 目录文件')
  const d=xml(text(opf)), items=nodes(d,'item')
  const files=new Map(items.map(e=>[e.getAttribute('id'),pathOf(opf,e.getAttribute('href'))]))
  const coverId=items.find(e=>/\bcover-image\b/.test(e.getAttribute('properties')))?.getAttribute('id')||
    nodes(d,'meta').find(e=>e.getAttribute('name')==='cover')?.getAttribute('content')||'cover'
  const cover=img(files.get(coverId))||img(names.find(n=>/(^|\/)cover\.(jpg|jpeg|png|webp)$/i.test(n)))
  const toc=new Map()
  const nav=items.find(e=>/\bnav\b/.test(e.getAttribute('properties')))
  if(nav){
    const path=files.get(nav.getAttribute('id')),navDoc=html(text(path))
    const root=navDoc.querySelector('nav[role=doc-toc],nav[epub\\:type=toc]')||navDoc
    for(const a of root.querySelectorAll('a[href]')){
      const ref=pathOf(path,a.getAttribute('href'))
      if(!toc.has(ref))toc.set(ref,clean(a.textContent))
    }
  }
  const ncx=names.find(n=>/\.ncx$/i.test(n))
  if(ncx)for(const pt of nodes(xml(text(ncx)),'navPoint')){
    const ref=pathOf(ncx,nodes(pt,'content')[0]?.getAttribute('src'))
    if(!toc.has(ref))toc.set(ref,label(pt,'text'))
  }
  const parts=[]
  for(const item of nodes(d,'itemref')){
    const path=files.get(item.getAttribute('idref'))
    if(!path||!entries[path])continue
    const preview=text(path).slice(0,12000)
    const h=preview.match(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/i)
    const title=toc.get(path)||clean(h?.[1].replace(/<[^>]*>/g,''))||(/cover/i.test(path)?'封面':'第 '+(parts.length+1)+' 节')
    parts.push({title:title.slice(0,120),load:()=>extract(html(text(path)).body,src=>img(pathOf(path,src)))})
  }
  return {title:label(d,'title'),author:nodes(d,'creator').map(e=>clean(e.textContent)).join(' / '),cover,parts}
}
// Parse untrusted markup in an inert template. Only text and local images reach the page.
function html(s){
  const t=document.createElement('template')
  t.innerHTML=s.replace(/<head\b[^>]*>[\s\S]*?<\/head>/ig,'')
  return {body:t.content,querySelector:q=>t.content.querySelector(q),querySelectorAll:q=>t.content.querySelectorAll(q)}
}
function extract(root,image=()=>null){
  const lines=[]
  let buf=''
  function flush(heading){
    const s=clean(buf);buf=''
    if(s)lines.push(heading?{h:s}:s)
  }
  function visit(n,depth){
    if(n.nodeType===3){buf+=n.nodeValue;return}
    if(depth>100)return
    const tag=n.localName?.toLowerCase()
    if(/^(script|noscript|iframe|style|object|embed|link|title|template|rt|form|audio|video|head)$/.test(tag)||n.hidden)return
    const block=/^(div|p|section|article|header|footer|aside|li|tr|h[1-6]|blockquote|br|hr|pre|figcaption|subtitle|poem|v)$/.test(tag)
    if(block)flush()
    if(tag==='img'||tag==='image'){
      const src=n.getAttribute('src')||n.getAttribute('xlink:href')||n.getAttribute('href')||n.getAttribute('l:href')||''
      const url=image(src)
      if(url){flush();lines.push({img:url})}
      else if(n.getAttribute('alt'))buf+=n.getAttribute('alt')
      return
    }
    for(const c of n.childNodes)visit(c,depth+1)
    if(block)flush(/^h[1-6]$/.test(tag))
    if(tag==='td')buf+=' '
  }
  visit(root,0);flush()
  return lines
}
function markup(s,ext){
  if(ext==='FB2'){
    const d=xml(s),data=new Map(nodes(d,'binary').map(e=>[e.id,e]))
    const parts=nodes(d,'body').map((b,i)=>({title:i?'附录 '+i:'正文',lines:extract(b,src=>{
      const e=data.get(src.slice(1)),type=e?.getAttribute('content-type')
      if(/^image\/(jpeg|gif|png|webp)$/i.test(type))return 'data:'+type+';base64,'+e.textContent.trim()
    })}))
    return {title:label(d,'book-title'),author:label(d,'author'),parts}
  }
  const lines=extract(html(s).body,src=>/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src)?src:null)
  const parts=[]
  for(const l of lines){
    if(l.h||!parts.length||parts.at(-1).lines.length>=400)parts.push({title:l.h||'正文 '+(parts.length+1),lines:[]})
    parts.at(-1).lines.push(l)
  }
  return {parts}
}
async function kindle(bytes,ext){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  const start=v.getUint32(78)
  if(v.getUint16(start+12))fail('无法打开受保护的 Kindle 文件')
  let kf=v.getUint32(start+36)>=8
  if(!kf){
    const records=v.getUint16(76)
    for(let i=2;i<records;i++){
      const offset=v.getUint32(78+8*i)
      if(offset+40>bytes.length||v.getUint32(offset+16)!==0x4d4f4249||v.getUint32(offset+36)!==8)continue
      if(v.getUint16(offset+12))fail('无法打开受保护的 Kindle 文件')
      kf=true;break
    }
  }
  const mobi=await (kf?initKf8File:initMobiFile)(bytes)
  let meta=mobi.getMetadata(),cover=''
  try{cover=mobi.getCoverImage()}catch{}
  const parts=mobi.getSpine().map((item,i)=>({
    title:'第 '+(i+1)+' 节',load:()=>{
      let str
      try{str=mobi.loadChapter(item.id)?.html||''}
      catch(error){
        // Some KF8 documents omit the optional head and linked styles.
        if(!kf||typeof mobi.loadText!=='function')throw error
        str=mobi.loadText(item)
      }
      return extract(html(str).body,src=>src.startsWith('blob:')?src:null)
    }
  }))
  return {title:meta.title,author:meta.author.join(' / '),cover,parts,destroy:()=>mobi.destroy()}
}
class Maps{async fetch({name}){return {cMapData:unbase(PDF_ASSETS[name+'.bcmap']),compressionType:1}}}
class Fonts{async fetch({filename}){return unbase(PDF_ASSETS[filename])}}
async function pdf(bytes){
  const task=getDocument({data:bytes.slice(),isEvalSupported:false,useWorkerFetch:false,CMapReaderFactory:Maps,StandardFontDataFactory:Fonts,maxImageSize:22000000})
  try{
    const doc=await task.promise
    const parts=Array.from({length:doc.numPages},(_,i)=>({title:'第 '+(i+1)+' 页'}))
    return {fixed:true,parts,doc,destroy:()=>task.destroy()}
  }catch(e){await task.destroy();fail(e.name==='PasswordException'?'请使用无密码的 PDF':'无法解析此 PDF')}
}
export async function parse(ext,bytes,id){
  let book,urls=[]
  const release=()=>urls.forEach(u=>URL.revokeObjectURL(u))
  try{
    if(ext==='短篇')book={parts:splitText(stories[id])}
    else if(['EPUB','DOCX','CBZ'].includes(ext))book=archive(bytes,ext,urls)
    else if(['TXT','MD'].includes(ext))book={parts:splitText(decode(bytes),ext==='MD')}
    else if(['HTML','HTM','FB2'].includes(ext))book=markup(decode(bytes),ext)
    else if(['MOBI','AZW','AZW3'].includes(ext))book=await kindle(bytes,ext)
    else if(ext==='PDF')book=await pdf(bytes)
    if(!book?.parts.length)fail('没找到可读内容，请检查格式或文件是否加密')
    book.close=()=>{release();return book.destroy?.()}
    return book
  }catch(e){release();throw e}
}
