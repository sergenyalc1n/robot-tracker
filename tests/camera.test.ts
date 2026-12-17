import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '../src/vision/camera';

class Recorder {
  static instances:Recorder[]=[];
  static failStart=false;
  static isTypeSupported(){return true;}
  state='inactive';mimeType='video/webm';
  ondataavailable:((event:{data:Blob})=>void)|null=null;
  onerror:(()=>void)|null=null;onstop:(()=>void)|null=null;
  constructor(_stream:MediaStream){Recorder.instances.push(this);}
  start(){if(Recorder.failStart)throw new Error('encoder failed');this.state='recording';}
  stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(['final frame'])});this.onstop?.();});}
}
function stream(){
  const track={readyState:'live',stopped:false,stop(){this.stopped=true;this.readyState='ended';}};
  return {track,media:{getTracks:()=>[track],getVideoTracks:()=>[track]} as unknown as MediaStream};
}
function replace(name:string,value:unknown){const old=Object.getOwnPropertyDescriptor(globalThis,name);Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});return()=>old?Object.defineProperty(globalThis,name,old):Reflect.deleteProperty(globalThis,name);}

test('Kayıt final kareyi bekler ve ikinci kayıt başlamadan ilki korunur',async()=>{
  const restore=replace('MediaRecorder',Recorder);try{
    const camera=new Camera();camera.stream=stream().media;camera.startRecording();
    assert.throws(()=>camera.startRecording(),/önceki/);
    const blob=await camera.stopRecording();assert.equal(await blob.text(),'final frame');
    camera.startRecording();assert.equal((await camera.stopRecording()).size,11);
  }finally{restore();}
});

test('Kendiliğinden kesilen kayıt geçerli video kanıtı sayılmaz',async()=>{
  const restore=replace('MediaRecorder',Recorder);try{
    const camera=new Camera();camera.stream=stream().media;camera.startRecording();
    Recorder.instances.at(-1)!.stop();
    await assert.rejects(camera.stopRecording(),/test bitmeden kesildi/);
    camera.startRecording();await camera.stopRecording();
  }finally{restore();}
});

test('Kamerayı kapatma bekleyen izni iptal eder ve sonradan gelen track durdurulur',async()=>{
  let grant!:(value:MediaStream)=>void;
  const restore=replace('navigator',{mediaDevices:{getUserMedia:()=>new Promise<MediaStream>(resolve=>grant=resolve)}});
  try{
    const camera=new Camera(),video={srcObject:null,play:async()=>{}} as unknown as HTMLVideoElement;
    const opening=camera.open(video),s=stream();camera.close();grant(s.media);
    await assert.rejects(opening,/iptal edildi/);assert.equal(s.track.stopped,true);assert.equal(camera.stream,null);assert.equal(video.srcObject,null);
  }finally{restore();}
});

test('Başlatma hatasından sonra yeni kayıt açılabilir; kapatılan kayıtta hata döner',async()=>{
  const restore=replace('MediaRecorder',Recorder);try{
    const camera=new Camera(),s=stream();camera.stream=s.media;
    Recorder.failStart=true;assert.throws(()=>camera.startRecording(),/encoder failed/);Recorder.failStart=false;
    camera.startRecording();camera.close();assert.equal(s.track.stopped,true);await assert.rejects(camera.stopRecording(),/kapatıldı/);
  }finally{Recorder.failStart=false;restore();}
});
