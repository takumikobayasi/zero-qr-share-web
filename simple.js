const nativeShare=!!(window.ZeroQR && ZeroQR.shareSelected);
if(nativeShare){
  for(const [value,label] of [['wifi','Wi-Fiで送る'],['bluetooth','Bluetoothなどで共有']]){
    const option=document.createElement('option');option.value=value;option.textContent=label;$('method').appendChild(option);
  }
}
$('sendMain').onclick=()=>$('file').click();
$('file').onchange=()=>{
  stop();
  const file=$('file').files[0];
  $('sendPanel').hidden=!file;
  $('sendSettings').hidden=true;
  if(file){$('fileName').textContent=file.name+'（'+Math.ceil(file.size/1024)+'KB）';status('送信開始を選んでください。');}
};
$('settingsToggle').onclick=()=>{$('sendSettings').hidden=!$('sendSettings').hidden;};
$('sendStart').onclick=()=>{
  const file=$('file').files[0];if(!file)return;
  const method=$('method').value;
  if(method==='bluetooth'){ZeroQR.shareSelected();return;}
  if(method==='wifi'){$('local').onclick();return;}
  if(method==='auto' && nativeShare){$('easyShare').onclick();return;}
  if(file.size>OPT_LIMIT){status('QRは8MBまでです。ZEROではWi-Fi共有を選べます。');return;}
  $('opticalSend').click();
};
$('receive').addEventListener('click',()=>{$('sendPanel').hidden=true;});

if(new URLSearchParams(location.search).get('receive')==='1'){
  window.addEventListener('load',()=>{
    status('受信カメラを起動します。許可が必要な場合は許可してください。');
    $('receive').click();
  },{once:true});
}

if(new URLSearchParams(location.search).get('send')==='1'){
  window.addEventListener('load',()=>{
    status('送るを押してファイルを選んでください。');
    $('sendMain').focus();
  },{once:true});
}

if(new URLSearchParams(location.search).get('send')==='1'){
  $('sendStart').textContent='共有メニューを開く';
  $('sendStart').onclick=async()=>{
    const file=$('file').files[0];if(!file)return;
    if(navigator.canShare && navigator.canShare({files:[file]})){
      try {await navigator.share({files:[file],title:'ZEROへ送る'});}
      catch(e){if(e.name!=='AbortError')status('共有できませんでした。Wi-Fi転送に切り替えてください。');}
    }else status('ファイル共有に非対応です。ZERO側でWi-Fi転送に切り替えてください。');
  };
  $('settingsToggle').hidden=true;
}
