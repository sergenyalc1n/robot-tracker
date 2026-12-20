import type { Report } from '../domain/types';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
export function canonical(value: unknown):string {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value!==null&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical((value as Record<string,unknown>)[k])).join(',')+'}';
  return JSON.stringify(value);
}
export async function digest(data: string | Blob): Promise<string> {
  const bytes=typeof data==='string'?new TextEncoder().encode(data):await data.arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function db():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{const req=indexedDB.open('robot-tracker',1);let blocked=false;req.onupgradeneeded=()=>{req.result.createObjectStore('reports',{keyPath:'id'});req.result.createObjectStore('videos');};req.onsuccess=()=>{if(blocked){req.result.close();return;}req.result.onversionchange=()=>req.result.close();resolve(req.result);};req.onerror=()=>reject(req.error);req.onblocked=()=>{blocked=true;reject(new Error('Kayıt veritabanı başka bir sekmede açık. Diğer sekmeyi kapatıp yeniden dene.'));};});
}
async function readStore<T>(store:string,read:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const d=await db();
  return new Promise((resolve,reject)=>{
    try{
      const tx=d.transaction(store),q=read(tx.objectStore(store));
      // A successful request is not proof that its transaction committed.
      tx.oncomplete=()=>{d.close();resolve(q.result);};
      tx.onabort=()=>{d.close();reject(tx.error??new Error('Kayıt okunamadı.'));};
    }catch(e){d.close();reject(e);}
  });
}
export async function listReports():Promise<Report[]> {
  const reports=await readStore<Report[]>('reports',store=>store.getAll());return reports.sort((a,b)=>a.endedAt.localeCompare(b.endedAt));
}
export async function saveReport(report:Omit<Report,'hash'|'previousHash'|'videoHash'|'videoType'>, video:Blob|null):Promise<Report> {
  const all=await listReports();
  const base={...report,previousHash:all.at(-1)?.hash??null,videoHash:video?await digest(video):null,videoType:video?.type??null};
  const full:Report={...base,hash:await digest(canonical(base))};
  const d=await db();await new Promise<void>((resolve,reject)=>{try{const tx=d.transaction(['reports','videos'],'readwrite');tx.oncomplete=()=>{d.close();resolve();};tx.onabort=()=>{d.close();reject(tx.error??new Error('Kayıt yazılamadı.'));};try{tx.objectStore('reports').add(full);if(video)tx.objectStore('videos').add(video,full.id);}catch(e){tx.abort();d.close();reject(e);}}catch(e){d.close();reject(e);}});return full;
}
/** Raporu ve videosunu tek işlemde siler. Kalan kayıtların kendi özetleri değişmez; yalnız sonraki kaydın previousHash'i artık bulunmayan bir kaydı gösterir. */
export async function deleteReport(id:string):Promise<void>{
  const d=await db();await new Promise<void>((resolve,reject)=>{try{const tx=d.transaction(['reports','videos'],'readwrite');tx.oncomplete=()=>{d.close();resolve();};tx.onabort=()=>{d.close();reject(tx.error??new Error('Kayıt silinemedi.'));};try{tx.objectStore('reports').delete(id);tx.objectStore('videos').delete(id);}catch(e){tx.abort();d.close();reject(e);}}catch(e){d.close();reject(e);}});
}
export async function verifyReport(r:Report):Promise<boolean>{const {hash,...base}=r;return hash===await digest(canonical(base));}
export async function getVideo(id:string):Promise<Blob|null>{return (await readStore<Blob|undefined>('videos',store=>store.get(id)))??null;}
export async function download(data:Blob,name:string):Promise<void>{
  if(Capacitor.isNativePlatform()){
    const base64=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve((r.result as string).split(',')[1]);r.onerror=()=>reject(r.error);r.readAsDataURL(data);});
    const file=await Filesystem.writeFile({path:`exports/${name}`,data:base64,directory:Directory.Cache,recursive:true});
    await Share.share({title:name,files:[file.uri]});return;
  }
  const url=URL.createObjectURL(data),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
