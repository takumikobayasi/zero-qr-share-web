'use strict';
const $ = id => document.getElementById(id);
const LIMIT = 256 * 1024, CHUNK = 150;
let timer, frames = [], index = 0, stream, scanning = false, transfer, blobUrl;
const status = text => { $('status').textContent = text; };
function stop() {
  if (typeof opticalStop === "function") { opticalStop(); $('opticalStop').hidden=true; }
  delete $('qr').dataset.shown;
  clearTimeout(timer); timer = null;
  scanning = false;
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null; $('video').hidden = true;
  if (window.ZeroQR) ZeroQR.stopCamera();
}
function draw(text) {
  const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
  const size = qr.getModuleCount(), scale = Math.max(2, Math.floor(430 / (size + 8)));
  const canvas = $('qr'); canvas.hidden = false;
  canvas.width = canvas.height = (size + 8) * scale;
  if (!canvas.dataset.shown) { canvas.dataset.shown='1'; window.scrollTo(0,0); }
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#000';
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) if(qr.isDark(y,x)) ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale);
}
function tick() {
  if(!frames.length) return;
  draw(frames[index]); status('送信中 '+(index+1)+' / '+frames.length+'　受信完了まで繰り返します');
  index = (index+1)%frames.length;
  timer = setTimeout(tick, Number($('interval').value));
}
function encode(bytes) {
  let s=''; for(const b of bytes) s+=String.fromCharCode(b); return btoa(s);
}
function decode(text) {
  const s=atob(text); return Uint8Array.from(s,c=>c.charCodeAt(0));
}
async function digest(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function prepareSend(file) {
  stop(); if(!file)return;
  if(file.size>LIMIT){status('256KBを超えています。画像・動画は変換を試せます。');return;}
  try {
    const bytes=new Uint8Array(await file.arrayBuffer()), hash=await digest(bytes);
    const total=Math.max(1,Math.ceil(bytes.length/CHUNK));
    const name=file.name.slice(0,120);
    frames=Array.from({length:total},(_,i)=>'ZQR1:'+JSON.stringify({h:hash,n:name,s:bytes.length,i,t:total,d:encode(bytes.slice(i*CHUNK,(i+1)*CHUNK))}));
    index=0; $('pause').hidden=false; $('pause').textContent='表示を止める'; tick();
  }catch(e){status('ファイルを準備できませんでした');}
}
$('file').onchange = event => prepareSend(event.target.files[0]);
$('pause').onclick=()=>{
  if(timer){clearTimeout(timer);timer=null;$('pause').textContent='表示を再開';}
  else{$('pause').textContent='表示を止める';tick();}
};
$('guide').onclick=()=>{
  stop();
  const url=window.ZeroQR?ZeroQR.receiverUrl():location.href.split('#')[0];
  if(!url.startsWith('https://')){status('公開HTTPSページの準備が必要です');return;}
  draw(url);status('相手の標準カメラで読み取り、ブラウザで「受け取る」を押してください。その後、ファイルを選んで連続QRを表示します。');
};
window.onQRFrame = async text => {
  if(!scanning || !text.startsWith('ZQR1:'))return;
  try{
    const p=JSON.parse(text.slice(5));
    if(!/^[a-f0-9]{64}$/.test(p.h)||!Number.isInteger(p.s)||p.s<0||p.s>LIMIT||
       !Number.isInteger(p.i)||!Number.isInteger(p.t)||p.t!==Math.max(1,Math.ceil(p.s/CHUNK))||
       p.i<0||p.i>=p.t||typeof p.n!=='string'||p.n.length>120||typeof p.d!=='string'||p.d.length>200)return;
    const chunk=decode(p.d), expected=Math.min(CHUNK,Math.max(0,p.s-p.i*CHUNK));
    if(chunk.length!==expected)return;
    if(transfer && transfer.h!==p.h)return;
    if(!transfer) transfer={h:p.h,n:p.n,s:p.s,t:p.t,parts:new Map()};
    if(transfer.s!==p.s||transfer.t!==p.t||transfer.n!==p.n)return;
    transfer.parts.set(p.i,chunk); status('受信 '+transfer.parts.size+' / '+p.t);
    if(transfer.parts.size!==p.t)return;
    scanning=false;
    const bytes=new Uint8Array(p.s);
    for(let i=0;i<p.t;i++) bytes.set(transfer.parts.get(i),i*CHUNK);
    if(await digest(bytes)!==p.h){stop();status('整合性を確認できません。再受信してください');return;}
    stop();status('受信完了　'+transfer.n+'（'+bytes.length+'バイト）');
    if(blobUrl)URL.revokeObjectURL(blobUrl);
    const link=$('download'); blobUrl=URL.createObjectURL(new Blob([bytes])); link.href=blobUrl;
    link.download=transfer.n.replace(/[\\/\x00-\x1f]/g,'_')||'received.bin';link.hidden=false;
    if(window.ZeroQR)link.onclick=e=>{e.preventDefault();ZeroQR.saveFile(link.download,encode(bytes));};
  }catch(e){/* Ignore invalid frames. */}
};
$('receive').onclick=async()=>{
  stop();transfer=null;scanning=true;$('download').hidden=true;$('qr').hidden=true;
  status('相手の連続QRをカメラに向けてください');
  if(window.ZeroQR){ZeroQR.startCamera();return;}
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});
    const video=$('video');video.hidden=false;video.srcObject=stream;await video.play();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    const scan=()=>{
      if(!scanning)return;
      if(video.readyState>=2){canvas.width=video.videoWidth;canvas.height=video.videoHeight;
        ctx.drawImage(video,0,0);const image=ctx.getImageData(0,0,canvas.width,canvas.height);
        const qr=jsQR(image.data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'});
        if(qr)window.onQRFrame(qr.data);}
      setTimeout(scan,65);
    };scan();
  }catch(e){stop();status('カメラを開けません。ブラウザのカメラ許可を確認してください');}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
