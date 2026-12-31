// Media conversion runs locally. Originals are never overwritten.
let selectedMedia = null;
const mediaButton = $('convert');
$('file').addEventListener('change', e => {
  selectedMedia = e.target.files[0] || null;
  mediaButton.hidden = !selectedMedia || !/^(image|video)\//.test(selectedMedia.type);
});
function mediaName(file, extension) {
  return file.name.replace(/\.[^.]*$/, '') + extension;
}
async function imageForQR(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await new Promise((resolve,reject) => { image.onload=resolve; image.onerror=reject; });
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    for (const edge of [1280,960,720,480,320,200]) {
      const scale=Math.min(1,edge/Math.max(image.width,image.height));
      canvas.width=Math.max(1,Math.round(image.width*scale));
      canvas.height=Math.max(1,Math.round(image.height*scale));
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      for (const quality of [0.8,0.6,0.4]) {
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
        if (blob && blob.size<=LIMIT) return new File([blob],mediaName(file,'.jpg'),{type:'image/jpeg'});
      }
    }
    throw new Error('画像を256KB以下にできませんでした');
  } finally { URL.revokeObjectURL(url); }
}
async function videoForQR(file) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream)
    throw new Error('この端末のブラウザは動画変換に対応していません');
  const mime=['video/webm;codecs=vp8,opus','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  if (!mime) throw new Error('WebM変換に対応していません');
  const url=URL.createObjectURL(file), video=document.createElement('video');
  let stream;
  try {
    video.src=url;video.playsInline=true;video.muted=true;
    await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=reject;});
    if (!Number.isFinite(video.duration) || video.duration<=0 || video.duration>30)
      throw new Error('動画は30秒以内を選んでください');
    const bitrate=Math.floor((LIMIT*0.75*8)/video.duration);
    if (bitrate<16000) throw new Error('動画が長すぎます。短い動画を選んでください');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const scale=Math.min(1,320/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.max(2,Math.round(video.videoWidth*scale));
    canvas.height=Math.max(2,Math.round(video.videoHeight*scale));
    stream=canvas.captureStream(12);
    const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:bitrate});
    const chunks=[];
    const result=new Promise((resolve,reject)=>{
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onerror=()=>reject(new Error('動画変換に失敗しました'));
      recorder.onstop=()=>resolve(new Blob(chunks,{type:'video/webm'}));
    });
    let active=true;
    const paint=()=>{if(!active)return;ctx.drawImage(video,0,0,canvas.width,canvas.height);requestAnimationFrame(paint);};
    video.onended=()=>{active=false;if(recorder.state==='recording')recorder.stop();};
    recorder.start();paint();await video.play();
    const blob=await result;
    if(blob.size>LIMIT)throw new Error('変換後も256KBを超えました。短い動画を選んでください');
    return new File([blob],mediaName(file,'.webm'),{type:'video/webm'});
  } finally {
    video.pause();video.removeAttribute('src');video.load();
    if(stream)stream.getTracks().forEach(t=>t.stop());
    URL.revokeObjectURL(url);
  }
}
mediaButton.onclick=async()=>{
  const file=selectedMedia;if(!file)return;
  stop();mediaButton.disabled=true;$('file').disabled=true;
  status('変換中。動画は再生時間ほどかかります。動画の音声は含みません。');
  try {
    const converted=file.type.startsWith('image/')?await imageForQR(file):await videoForQR(file);
    status('変換完了 '+Math.ceil(converted.size/1024)+'KB。QRを表示します。');
    await prepareSend(converted);
  } catch(e){status(e.message||'変換できませんでした');}
  finally{mediaButton.disabled=false;$('file').disabled=false;}
};
