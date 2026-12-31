import {zipSync,strToU8} from 'fflate'
import {parse,limit,formats,fail} from './books.js'
import {reflow} from './pdftext.js'
const escapeXML=s=>String(s??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const decl='<?xml version="1.0" encoding="utf-8"?>'
const xhtml=(title,content)=>decl+'<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN"><head><title>'+escapeXML(title)+'</title><style>body{line-height:1.8}p{text-indent:2em;margin:.5em 0}img{display:block;max-width:100%;height:auto;margin:1em auto}h1{font-size:1.35em}</style></head><body>'+content+'</body></html>'
function uid(){
  const a=crypto.getRandomValues(new Uint8Array(16))
  a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128
  return 'urn:uuid:'+Array.from(a,(v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('')
}
async function localImage(url){
  if(!/^(blob:|data:image\/)/i.test(url))return null
  const response=await fetch(url)
  const blob=await response.blob()
  const ext={'image/png':'png','image/jpeg':'jpg','image/gif':'gif'}[blob.type]
  if(ext)return {ext,type:blob.type,data:new Uint8Array(await blob.arrayBuffer())}
  const img=new Image();img.src=url;await img.decode()
  const c=document.createElement('canvas')
  const scale=Math.min(1,2600/Math.max(img.width,img.height))
  c.width=Math.max(1,img.width*scale);c.height=Math.max(1,img.height*scale)
  const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height)
  const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.9))
  return {ext:'jpg',type:'image/jpeg',data:new Uint8Array(await b.arrayBuffer())}
}
export async function convert(file,notify,options={}){
  const ext=file.name.split('.').pop().toUpperCase()
  if(!formats.split('、').includes(ext))fail('暂不支持这个文件格式')
  if(!file.size||file.size>limit)fail('文件为空或超过 96 MB')
  const stem=file.name.replace(/\.[^.]+$/,'')
  const book=await parse(ext,new Uint8Array(await file.arrayBuffer()))
  try{
    if(ext==='EPUB')return {file,original:true}
    if(ext==='PDF')Object.assign(book,await reflow(book.doc,notify,options))
    const title=book.title||stem
    const zip={mimetype:[strToU8('application/epub+zip'),{level:0}]}
    zip['META-INF/container.xml']=strToU8(decl+'<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
    const manifest=['<item id="nav" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav"/>']
    const spine=[],toc=[],images=new Map()
    let missing=0,size=0
    for(const [index,part] of book.parts.entries()){
      if(index%24===0){notify('正在转换 '+(index+1)+' / '+book.parts.length);await new Promise(r=>setTimeout(r,0))}
      const lines=part.lines||part.load()
      const body=[]
      for(const line of lines){
        if(typeof line==='string')body.push('<p>'+escapeXML(line)+'</p>')
        else if(line.h)body.push('<h1>'+escapeXML(line.h)+'</h1>')
        else if(line.img){
          if(!images.has(line.img)){
            const img=await localImage(line.img).catch(()=>null)
            if(!img){missing++;continue}
            const id='pic'+images.size,path=id+'.'+img.ext
            size+=img.data.length
            if(size>120*1024*1024)fail('图片过多，请先拆分文件')
            zip['EPUB/'+path]=[img.data,{level:0}]
            images.set(line.img,path)
            manifest.push('<item id="'+id+'" href="'+path+'" media-type="'+img.type+'"/>')
          }
          body.push('<img alt="插图" src="'+images.get(line.img)+'"/>')
        }
      }
      if(!body.length)continue
      const id='sec'+index,path=id+'.xhtml'
      zip['EPUB/'+path]=strToU8(xhtml(part.title,body.join('\n')))
      manifest.push('<item id="'+id+'" href="'+path+'" media-type="application/xhtml+xml"/>')
      spine.push('<itemref idref="'+id+'"/>')
      toc.push('<li><a href="'+path+'">'+escapeXML(part.title)+'</a></li>')
    }
    if(!spine.length)fail('没有可导出的章节')
    zip['EPUB/toc.xhtml']=strToU8(xhtml('目录','<nav epub:type="toc"><h1>目录</h1><ol>'+toc.join('')+'</ol></nav>'))
    zip['EPUB/package.opf']=strToU8(decl+'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">'+uid()+'</dc:identifier><dc:title>'+escapeXML(title)+'</dc:title><dc:language>zh-CN</dc:language>'+(book.author?'<dc:creator>'+escapeXML(book.author)+'</dc:creator>':'')+'<meta property="dcterms:modified">'+new Date().toISOString().replace(/\.\d{3}Z$/,'Z')+'</meta></metadata><manifest>'+manifest.join('')+'</manifest><spine>'+spine.join('')+'</spine></package>')
    return {file:new File([zipSync(zip,{level:5})],stem+'.epub',{type:'application/epub+zip'}),missing,stats:book.stats}
  }finally{await book.close()}
}
