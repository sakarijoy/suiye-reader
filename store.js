import {base,unbase,fail} from './books.js'
const chunk=512*1024
export const native=!!window.SUIYE_IOS
let db,seq=0,waiter=null
const pending=new Map(),queue=[]
window.nextJob=fn=>{if(queue.length)fn(queue.shift());else waiter=fn}
window.doneJob=(id,value,error)=>{
  const job=pending.get(id)
  if(!job)return
  pending.delete(id)
  if(error)job.reject(Error(error));else job.resolve(value)
}
function call(op,key='',data=null,index=0){
  return new Promise((resolve,reject)=>{
    const id=++seq
    pending.set(id,{resolve,reject})
    const job={op,key,data,index,id}
    if(waiter){let f=waiter;waiter=null;f(job)}else queue.push(job)
  })
}
function transaction(op,key,data){
  return new Promise((resolve,reject)=>{
    const t=db.transaction('library',op==='get'?'readonly':'readwrite')
    const s=t.objectStore('library')
    const req=op==='put'?s.put(data,key):s[op](key)
    t.oncomplete=()=>resolve(req.result)
    t.onabort=()=>reject(t.error||Error('本机存储失败'))
  })
}
export async function startStore(){
  if(native)return call('get','index')
  db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('SuiyeReader',1)
    r.onupgradeneeded=()=>r.result.createObjectStore('library')
    r.onsuccess=()=>resolve(r.result)
    r.onerror=()=>reject(r.error)
  })
  return transaction('get','index')
}
export const saveIndex=state=>native?call('put','index',JSON.stringify(state)):transaction('put','index',state)
export async function putBook(key,bytes){
  if(!native)return transaction('put',key,bytes)
  for(let i=0;i*chunk<bytes.length;i++)await call('write',key,base(bytes.subarray(i*chunk,i*chunk+chunk)),i)
}
export async function getBook(key,size){
  if(!native)return transaction('get',key)
  const bytes=new Uint8Array(size)
  for(let i=0;i*chunk<size;i++){
    const piece=unbase(await call('read',key,null,i))
    if(piece.length!==Math.min(chunk,size-i*chunk))fail('书籍副本不完整，请重新导入')
    bytes.set(piece,i*chunk)
  }
  return bytes
}
export const removeBook=key=>native?call('remove',key):transaction('delete',key)
export async function deleteBooks(next,keys){
  if(native){
    await saveIndex(next)
    for(const key of keys)await removeBook(key)
    return
  }
  // Commit the new shelf and remove its discarded copies together.
  return new Promise((resolve,reject)=>{
    const t=db.transaction('library','readwrite'),s=t.objectStore('library')
    t.oncomplete=()=>resolve()
    t.onabort=()=>reject(t.error||Error('删除失败'))
    try{
      s.put(next,'index')
      for(const key of keys)s.delete(key)
    }catch(e){t.abort();reject(e)}
  })
}
