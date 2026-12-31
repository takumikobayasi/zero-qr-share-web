// ZQR2: systematic blocks plus one XOR recovery block per group.
const OPT_LIMIT=8*1024*1024, OPT_BLOCK=400, OPT_GROUP=8;
let optical=null, opticalTimer=null, opticalRx=null;
const oldQRFrame=window.onQRFrame;
function opticalStop() {
  if(window.stopOpt3)window.stopOpt3();
  clearTimeout(opticalTimer);opticalTimer=null;optical=null;opticalRx=null;
}
function opticalPacket(group,slot) {
  const {bytes,hash,name,total}=optical;
  const block=new Uint8Array(OPT_BLOCK);
  if(slot===OPT_GROUP) {
    for(let j=0;j<OPT_GROUP;j++) {
      const offset=(group*OPT_GROUP+j)*OPT_BLOCK;
      for(let k=0;k<OPT_BLOCK && offset+k<bytes.length;k++)block[k]^=bytes[offset+k];
    }
  } else {
    const offset=(group*OPT_GROUP+slot)*OPT_BLOCK;
    block.set(bytes.subarray(offset,Math.min(offset+OPT_BLOCK,bytes.length)));
  }
  return 'ZQR2:'+JSON.stringify([hash,name,bytes.length,total,group,slot,encode(block)]);
}
function opticalTick() {
  if(!optical)return;
  const groups=Math.ceil(optical.total/OPT_GROUP);
  const group=optical.step%groups, slot=Math.floor(optical.step/groups);
  if(slot===OPT_GROUP || group*OPT_GROUP+slot<optical.total) {
    draw(opticalPacket(group,slot));
  }
  status('高速QR送信 '+(optical.step+1)+' / '+(groups*(OPT_GROUP+1))+'　繰り返し表示');
  optical.step=(optical.step+1)%(groups*(OPT_GROUP+1));
  opticalTimer=setTimeout(opticalTick,Number($('interval').value));
}
$('opticalSend').onclick=async()=>{
  const file=$('file').files[0];
  if(!file || file.size>OPT_LIMIT){status('8MB以下のファイルを選んでください');return;}
  stop();opticalStop();frames=[];$('pause').hidden=true;
  try {
    const bytes=new Uint8Array(await file.arrayBuffer());
    optical={bytes,hash:await digest(bytes),name:file.name.slice(0,100),
      total:Math.max(1,Math.ceil(bytes.length/OPT_BLOCK)),step:0};
    $('opticalStop').hidden=false;opticalTick();
  } catch(e){status('送信を準備できませんでした');}
};
$('opticalStop').onclick=()=>{opticalStop();$('opticalStop').hidden=true;$('qr').hidden=true;status('QR送信を終了しました');};
$('file').addEventListener('change',()=>{
  opticalStop();$('opticalStop').hidden=true;
  $('opticalSend').hidden=!$('file').files.length;
});
$('receive').addEventListener('click',()=>{opticalStop();$('opticalStop').hidden=true;});
window.onQRFrame=async text=>{
  if(!text.startsWith('ZQR2:'))return oldQRFrame(text);
  if(!scanning)return;
  try {
    const [hash,name,size,total,group,slot,data]=JSON.parse(text.slice(5));
    if(typeof hash!=='string'||! /^[a-f0-9]{64}$/.test(hash) ||
       typeof name!=='string'||name.length>100 || !Number.isInteger(size)||size<0||size>OPT_LIMIT ||
       total!==Math.max(1,Math.ceil(size/OPT_BLOCK)) || !Number.isInteger(group)||group<0||
       group>=Math.ceil(total/OPT_GROUP)||!Number.isInteger(slot)||slot<0||slot>OPT_GROUP ||
       typeof data!=='string'||data.length!==Math.ceil(OPT_BLOCK/3)*4)return;
    const bytes=decode(data);if(bytes.length!==OPT_BLOCK)return;
    if(!opticalRx)opticalRx={hash,name,size,total,blocks:new Map(),parity:new Map()};
    const r=opticalRx;
    if(r.hash!==hash||r.name!==name||r.size!==size||r.total!==total)return;
    const base=group*OPT_GROUP, end=Math.min(base+OPT_GROUP,total);
    if(slot===OPT_GROUP)r.parity.set(group,bytes);
    else if(base+slot<end)r.blocks.set(base+slot,bytes);
    const parity=r.parity.get(group);
    if(parity){
      let missing=-1,count=0;
      for(let i=base;i<end;i++)if(!r.blocks.has(i)){missing=i;count++;}
      if(count===1){
        const recovered=new Uint8Array(parity);
        for(let i=base;i<end;i++)if(i!==missing){
          const part=r.blocks.get(i);
          for(let k=0;k<OPT_BLOCK;k++)recovered[k]^=part[k];
        }
        r.blocks.set(missing,recovered);
      }
      if(count<=1)r.parity.delete(group);
    }
    status('高速QR受信 '+r.blocks.size+' / '+total);
    if(r.blocks.size!==total)return;
    scanning=false;
    const output=new Uint8Array(size);
    for(let i=0;i<total;i++){
      const offset=i*OPT_BLOCK;
      output.set(r.blocks.get(i).subarray(0,Math.min(OPT_BLOCK,size-offset)),offset);
    }
    if(await digest(output)!==hash){stop();opticalRx=null;status('整合性を確認できません。再受信してください');return;}
    stop();opticalRx=null;
    const link=$('download');
    if(blobUrl)URL.revokeObjectURL(blobUrl);
    blobUrl=URL.createObjectURL(new Blob([output]));
    link.href=blobUrl;link.download=name.replace(/[\\/\x00-\x1f]/g,'_')||'received.bin';link.hidden=false;
    status('受信完了 '+link.download);
    if(window.ZeroQR){
      const save=()=>{link.hidden=true;ZeroQR.saveFile(link.download,encode(output));};
      link.onclick=e=>{e.preventDefault();save();};
      window.onQRSaveResult=success=>{if(!success)link.hidden=false;status(success?'受信・保存完了 '+link.download:'保存失敗。再試行してください。');};
      save();
    }
  } catch(e){/* Ignore malformed frames. */}
};
