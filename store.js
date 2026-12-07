let database;
function db() {
  if(!database)database=new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(new Error("此浏览器不支持 IndexedDB"));return;}
    const request=indexedDB.open("rl-traffic-lab",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("experiments",{keyPath:"id"});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  return database;
}
export async function records() {
  const conn=await db();
  return new Promise((resolve,reject)=>{
    const req=conn.transaction("experiments").objectStore("experiments").getAll();
    req.onsuccess=()=>resolve(req.result.sort((a,b)=>b.date.localeCompare(a.date)));
    req.onerror=()=>reject(req.error);
  });
}
export async function updateRecord(record,remove=false) {
  const conn=await db();
  return new Promise((resolve,reject)=>{
    const tx=conn.transaction("experiments","readwrite"),store=tx.objectStore("experiments");
    if(remove)store.delete(record.id);else store.put(record);
    tx.oncomplete=resolve;
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error||new Error("保存已中止"));
  });
}
export function download(name, body, type="text/plain") {
  const blob=URL.createObjectURL(new Blob([body],{type:type+";charset=utf-8"}));
  const a=document.createElement("a");a.href=blob;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(blob),5000);
}
export const downloadJson=(name,value)=>download(name,JSON.stringify(value),"application/json");
export function readLocal(key,otherwise){
  try{return JSON.parse(localStorage.getItem("rl-lab-"+key))??otherwise;}catch{return otherwise;}
}
export function writeLocal(key,value){localStorage.setItem("rl-lab-"+key,JSON.stringify(value));}

