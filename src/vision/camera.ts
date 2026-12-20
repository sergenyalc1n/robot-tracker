interface Recording {
  recorder:MediaRecorder;
  chunks:Blob[];
  error:Error|null;
  stopped:Promise<void>;
  stopRequested:boolean;
}

export class Camera {
  stream:MediaStream|null=null;
  private recording:Recording|null=null;
  private video:HTMLVideoElement|null=null;
  private opening=0;

  async open(video:HTMLVideoElement){
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Kamera için telefonda HTTPS veya Android uygulaması gerekli.');
    this.close();const request=this.opening;
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}) // değerlendiriciyle aynı istek: çözünürlük/oran cihaz varsayılanı;
    // A late permission response must not resurrect a closed/replaced camera.
    if(request!==this.opening){stream.getTracks().forEach(t=>t.stop());throw new Error('Kamera açılışı iptal edildi.');}
    this.stream=stream;this.video=video;video.srcObject=stream;
    try{await video.play();if(request!==this.opening)throw new Error('Kamera açılışı iptal edildi.');}
    catch(e){if(request===this.opening)this.close();throw e;}
  }

  /** source: kaydedilecek akış. Varsayılan kamera; değerlendirici gibi işlenmiş tuval (canvas.captureStream) de verilebilir. */
  startRecording(source:MediaStream|null=this.stream){
    if(this.recording)throw new Error('Önce önceki kamera kaydını tamamla.');
    if(!this.stream||!source||typeof MediaRecorder==='undefined'||!source.getVideoTracks().some(t=>t.readyState==='live'))throw new Error('Bu cihazda etkin kamera kaydı desteklenmiyor.');
    const mime=['video/webm;codecs=vp8','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m));
    const recorder=new MediaRecorder(source,mime?{mimeType:mime}:undefined);
    let finished!:()=>void;
    const recording:Recording={recorder,chunks:[],error:null,stopped:new Promise(resolve=>finished=resolve),stopRequested:false};
    recorder.ondataavailable=e=>{if(e.data.size)recording.chunks.push(e.data);};
    recorder.onerror=()=>{recording.error=new Error('Kamera kaydı kesildi.');};
    // Install before start: a device can stop itself before stopRecording is called.
    recorder.onstop=()=>{if(!recording.stopRequested&&!recording.error)recording.error=new Error('Kamera kaydı test bitmeden kesildi.');finished();};
    this.recording=recording;
    try{recorder.start(1000);}catch(e){this.recording=null;recorder.ondataavailable=recorder.onerror=recorder.onstop=null;throw e;}
  }

  async stopRecording():Promise<Blob>{
    const recording=this.recording;if(!recording)throw new Error('Kamera kaydı başlatılmadı.');
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      if(recording.recorder.state!=='inactive'){recording.stopRequested=true;recording.recorder.stop();}
      await Promise.race([recording.stopped,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Video kaydı tamamlanamadı.')),5000);})]);
      if(recording.error)throw recording.error;
      const blob=new Blob(recording.chunks,{type:recording.recorder.mimeType});
      if(!blob.size)throw new Error('Video kaydı boş.');return blob;
    }finally{
      clearTimeout(timer);
      if(this.recording===recording)this.recording=null;
      recording.recorder.ondataavailable=recording.recorder.onerror=recording.recorder.onstop=null;
    }
  }

  close(){
    this.opening++;
    if(this.recording&&this.recording.recorder.state!=='inactive'){
      this.recording.error=new Error('Kamera kayıt sırasında kapatıldı.');
      try{this.recording.recorder.stop();}catch{/* stopRecording reports the failed finalization. */}
    }
    this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;
    if(this.video){this.video.srcObject=null;this.video=null;}
  }
}
