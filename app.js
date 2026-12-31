import {formats,parse,limit,fail} from './books.js'
import {startStore,saveIndex,putBook,getBook,removeBook,deleteBooks,native} from './store.js'
import {scene,icon} from './art.js'
import {convert} from './export.js'
const $=s=>document.querySelector(s)
const home=$('#home'),shelf=$('#shelf'), reader=$('#reader'),scroll=$('#scroll'),article=$('article'), options=$('#options')
const el=(tag,cls='',str='')=>{let n=document.createElement(tag);n.className=cls;n.textContent=str;return n}
const btn=(s,fn,cls='option')=>{let n=el('button',cls,s);n.onclick=fn;return n}
for(let n of document.querySelectorAll('[data-i]'))n.innerHTML=icon(n.dataset.i)
const sampleBooks=()=>['山间来信','渡船与猫','慢一分钟'].map((title,i)=>({id:'s'+i,title,author:'随页短篇',ext:'短篇',art:i,marks:[]}))
let state={books:sampleBooks(),size:20,line:1.9,theme:'light',list:false,sans:false},available=false,book=null,b=null,filter='全部',query='',timer,toastTimer,renderId=0,zoom=1,restoring=false
const samples=x=>x.ext==='短篇'
const textError=e=>/[一-龥]/.test(e.message)?e.message:'格式不兼容、文件损坏或已加密'
function note(s){clearTimeout(toastTimer);$('#toast').textContent=s;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,2600)}
function busy(s){$('#busy').hidden=!s;if(s)$('#busy span').textContent=s}
function warn(s){$('#warning').hidden=false;$('#warning').textContent=s}
function save(){
  if(!available)return
  return saveIndex(state).catch(()=>{warn('未能保存本次修改，请检查本机空间并保留源文件。');note('保存失败，请检查本机存储')})
}
function modal(title,...items){
  $('#shade').hidden=false;$('.sheetTop h2').textContent=title;options.replaceChildren(...items);options.scrollTop=0
  document.body.style.overflow='hidden'
}
const downloads=[]
function close(){
  for(const u of downloads.splice(0))setTimeout(()=>URL.revokeObjectURL(u),30000)
  $('#shade').hidden=true;options.replaceChildren();document.body.style.overflow=b?'hidden':''
}
$('#close').onclick=close
$('#shade').onclick=e=>{if(e.target===$('#shade'))close()}
const para=s=>el('p','detail',s)
const row=(...ns)=>{let r=el('div','row');r.append(...ns);return r}
const chips=(names,current,fn)=>row(...names.map((t,i)=>btn(t,()=>fn(i),'chip'+(current===i?' selected':''))))
function theme(){
  document.body.dataset.theme=state.theme
  article.style.setProperty('--size',state.size+'px');article.style.setProperty('--lh',state.line)
  article.style.fontFamily=state.sans?'inherit':'var(--serif)'
}
function themePicker(reopen){
  let colors=['light','sand','night']
  return chips(['白昼','暖纸','夜间'],colors.indexOf(state.theme),i=>{state.theme=colors[i];theme();save();reopen()})
}
function info(){
  const count=state.books.filter(x=>!samples(x)).length
  const missing=sampleBooks().filter(x=>!state.books.some(y=>x.id===y.id))
  modal('设置与帮助',themePicker(info),para('本机已导入 '+count+' 本书 · '+(state.books.reduce((s,x)=>s+(x.size||0),0)/1048576).toFixed(1)+' MB'),
    btn('按原格式导入',()=>{close();$('#original-files').click()}),
    btn('支持哪些格式？',()=>modal('可导入的格式',para(formats),para('选择「导入并转书」，从“文件”中选择已下载到本机的书，可多选。单个文件上限 96 MB，大文件建议单独导入。'),para('默认转为 EPUB，扫描页自动识别简体中文。英文扫描件可在转书选项里切换语言。图表、脚注和复杂排版可能丢失。只支持无加密文件。需要 PDF 原页可在设置中按原格式导入。'))),
    btn('离线阅读与保存',()=>modal('离线阅读',para('书架、阅读进度和书签只保存在当前设备的浏览器中。清除数据或更换地址可能会丢失书架。'),para(location.protocol==='https:'?'iPhone 请先在 Safari 中添加到主屏幕，再从新图标进入。看到「离线已就绪」后，导入一本书，开启飞行模式试读。':'需要长期离线阅读，可下载 EPUB，在 iPhone 的“文件”中长按并共享到“图书”。请保留原书。'),para('在阅读页左右轻扫切换章节或页面。点底部进度快速跳转。'))),
    ...(count<state.books.length?[btn(state.hide?'显示内置短篇':'隐藏内置短篇',()=>{state.hide=!state.hide;filter='全部';save();close();draw()})]:[]),
    ...(missing.length?[btn('恢复已删除的内置短篇',()=>{state.books.push(...missing);state.hide=false;filter='全部';save();close();draw()})]:[]),
    para('随页 1.5.1　·　本机转书'))
}
$('#info').onclick=info
const compare=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'}).compare
const byTitle=(a,b)=>compare(a.title,b.title)
const byRecent=(a,b)=>(b.time||0)-(a.time||0)
const percent=x=>x.finished?100:x.percent||0
const sorts=[
  ['recent','最近阅读',byRecent],
  ['added','最近导入',null],
  ['title','书名',byTitle],
  ['author','作者',(a,b)=>Number(!a.author)-Number(!b.author)||compare(a.author||'',b.author||'')||byTitle(a,b)],
  ['progress','阅读进度从高到低',(a,b)=>percent(b)-percent(a)||byRecent(a,b)],
  ['manual','自定义顺序',null]
]
function ordered(books,mode){
  if(mode==='manual'){
    const rank=new Map((state.order||[]).map((id,i)=>[id,i]))
    return books.sort((a,b)=>(rank.get(a.id)??-1)-(rank.get(b.id)??-1))
  }
  const rule=sorts.find(([key])=>key===mode)||sorts[0]
  return rule[2]?books.sort(rule[2]):books
}
function chooseSort(mode){
  state.sort=mode;save();close();draw()
}
function manualOrder(){
  const books=ordered(state.books.filter(x=>!state.hide||!samples(x)),state.order?'manual':state.sort)
  const list=el('div','reorder')
  function refresh(focus){
    list.replaceChildren()
    books.forEach((x,i)=>{
      const r=el('div','orderBook')
      r.append(el('small','',String(i+1)),el('span','cut',x.title))
      for(const [label,to,text] of [['置顶',0,'置顶'],['上移',i-1,'↑'],['下移',i+1,'↓']]){
        const move=btn(text,()=>{
          books.splice(i,1);books.splice(to,0,x);refresh(to)
        },'move')
        move.setAttribute('aria-label',label+'《'+x.title+'》')
        move.disabled=to<0||to===i||to>=books.length
        r.append(move)
      }
      list.append(r)
    })
    if(focus!==undefined)list.children[focus].scrollIntoView({block:'nearest'})
  }
  modal('自定义顺序',para('调整整个书架的顺序。新导入的书会排在最前面。'),list,btn('保存顺序',()=>{
    state.order=books.map(x=>x.id);chooseSort('manual')
  },'solid saveOrder'))
  refresh()
}
$('#sort').onclick=()=>modal('书架排序',...sorts.map(([key,label])=>{
  const active=key===(state.sort||'recent')
  return btn(label+(active?'　✓':''),key==='manual'?manualOrder:()=>chooseSort(key),'option'+(active?' selected':''))
}))
let selected=null,shown=[]
function manage(on){
  selected=on?new Set():null
  home.classList.toggle('managing',on)
  $('#selection').hidden=!on;$('#bottom').hidden=on
  draw()
}
function updateSelection(){
  $('.section h2').textContent='已选 '+selected.size+' 本'
  $('#selectAll').textContent=selected.size===shown.length?'取消全选':'全选'
  $('#deleteSelected').disabled=!selected.size
  $('#deleteSelected').textContent='删除（'+selected.size+'）'
  for(const n of shelf.querySelectorAll('.open'))n.setAttribute('aria-pressed',String(selected.has(n.dataset.id)))
}
$('#manage').onclick=()=>manage(true)
$('#done').onclick=()=>manage(false)
$('#selectAll').onclick=()=>{
  selected=selected.size===shown.length?new Set():new Set(shown.map(x=>x.id))
  updateSelection()
}
$('#deleteSelected').onclick=()=>confirmDelete(shown.filter(x=>selected.has(x.id)))
function confirmDelete(books){
  if(!books.length)return
  const ids=new Set(books.map(x=>x.id))
  const titles=books.slice(0,3).map(x=>'《'+x.title+'》').join('、')+(books.length>3?' 等 '+books.length+' 本书':'')
  modal('删除 '+books.length+' 本书？',para(titles),para('将删除随页中的本机副本、阅读进度和书签。原文件和已导出的 EPUB 会保留。'),
    btn('确认删除',async()=>{
      const next={...state,books:state.books.filter(x=>!ids.has(x.id))}
      if(state.order)next.order=state.order.filter(id=>!ids.has(id))
      close();busy('正在删除…')
      try{
        if(available)await deleteBooks(next,books.filter(x=>!samples(x)).map(x=>x.id))
        state=next
        if(shown.length===books.length){filter='全部';$('#query').hidden=true;$('#query input').value=query=''}
        manage(false);note('已删除 '+books.length+' 本书')
      }catch{note('删除失败，请重试')}finally{busy()}
    },'option danger'),btn('取消',close))
}
function draw(){
  theme()
  const all=state.books.filter(x=>!state.hide||!samples(x))
  const active=all.reduce((last,x)=>!last||byRecent(last,x)>0?x:last,null),hero=$('#hero')
  hero.hidden=!active||!!query||!!selected
  if(active){
    hero.innerHTML=scene(active.art,true)
    const intro=el('span','intro')
    let eye=el('span','eyebrow');eye.innerHTML=icon('book')+(active.time?'继续阅读':samples(active)?'随页短篇':'最近导入')
    const subtitle=active.time?(active.chapter||'正文')+' · '+(active.percent||0)+'%':samples(active)?['写给春天的三封信','一张特别的船票','旧街上的钟表店'][active.art]:(active.author||active.ext)
    let start=el('span','start');start.innerHTML=(active.time?'接着读':'开始阅读')+icon('arrow')
    intro.append(eye,el('b','',active.title),el('small','',subtitle),start)
    hero.append(intro);hero.onclick=()=>openBook(active)
  }
  $('#filter').innerHTML=filter+icon('down')
  $('#layout').innerHTML=icon(state.list?'grid':'list')
  $('#layout').setAttribute('aria-label',state.list?'切换网格':'切换列表')
  shelf.className=state.list?'list':'';shelf.replaceChildren()
  shown=ordered(all.filter(x=>(filter==='全部'||(filter==='在读'?x.time&&!x.finished:filter==='已读'?x.finished:filter==='未读'?!x.time:filter===x.ext))&&[x.title,x.author,x.file,x.sourceName].join(' ').toLowerCase().includes(query)),state.sort)
  $('#manage').disabled=!shown.length
  if(!selected)$('.section h2').textContent='我的书架'
  if(!shown.length)shelf.append(el('div','empty',query?'没找到这本书，试试搜索文件名。':filter==='全部'?'点下方「导入并转书」添加第一本书。':'此分类暂无图书'))
  for(const x of shown){
    const item=el('div','item'), open=btn('',()=>openBook(x),'open'), cover=el('span','cover')
    if(x.cover){
      let img=el('img');img.src=x.cover;img.alt='';img.loading='lazy';cover.append(img)
    }else{
      if(samples(x))cover.innerHTML=scene(x.art)
      else{cover.classList.add('custom');cover.style.background=['#2c6258','#a95037','#39596f','#70515b','#726846','#525385'][x.art%6]}
      cover.append(el('strong','',x.title.slice(0,20)))
    }
    const desc=el('span','describe')
    const meta=x.finished?'已读完':x.time?(x.percent||0)+'%':samples(x)?'内置短篇':x.ext
    desc.append(el('span','caption',x.title),el('span','meta cut',meta+(state.list?'　'+(x.file||x.author):'')))
    const more=btn('',()=>details(x),'dots');more.innerHTML=icon('more');more.setAttribute('aria-label',x.title+' 详情')
    open.append(cover,desc);item.append(open);shelf.append(item)
    if(selected){
      open.dataset.id=x.id
      open.onclick=()=>{
        if(selected.has(x.id))selected.delete(x.id);else selected.add(x.id)
        updateSelection()
      }
    }else item.append(more)
  }
  if(selected)updateSelection()
}
function details(x){
  const items=[para([x.author,x.file,x.sourceName&&x.sourceName!==x.file?'原文件　'+x.sourceName:'',x.size?(x.size/1048576).toFixed(2)+' MB':'',x.marks.length+' 个书签'].filter(Boolean).join('\n')),
    btn('修改书名 / 标注版本',()=>{
      let t=el('input');t.type='text';t.value=x.title;t.maxLength=100
      modal('修改书架显示名',t,para('可加上译者或版本年份。原文件名保持不变。'),btn('保存',()=>{if(!t.value.trim())return;t.title=t.value;x.title=t.value.trim();save();close();draw()},'solid'))
    }),
    btn(x.finished?'标为在读':'标为已读',()=>{x.finished=!x.finished;x.time=Date.now();save();close();draw()})]
  if(!samples(x))items.push(btn(x.ext==='PDF'?'转为文字版 EPUB':'导出到 iPhone 图书',async()=>{
    close()
    if(x.ext==='PDF')return convertDialog(x)
    try{await convertFiles([new File([await getBook(x.id,x.size)],x.file)])}catch{note('无法读取书籍副本')}
  }))
  items.push(btn('删除书籍',()=>confirmDelete([x]),'option danger'))
  modal(x.title,...items)
}
$('#layout').onclick=()=>{state.list=!state.list;draw();save()}
$('#filter').onclick=()=>modal('书架分类',...[...new Set(['全部','在读','未读','已读',...state.books.filter(x=>!state.hide||!samples(x)).map(x=>x.ext)])].map(t=>btn(t,()=>{filter=t;close();draw()},'option'+(t===filter?' selected':''))))
$('#search').onclick=()=>{$('#query').hidden=false;$('#query input').focus()}
$('#query input').oninput=e=>{query=e.target.value.trim().toLowerCase();draw()}
$('#query button').onclick=()=>{$('#query').hidden=true;$('#query input').value=query='';draw()}
$('#import').onclick=()=>$('#files').click()
const convertPicker=el('input');convertPicker.type='file';convertPicker.multiple=true;convertPicker.hidden=true;convertPicker.id='convert-files';document.body.append(convertPicker)
const lan=location.protocol==='http:'
let pdfOptions={}
function convertDialog(x){
  const force=el('input');force.type='checkbox'
  const label=el('label','row');label.append(force,'强制逐页识别（提取出乱码时选用）')
  const lang=el('select')
  lang.append(new Option('简体中文','chi_sim'),new Option('英文','eng'))
  modal(x?'转成可调字号的 EPUB':'转书选项',
    para(x?x.title:'首页默认自动转书并加入书架。这里可以单独下载 EPUB，或调整这一次的扫描识别选项。'),
    para('识别在本机完成，长篇扫描书建议用电脑。插图和表格可能丢失，识别可能有错字。请保留原书。'),
    row(el('span','','扫描页语言'),lang),label,
    btn(x?'转换这本 PDF':'选择文件并导出',async()=>{
      pdfOptions={lang:lang.value,force:force.checked}
      if(!x)return convertPicker.click()
      close()
      try{await convertFiles([new File([await getBook(x.id,x.size)],x.file)])}catch{busy();note('无法读取本机副本')}
    },'solid'))
}
const convertBtn=btn('转书选项',()=>convertDialog(),'solid export')
$('#import').after(convertBtn)
if(!$('#offline'))$('.hint').lastChild.textContent=lan?'本机转换 · 下载 EPUB 后可离线阅读':'导入后自动转为 EPUB · 仅本机保存'
convertPicker.onchange=()=>{const files=Array.from(convertPicker.files);convertPicker.value='';if(files.length){close();convertFiles(files)}}
$('#files').onchange=e=>{
  const files=Array.from(e.target.files);e.target.value=''
  if(files.length)convertFiles(files,true)
}
async function convertFiles(files,auto=false){
  const items=[]
  let saved=0,completed=0
  const controller=new AbortController()
  $('#cancelJob').hidden=false
  $('#cancelJob').onclick=()=>{controller.abort();busy('正在停止，请稍候…')}
  for(const [i,source] of files.entries()){
    if(controller.signal.aborted)break
    busy('正在处理 '+(i+1)+' / '+files.length)
    try{
      const {file,missing,original,stats}=await convert(source,busy,{...(auto?{}:pdfOptions),signal:controller.signal})
      if(controller.signal.aborted){items.push(para('已取消转换'));break}
      completed++
      let added
      if(auto&&available){
        try{
          busy('正在加入书架　'+file.name)
          added=await importOne(file,source.name)
          saved++
        }catch(err){items.push(para('已生成 EPUB，未能加入书架。请先下载保存。'+textError(err)))}
      }
      if(added)items.push(btn('阅读《'+added.title+'》',()=>{close();openBook(added)},'solid'))
      const a=el('a','option','下载 '+file.name+(original?'（原格式）':''))
      a.href=URL.createObjectURL(file);downloads.push(a.href);a.download=file.name;items.push(a)
      if(stats){
        items.push(para('原书 '+stats.total+' 页，提取约 '+stats.count+' 字。'+(stats.scans?'其中 '+stats.scans+' 页使用了文字识别。':'')+(stats.missed.length?'未读出正文的页码为 '+stats.missed.slice(0,15).join('、')+(stats.missed.length>15?' 等':'')+'，请核对原文件。':'')))
        if(stats.grids)items.push(para('已按原图保留 '+stats.grids+' 个带框表格，可用双指放大核对。'))
        if(available&&!auto)items.push(btn('加入书架并阅读文字版',async()=>{
          busy('正在保存文字版…')
          try{await importOne(file);const added=state.books[0];close();filter='全部';draw();await openBook(added)}catch(e){busy();note(textError(e))}
        },'solid'))
      }
      if(missing)items.push(para('有 '+missing+' 张图片无法导出，请保留原书。'))
      if(navigator.canShare?.({files:[file]}))items.push(btn('共享到“图书”',async()=>{
        try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')note('请下载后从“文件”共享')}
      }))
    }catch(e){items.push(para(source.name+'　'+textError(e)))}
  }
  busy();$('#cancelJob').hidden=true
  if(auto){
    filter='全部';query='';$('#query input').value='';$('#query').hidden=true;draw();window.scrollTo(0,0)
    if(completed&&!available)items.unshift(para('此浏览器无法保存书架，请下载 EPUB。'))
  }
  if(completed)items.push(para('需要在 iPhone“图书”中阅读，可下载 EPUB，在“文件”里长按并共享到“图书”。扫描识别可能有错字，图表可能缺失，请保留原书。'))
  modal(auto?(saved?'已加入书架 '+saved+' 本':completed?'已生成 '+completed+' 本 EPUB':'未导入书籍'):'处理结果',...items)
}
async function thumbnail(url){
  if(!url)return ''
  try{
    const img=new Image();img.src=url;await img.decode()
    const c=el('canvas');c.width=210;c.height=304;c.getContext('2d').drawImage(img,0,0,210,304)
    return c.toDataURL('image/jpeg',.78)
  }catch{return ''}
}
async function importOne(f,sourceName=f.name){
  const ext=f.name.split('.').pop().toUpperCase()
  if(!formats.split('、').includes(ext))fail('暂不支持该后缀')
  if(!f.size||f.size>limit)fail('文件为空或超过 96 MB')
  const bytes=new Uint8Array(await f.arrayBuffer())
  const id='b'+Date.now().toString(36)+Math.random().toString(36).slice(2,9)
  const parsed=await parse(ext,bytes)
  try{
    const title=parsed.title||f.name.replace(/\.[^.]+$/,'')
    let display=title,n=1
    while(state.books.some(y=>y.title===display))display=title+' · '+(++n)
    const x={id,ext,title:display,file:f.name,sourceName,author:parsed.author||'',size:f.size,art:state.books.length%6,cover:await thumbnail(parsed.cover),marks:[]}
    await putBook(id,bytes)
    state.books.unshift(x)
    try{await saveIndex(state)}catch{state.books.shift();fail('存储空间不足或无法写入书架')}
    return x
  }catch(e){await removeBook(id).catch(()=>{});throw e}
  finally{await parsed.close()}
}
$('#original-files').onchange=async e=>{
  const files=Array.from(e.target.files);e.target.value=''
  const errors=[]
  for(const [i,f] of files.entries()){
    busy('正在导入 '+(i+1)+' / '+files.length+'　'+f.name)
    try{await importOne(f)}catch(err){errors.push(f.name+'　'+textError(err))}
  }
  busy();filter='全部';$('#query button').click();window.scrollTo(0,0)
  const msg='已导入 '+(files.length-errors.length)+' 本'
  if(errors.length)modal(msg,para('以下文件未导入'),...errors.map(para));else note(msg)
}
async function openBook(x){
  busy('正在打开《'+x.title+'》')
  try{
    const bytes=samples(x)?null:await getBook(x.id,x.size)
    if(!samples(x)&&!bytes)fail('找不到本机副本，请重新导入')
    book=await parse(x.ext,bytes,x.id);b=x
    zoom=1;reader.hidden=false;document.body.style.overflow='hidden';$('#title').textContent=b.title
    $('#pdfConvert').hidden=x.ext!=='PDF'
    b.time=Date.now()
    await showPart(b.part||0,b.ratio||0)
  }catch(e){note(textError(e))}
  finally{busy()}
}
function range(){return Math.max(0,scroll.scrollHeight-scroll.clientHeight)}
function ratio(){return Math.max(0,Math.min(1,scroll.scrollTop/Math.max(range(),1)))}
function markIndex(){return b.marks.findIndex(m=>m.part===b.part&&Math.abs(m.ratio-ratio())<.025)}
function progress(){
  const i=b.part,n=book.parts.length,r=ratio()
  b.ratio=r;b.percent=b.finished?100:Math.min(100,Math.floor(100*(i+(range()<2?1:r))/n))
  $('#progress').textContent=(i+1)+' / '+n+(book.fixed?' 页':' 节')+' · '+b.percent+'%'
  $('#mark').classList.toggle('active',markIndex()!==-1)
  $('#mark').setAttribute('aria-label',markIndex()===-1?'添加书签':'移除书签')
}
function persist(){if(!b||restoring)return;progress();clearTimeout(timer);save()}
scroll.onscroll=()=>{
  if(!b||restoring)return
  progress();clearTimeout(timer);timer=setTimeout(persist,420)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)persist()})
window.addEventListener('pagehide',persist)
async function showPart(index,place=0){
  if(!book)return
  const token=++renderId
  clearTimeout(timer);restoring=true
  const i=Math.min(book.parts.length-1,Math.max(0,index)),part=book.parts[i]
  b.part=i;b.chapter=part.title
  $('#prev').disabled=!i;$('#prev').textContent=book.fixed?'上一页':'上一章'
  $('#next').textContent=i===book.parts.length-1?'读完了':book.fixed?'下一页':'下一章'
  article.className=book.fixed?'fixed':''
  article.replaceChildren();scroll.scrollTo(0,0)
  try{
    if(book.doc){
      const page=await book.doc.getPage(i+1)
      if(token!==renderId)return
      const width=scroll.clientWidth*zoom
      const m=page.getViewport({scale:1})
      const viewport=page.getViewport({scale:Math.min(width*Math.min(devicePixelRatio,2.5)/m.width,Math.sqrt(6400000/(m.width*m.height)),4096/Math.max(m.width,m.height))})
      const canvas=el('canvas');canvas.width=viewport.width;canvas.height=viewport.height;canvas.style.width=width+'px'
      article.append(canvas)
      await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
      page.cleanup()
    }else{
      const lines=part.lines||part.load()
      if(!lines.length)article.append(para('本节没有可显示的正文或插图，请切换到下一节。'))
      const frag=document.createDocumentFragment()
      for(const line of lines){
        if(typeof line==='string')frag.append(el('p','',line))
        else if(line.h)frag.append(el('h3','',line.h))
        else if(line.img){
          const img=el('img');img.alt='插图';img.src=line.img
          if(book.fixed)img.style.width=scroll.clientWidth*zoom+'px'
          frag.append(img)
        }
      }
      article.append(frag)
      if(place>0||book.fixed)await Promise.all(Array.from(article.querySelectorAll('img'),img=>img.decode().catch(()=>{})))
    }
  }catch(e){if(token===renderId)article.replaceChildren(para('本节解析失败，可从目录切换到其他章节。'))}
  if(token!==renderId)return
  scroll.scrollTop=place*range();restoring=false;persist()
}
function leave(){
  if(!b)return
  persist();renderId++;restoring=false;clearTimeout(timer);article.replaceChildren()
  book.close();book=b=null;reader.hidden=true;document.body.style.overflow='';draw()
}
$('#back').onclick=leave
const pdfConvert=btn('转文字版',()=>{const source=b;leave();convertDialog(source)},'')
pdfConvert.id='pdfConvert';pdfConvert.hidden=true;$('#mark').before(pdfConvert)
$('#prev').onclick=()=>{if(b.part>0)showPart(b.part-1)}
$('#next').onclick=()=>{
  if(b.part<book.parts.length-1)showPart(b.part+1)
  else{b.finished=true;leave();note('已标记为读完')}
}
function jump(i,r=0){close();showPart(i,r)}
$('#contents').onclick=()=>{
  let current
  const items=book.parts.map((p,i)=>{
    let n=btn(p.title,()=>jump(i),'option chapter')
    if(i===b.part){current=n;n.classList.add('selected')}
    return n
  })
  modal('目录',...items)
  if(current)options.scrollTop=current.offsetTop-options.offsetTop-60
}
$('#progress').onclick=()=>{
  let t=el('input');t.type='number';t.min=1;t.max=book.parts.length;t.value=b.part+1;t.inputMode='numeric'
  const go=()=>{const n=Number(t.value);if(Number.isInteger(n)&&n>0&&n<=book.parts.length)jump(n-1);else note('请输入 1 到 '+book.parts.length+' 的整数')}
  modal(book.fixed?'跳到指定页':'跳到指定章节',para(b.chapter),row(t,el('span','','/ '+book.parts.length)),btn('跳转',go,'solid'))
  t.onkeydown=e=>{if(e.key==='Enter')go()}
}
$('#mark').onclick=()=>{
  const i=markIndex()
  if(i>=0){b.marks.splice(i,1);note('已移除书签')}
  else{b.marks.push({part:b.part,ratio:ratio(),title:b.chapter});note('已添加书签')}
  persist()
}
$('#marks').onclick=()=>{
  const items=[...b.marks].sort((a,c)=>a.part-c.part||a.ratio-c.ratio).map(m=>row(btn(m.title+' · '+Math.round(100*m.ratio)+'%',()=>jump(m.part,m.ratio)),btn('移除',()=>{b.marks.splice(b.marks.indexOf(m),1);persist();$('#marks').click()},'danger')))
  modal('书签',...(items.length?items:[para('点右上角的书签图标，记下当前阅读位置。')]))
}
function styles(){
  function update(prop,v){
    const place=ratio();state[prop]=v;theme();scroll.scrollTop=place*range();persist();styles()
  }
  const controls=book.fixed?[para('按原页显示，放大后可以左右拖动。'),chips(['适宽','1.5 倍','2 倍'],[1,1.5,2].indexOf(zoom),i=>{zoom=[1,1.5,2][i];jump(b.part,ratio())})]:[
    row(el('label','','字号'),btn('A−',()=>update('size',Math.max(14,state.size-2)),'chip'),el('b','',state.size),btn('A+',()=>update('size',Math.min(36,state.size+2)),'chip')),
    chips(['宋体','系统字体'],Number(state.sans),i=>update('sans',!!i)),
    chips(['紧凑','适中','宽松'],[1.6,1.9,2.3].indexOf(state.line),i=>update('line',[1.6,1.9,2.3][i]))]
  modal('阅读设置',...controls,themePicker(styles))
}
$('#style').onclick=styles
let touch
scroll.addEventListener('touchstart',e=>{touch=e.touches.length===1?e.touches[0]:null},{passive:true})
scroll.addEventListener('touchend',e=>{
  if(!touch||zoom>1||window.visualViewport?.scale>1.05||window.getSelection()?.toString())return
  const t=e.changedTouches[0],dx=t.clientX-touch.clientX
  if(Math.abs(dx)>70&&Math.abs(dx)>2*Math.abs(t.clientY-touch.clientY)){
    if(dx>0)$('#prev').click()
    else if(b.part<book.parts.length-1)$('#next').click()
  }
  touch=null
},{passive:true})
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){if(!$('#shade').hidden)close();else if(selected)manage(false);else leave()}
  if(b&&$('#shade').hidden){if(e.key==='ArrowLeft')$('#prev').click();if(e.key==='ArrowRight'&&b.part<book.parts.length-1)$('#next').click()}
})
let resizeTimer
window.addEventListener('resize',()=>{
  clearTimeout(resizeTimer)
  if(b&&book.fixed)resizeTimer=setTimeout(()=>{if(b&&book.fixed)showPart(b.part,b.ratio)},220)
})
async function init(){
  busy('正在打开本机书架…')
  try{
    const existing=await startStore()
    if(existing)state=existing
    else await saveIndex(state)
    available=true
  }catch{warn('当前查看器无法保存书架，可以直接使用下方转书功能。')}
  busy();draw()
}
init()

