import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getVideo,listReports,saveReport,deleteReport } from '../src/storage/reports';
let deleted=0;

function database(mode:'complete'|'abort'|'write-error'){
  let closed=0;deleted=0;
  const d={
    onversionchange:null,
    close(){closed++;},
    transaction(_store:unknown,access?:string){
      const request={result:access==='readwrite'?undefined:[],error:null,onsuccess:null as (()=>void)|null};
      const tx={error:mode==='abort'?new Error('storage unavailable'):null,oncomplete:null as (()=>void)|null,onabort:null as (()=>void)|null,
        objectStore:()=>({getAll:()=>request,get:()=>({...request,result:new Blob(['video'])}),add(){if(mode==='write-error')throw new Error('DataCloneError');},delete(){deleted++;if(mode==='write-error')throw new Error('DataCloneError');}}),
        abort(){queueMicrotask(()=>tx.onabort?.());},
      };
      if(access!=='readwrite'||mode!=='write-error')queueMicrotask(()=>{request.onsuccess?.();if(mode==='abort')tx.onabort?.();else tx.oncomplete?.();});
      return tx;
    },
  };
  const value={open(){const request={result:d,error:null,onsuccess:null as (()=>void)|null};queueMicrotask(()=>request.onsuccess?.());return request;}};
  const old=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');Object.defineProperty(globalThis,'indexedDB',{configurable:true,value});
  return {get closed(){return closed;},restore(){if(old)Object.defineProperty(globalThis,'indexedDB',old);else Reflect.deleteProperty(globalThis,'indexedDB');}};
}

test('Rapor okuma işlemindeki abort kullanıcıya hata olarak döner ve bağlantı kapanır',async()=>{
  const db=database('abort');try{await assert.rejects(listReports(),/storage unavailable/);assert.equal(db.closed,1);}finally{db.restore();}
});

test('Video okuma tamamlanınca bağlantı kapanır',async()=>{
  const db=database('complete');try{assert.equal(await (await getVideo('sample'))?.text(),'video');assert.equal(db.closed,1);}finally{db.restore();}
});

test('Eşzamanlı yazma hatası raporu kaydedildi saymaz ve veritabanı açık kalmaz',async()=>{
  const db=database('write-error');try{
    await assert.rejects(saveReport({id:'bad'} as Parameters<typeof saveReport>[0],null),/DataCloneError/);
    assert.ok(db.closed>=2);
  }finally{db.restore();}
});

test('Silme rapor ve videoyu aynı işlemde siler; hata olursa silindi sayılmaz',async()=>{
  let db=database('complete');try{await deleteReport('r1');assert.equal(deleted,2);assert.equal(db.closed,1);}finally{db.restore();}
  db=database('write-error');try{await assert.rejects(deleteReport('r1'),/DataCloneError/);assert.ok(db.closed>=1);}finally{db.restore();}
});
