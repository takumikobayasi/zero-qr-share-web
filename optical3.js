// ZQR3 uses independent XOR equations within each group of eight blocks.
const O3_SIZE=200, O3_GROUP=8;
let o3send=null,o3timer=null,o3rx=null;
window.stopOpt3=()=>{clearTimeout(o3timer);o3timer=null;o3send=null;o3rx=null;};
window.opt3Active=()=>!!o3send;
function o3Mask(slot,cycle,group) {
  if(slot<8)return 1<<slot;
  const first=[255,85,51,15];
  if(cycle===0)return first[slot-8];
  let x=((cycle*2654435761)^(group*2246822519)^(slot*3266489917))>>>0;
  x^=x<<13;x^=x>>>17;x^=x<<5;
  return (x&255)||255;
}
function o3Packet(group,mask) {
  const {bytes,hash,name,total}=o3send, block=new Uint8Array(O3_SIZE);
  for(let j=0;j<8;j++)if(mask&(1<<j)){
    const offset=(group*8+j)*O3_SIZE;
    for(let k=0;k<O3_SIZE && offset+k<bytes.length;k++)block[k]^=bytes[offset+k];
  }
  return 'ZQR3:'+JSON.stringify([hash,name,bytes.length,total,group,mask,encode(block)]);
}
function o3Tick(){
  if(!o3send)return;
  const s=o3send, groups=Math.ceil(s.total/8), windowSize=16;
  const start=Math.floor(s.step/(windowSize*12))*windowSize;
  const count=Math.min(windowSize,groups-start);
  const local=s.step-start*12;
  const slot=Math.floor(local/count),group=start+(local%count);
  const mask=o3Mask(slot,s.cycle,group);
  const valid=Math.min(8,s.total-group*8);
  const useful=mask&((1<<valid)-1);
  if(useful)draw(o3Packet(group,useful));
  status('QR送信 周回 '+(s.cycle+1)+'　組 '+(group+1)+' / '+groups);
  s.step++;
  // Each window contains 12 slots per group, including the final short window.
  if(s.step>=groups*12){s.step=0;s.cycle++;}
  o3timer=setTimeout(o3Tick,Number($('interval').value));
}
$('opticalSend').onclick=async()=>{
  const file=$('file').files[0];
  if(!file||file.size>OPT_LIMIT){status('8MB以下のファイルを選んでください');return;}
  stop();frames=[];
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    o3send={bytes,hash:await digest(bytes),name:file.name.slice(0,100),
      total:Math.max(1,Math.ceil(bytes.length/O3_SIZE)),step:0,cycle:0};
    $('opticalStop').hidden=false;o3Tick();
  }catch(e){status('送信を準備できませんでした');}
};
const previousO3Receiver=window.onQRFrame;
window.onQRFrame=async text=>{
  if(!text.startsWith('ZQR3:'))return previousO3Receiver(text);
  if(!scanning)return;
  try{
    const [hash,name,size,total,group,mask,data]=JSON.parse(text.slice(5));
    if(typeof hash!=='string'||! /^[a-f0-9]{64}$/.test(hash)||typeof name!=='string'||name.length>100||
      !Number.isInteger(size)||size<0||size>OPT_LIMIT||total!==Math.max(1,Math.ceil(size/O3_SIZE))||
      !Number.isInteger(group)||group<0||group>=Math.ceil(total/8)||
      !Number.isInteger(mask)||mask<1||mask>255||typeof data!=='string'||data.length!==268)return;
    const valid=Math.min(8,total-group*8);
    if(mask>=(1<<valid))return;
    const bytes=decode(data);if(bytes.length!==O3_SIZE)return;
    if(!o3rx)o3rx={hash,name,size,total,groups:new Map(),blocks:new Map(),rank:0};
    const r=o3rx;if(r.hash!==hash||r.name!==name||r.size!==size||r.total!==total)return;
    if(r.blocks.has(group*8))return;
    let rows=r.groups.get(group);
    if(!rows){rows=new Map();r.groups.set(group,rows);}
    let m=mask, value=new Uint8Array(bytes);
    for(let bit=0;bit<8;bit++)if((m&(1<<bit)) && rows.has(bit)){
      const row=rows.get(bit);m^=row.mask;
      for(let k=0;k<O3_SIZE;k++)value[k]^=row.value[k];
    }
    if(!m)return;
    let pivot=0;while(!(m&(1<<pivot)))pivot++;
    const row={mask:m,value};
    for(const other of rows.values())if(other.mask&(1<<pivot)){
      other.mask^=m;for(let k=0;k<O3_SIZE;k++)other.value[k]^=value[k];
    }
    rows.set(pivot,row);r.rank++;
    if(rows.size===valid){
      for(let j=0;j<valid;j++){
        const solved=rows.get(j);if(!solved||solved.mask!==(1<<j))return;
        r.blocks.set(group*8+j,solved.value);
      }
      r.groups.delete(group);
    }
    status('受信 '+r.rank+' / '+total+'　'+Math.floor(100*r.rank/total)+'%');
    if(r.rank!==total)return;
    scanning=false;
    const output=new Uint8Array(size);
    for(let i=0;i<total;i++){
      const offset=i*O3_SIZE;
      output.set(r.blocks.get(i).subarray(0,Math.min(O3_SIZE,size-offset)),offset);
    }
    if(await digest(output)!==hash){stop();status('整合性を確認できません。再受信してください。');return;}
    stop();
    const link=$('download');if(blobUrl)URL.revokeObjectURL(blobUrl);
    blobUrl=URL.createObjectURL(new Blob([output]));link.href=blobUrl;
    link.download=name.replace(/[\\\\/\x00-\x1f]/g,'_')||'received.bin';link.hidden=false;
    status('受信完了 '+link.download);
    if(window.ZeroQR){
      const save=()=>{link.hidden=true;ZeroQR.saveFile(link.download,encode(output));};
      link.onclick=e=>{e.preventDefault();save();};
      window.onQRSaveResult=success=>{
        if(success && window.showDownloadsLink)window.showDownloadsLink();
        if(!success)link.hidden=false;
        status(success?'受信・保存完了 '+link.download:'保存失敗。再試行してください。');
      };
      save();
    }
  }catch(e){/* Ignore malformed frames. */}
};
