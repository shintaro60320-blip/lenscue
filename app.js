'use strict';
const $ = id => document.getElementById(id);
const script = $('script'), studio = $('studio'), promptBox = $('prompt'), lines = $('lines');
const intro = '今日は、いつもの撮影を少し変えてみました。\nカメラのすぐそばに、話したいことが流れています。\n\nここで一度、深呼吸。\nあわてずに、目の前のひとりに話しかけるように。\n\nそれでは、今日のテーマに入りましょう。';
const key = 'lenscue.local.1';
const fields = ['speed','size','shade','frameWidth','frameHeight'];
const orientation = matchMedia('(orientation: portrait)');
let demoTall=false;
const normalNote = $('note').textContent;
let startPortrait = false, right = false, mode = 'edit', camera = null, clip = null, url = '', wake = null;
let moving = false, progress = 0, distance = 0, lineHeight = 0, seconds = 1;
let raf = 0, prev = 0, timer = 0, startTime = 0, drag = null, messageTimer = 0;
const time = s => [Math.floor(s/60),Math.floor(s%60)].map(x=>String(x).padStart(2,'0')).join(':');
const speed = () => Number($('speed').value);
const length = () => script.value.replace(/\s/g,'').length;
try {
  const data = JSON.parse(localStorage.getItem(key));
  if (data) {
    if (typeof data.text === 'string') script.value = data.text;
    for(const id of fields) if(Number.isFinite(data[id])) $(id).value = data[id];
    right = data.right === true;
  }
} catch {}
function update(save=true){
  const n=length(), size=+$('size').value;
  seconds=Math.max(1,60*n/speed());
  $('stats').textContent=n.toLocaleString()+' 字';
  $('estimate').textContent=n?'約 '+time(Math.ceil(seconds)):'';
  $('clear').disabled=!script.value;
  $('speedOut').textContent=speed()+' 字/分';
  $('sizeOut').textContent=size+' px';
  $('shadeOut').textContent=$('shade').value+' %';
  $('rate').textContent=speed();
  $('less').disabled=speed()<=+$('speed').min;
  $('more').disabled=speed()>=+$('speed').max;
  promptBox.style.fontSize=size+'px';
  promptBox.style.backgroundColor='rgba(0,0,0,'+$('shade').value/100+')';
  if(mode==='edit')renderPreview();
  if(save)try{
    localStorage.setItem(key, JSON.stringify({text:script.value,right,...Object.fromEntries(fields.map(id=>[id,+$(id).value]))}));
    $('local').textContent='この端末のブラウザに自動保存';
  }catch{$('local').textContent='自動保存できません。原稿を別に保管してください。'}
}
function dimensions(tall,w,h){
  const fw=+$('frameWidth').value/100, fh=+$('frameHeight').value/100;
  const width=tall?Math.min(w-24,w*(.67+.33*fw),650):Math.min(w-128,w*(.26+.4*fw),820);
  const room=tall?Math.min(h*.60,h-250,540):Math.min(h-132,480);
  const height=tall?Math.min(room,108+fh*(room-108)):Math.min(room,96+fh*(room-96));
  return {w:Math.max(116,Math.round(width)),h:Math.max(72,Math.round(height))};
}
function renderPreview(){
  const zoom=$('zoom').open, host=$(zoom?'largeArea':'previewArea'), dev=$('device');
  const size=+$('size').value;
  const phone=Math.min(innerWidth,innerHeight)<=520;
  const short=phone?Math.min(innerWidth,innerHeight):390, long=phone?Math.max(innerWidth,innerHeight):844;
  const w=demoTall?short:long, h=demoTall?long:short;
  const dims=dimensions(demoTall,w,h);
  const scale=Math.min(host.clientWidth/w,host.clientHeight/h);
  dev.classList.toggle('portrait',demoTall);
  dev.classList.toggle('onRight',right&&!demoTall);
  Object.assign(dev.style,{width:w+'px',height:h+'px',transform:'translate(-50%,-50%) scale('+scale+')'});
  const box=$('peek'), tx=$('peekText');
  Object.assign(box.style,{fontSize:size+'px',width:dims.w+'px',height:dims.h+'px',backgroundColor:'rgba(0,0,0,'+$('shade').value/100+')'});
  tx.textContent=(script.value.trim()||intro).replace(/\r\n?/g,'\n').replace(/\n{3,}/g,'\n\n').slice(0,2000);
  const lh=size*1.4;
  const prev=Math.min(Math.max(0,Math.round(dims.h*.4/lh-.5)),Math.max(0,Math.round(tx.offsetHeight/lh)-1));
  tx.style.transform='translateY('+(-lh*(prev+.5))+'px)';
  $('frameWidthOut').textContent='約'+Math.max(1,Math.floor((dims.w-27)/size))+'字';
  $('frameHeightOut').textContent='約'+Math.max(1,Math.floor(dims.h/lh))+'行';
  $('wideView').setAttribute('aria-pressed',String(!demoTall));
  $('tallView').setAttribute('aria-pressed',String(demoTall));
  $('flipDemo').hidden=demoTall;
  $('flipDemo').textContent=right?'左に移動':'右に移動';
}
$('wideView').onclick=()=>{demoTall=false;renderPreview()};
$('tallView').onclick=()=>{demoTall=true;renderPreview()};
$('flipDemo').onclick=()=>{right=!right;update()};
$('bigDemo').onclick=()=>{
  $('largeArea').append($('device'));$('zoom').showModal();renderPreview();
};
$('closeZoom').onclick=()=>$('zoom').close();
$('zoom').onclose=()=>{$('previewArea').append($('device'));renderPreview()};
new ResizeObserver(()=>{if(mode==='edit')renderPreview()}).observe($('previewArea'));
$('loadFile').onclick=()=>$('filePick').click();
$('filePick').onchange=async e=>{
  const file=e.target.files[0]; if(!file)return;
  e.target.value='';
  const label=$('fileHint'), ids=['loadFile','sample','practice','camera'];
  label.textContent='原稿を読み込んでいます…';
  ids.forEach(id=>$(id).disabled=true);
  try{
    const text=await readScriptFile(file);
    if(script.value.trim() && !confirm('現在の台本を選んだ原稿に置き換えますか？')){
      label.textContent='取り込みを取り消しました。';return;
    }
    script.value=text;script.scrollTop=0;update();note();
    label.textContent='取り込みました　'+file.name;
  }catch(error){label.textContent=error.message || '原稿を開けませんでした。'}
  finally{ids.forEach(id=>$(id).disabled=false)}
};
update(false);
for (const id of ['script',...fields]) $(id).oninput=()=>update();
$('clear').onclick=()=>{
  if(confirm('このブラウザの台本を消しますか？')){
    script.value='';$('fileHint').textContent='「取込」でファイルを選択　TXT・Word・MD・CSV';try{localStorage.removeItem(key)}catch{}update();script.focus();
  }
};
$('sample').onclick=()=>{
  if(!script.value.trim()||script.value===intro||confirm('現在の台本を例文に置き換えますか？')){
    $('fileHint').textContent='例文を表示しています';script.value=intro;script.scrollTop=0;update();
  }
};
$('help').onclick=()=>$('guide').showModal();
$('dismiss').onclick=()=>$('guide').close();
function note(msg=''){
  $('note').textContent=msg||normalNote;
  $('note').classList.toggle('error',!!msg);
  if(msg) $('note').scrollIntoView({block:'nearest'});
}
function message(msg,ms=0){
  clearTimeout(messageTimer);
  $('status').textContent=msg;
  if(ms)messageTimer=setTimeout(()=>message(''),ms);
}
function side(){
  studio.classList.toggle('right',right);
  $('side').querySelector('span').textContent=right?'左へ':'右へ';
}
$('side').onclick=()=>{right=!right;side();update()};
function draw(){
  lines.style.transform='translate3d(0,'+(-lineHeight/2-progress*distance)+'px,0)';
}
function layout(){
  if(mode==='edit'){update(false);return}
  if(studio.hidden)return;
  const dims=dimensions(orientation.matches,studio.clientWidth,studio.clientHeight);
  promptBox.style.width=dims.w+'px';promptBox.style.height=dims.h+'px';
  lineHeight=parseFloat(getComputedStyle(lines).lineHeight);
  distance=Math.max(0,lines.getBoundingClientRect().height-lineHeight);
  if(distance<1) distance=0;
  draw();
}
window.addEventListener('resize',layout);
new ResizeObserver(layout).observe(lines);
function frame(t){
  if(!moving)return;
  if(prev)progress=Math.min(1,progress+Math.max(0,Math.min(150,t-prev))/(seconds*1000));
  prev=t;
  draw();
  if(progress>=1){
    play(false);
    message(mode==='record'?'台本の最後です。録画は続いています':'台本の最後です',3000);
  }else raf=requestAnimationFrame(frame);
}
function play(on){
  cancelAnimationFrame(raf);prev=0;
  if(on && progress>=1)progress=0;
  moving=on && distance>0;
  $('toggle').innerHTML=moving?'<svg><use href="#pause"/></svg>台本停止':'<svg><use href="#play"/></svg>台本再生';
  if(moving) raf=requestAnimationFrame(frame);
  draw();
}
function toggle(){
  if(['ready','practice','record'].includes(mode)){
    if(!distance){message('台本は1行です',1500);return}
    message('');play(!moving);
  }
}
$('toggle').onclick=toggle;
$('rewind').onclick=()=>{progress=0;draw();message('先頭に戻りました',1000)};
$('less').onclick=()=>{$('speed').stepDown();update()};
$('more').onclick=()=>{$('speed').stepUp();update()};
promptBox.onpointerdown=e=>{
  if(!e.isPrimary||!['ready','practice','record'].includes(mode))return;
  promptBox.setPointerCapture(e.pointerId);
  drag={y:e.clientY,from:progress,moved:false};
};
promptBox.onpointermove=e=>{
  if(!drag||!e.isPrimary||!distance)return;
  const diff=drag.y-e.clientY;
  if(!drag.moved&&Math.abs(diff)<6)return;
  if(!drag.moved){play(false);message('');drag.moved=true;}
  progress=Math.max(0,Math.min(1,drag.from+diff/distance));draw();
};
promptBox.onpointerup=e=>{if(e.isPrimary&&drag){if(!drag.moved)toggle();drag=null}};
promptBox.onpointercancel=()=>{drag=null};
promptBox.onclick=e=>{if(e.detail===0)toggle()};
promptBox.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}};
function screen(next){
  mode=next;
  $('editor').hidden=next!=='edit';
  $('result').hidden=next!=='result';
  studio.hidden=['edit','result'].includes(next);
  studio.classList.toggle('practice',next==='practice');
  studio.classList.toggle('rolling',next==='record');
  studio.classList.toggle('waiting',next==='count');
  $('back').hidden=['record','ending'].includes(next);
  $('side').disabled=next==='ending';
  $('count').hidden=next!=='count';
  $('shutter').hidden=next==='practice';
  $('record').disabled=!['ready','count','record'].includes(next);
  $('tools').hidden=['opening','ending','count'].includes(next);
  const label=({record:'録画停止',count:'取消',ending:'処理中'})[next]||'録画開始';
  $('record').setAttribute('aria-label',label);$('recLabel').textContent=label;
  if(next==='practice')$('clock').textContent='練習';
  if(next==='ready')showFormat();
  if(next==='opening')$('clock').textContent='準備中';
}
function showFormat(){
  if(mode!=='ready')return;
  const {videoWidth:w,videoHeight:h}=$('live');
  const direction=w===h?'正方形':w>h?'横':'縦';
  $('clock').textContent=w && h ? direction+' '+w+'×'+h : '待機中';
  if(w && h && w!==h && orientation.matches!==(h>w)){
    message('映像は'+direction+'向きです。向きが違う場合はカメラを開き直してください',5000);
  }
}
$('live').addEventListener('resize',showFormat);
async function stayAwake(){
  try{
    if(!wake && navigator.wakeLock){
      const lock=await navigator.wakeLock.request('screen');
      if(studio.hidden||wake){lock.release().catch(()=>{});return}
      wake=lock;lock.onrelease=()=>{if(wake===lock)wake=null};
    }
  }catch{}
}
function release(){if(wake){wake.release().catch(()=>{});wake=null}}
function edit(msg=''){
  clearInterval(timer);play(false);message('');release();drag=null;
  camera?.close();camera=null;
  lines.textContent='';screen('edit');update(false);note(msg);
}
async function openStudio(practice){
  if(mode!=='edit')return;
  if(!length()){note('台本を入力するか、「例文」を押してください。');script.focus();return}
  script.blur();note();progress=0;side();
  lines.textContent=script.value.trim().replace(/\r\n?/g,'\n').replace(/\n{3,}/g,'\n\n');
  screen(practice?'practice':'opening');layout();play(practice);stayAwake();
  if(practice){message('タップで台本を停止・上下になぞって移動',2800);return}
  message('カメラとマイクの使用を許可してください');
  const cap=camera=new Capture($('live'),reason=>{if(cap===camera)finish(reason)});
  try{
    await cap.open();
    if(camera!==cap)return;
    if(document.hidden){edit('撮影画面を開き直してください。');return}
    message('最初は短く試し撮り。録画中は向きを固定してください',4000);screen('ready');
  }catch(e){if(camera===cap)edit(e.message)}
}
$('practice').onclick=()=>openStudio(true);
$('camera').onclick=()=>openStudio(false);
$('back').onclick=()=>{if(!['record','ending'].includes(mode))edit()};
function cancelCount(msg=''){
  clearInterval(timer);screen('ready');message(msg,3000);
}
function countdown(){
  play(false);screen('count');message('');
  const deadline=performance.now()+3000;
  $('count').textContent='3';
  timer=setInterval(()=>{
    const left=Math.ceil((deadline-performance.now())/1000);
    if(left>0){$('count').textContent=left;return}
    clearInterval(timer);
    if(document.hidden){edit('撮影を中止しました。');return}
    try{camera.start()}catch(e){edit(e.message);return}
    startPortrait=orientation.matches;screen('record');startTime=performance.now();$('clock').textContent='00:00';
    timer=setInterval(()=>{$('clock').textContent=time((performance.now()-startTime)/1000)},250);
    play(true);stayAwake();
  },60);
}
$('record').onclick=()=>{
  if(mode==='ready')countdown();
  else if(mode==='count')cancelCount();
  else if(mode==='record')finish();
};
const saveHelp='ページを閉じる前に端末に保存し、保存先で動画を確認してください。';
async function finish(reason=''){
  if(mode!=='record')return;
  clearInterval(timer);play(false);screen('ending');message('動画を準備しています…');
  const elapsed=time((performance.now()-startTime)/1000);
  try{clip=await camera.stop()}catch(e){edit(e.message);return}
  camera.close();camera=null;release();message('');screen('result');
  url=URL.createObjectURL(clip);
  $('playback').src=url;
  $('download').href=url;$('download').download=clip.name;
  $('metadata').textContent=elapsed+'　'+clip.name.split('.').pop().toUpperCase()+'　'+(clip.size<1e6?Math.ceil(clip.size/1000)+' KB':(clip.size/1e6).toFixed(1)+' MB');
  $('warning').textContent=reason?reason+' 動画の末尾と音声を確認してください。':'';
  $('saveNote').textContent=saveHelp;
  let shareable=false;
  try{shareable=!!navigator.share&&!!navigator.canShare?.({files:[clip]})}catch{}
  $('share').hidden=!shareable;
  $('download').classList.toggle('primary',!shareable);
  window.scrollTo(0,0);
}
$('playback').onerror=()=>{if(clip)$('warning').textContent+=' この画面で再生できません。保存して端末のプレーヤーで確認してください。'};
$('share').onclick=async()=>{
  if(!clip)return;
  const current=clip;
  try{
    await navigator.share({files:[clip]});
    if(current===clip)$('saveNote').textContent=saveHelp;
  }catch(e){if(current===clip)$('saveNote').textContent=e.name==='AbortError'?'共有をキャンセルしました。動画はまだこの画面にあります。':'共有できませんでした。「動画を保存」をお試しください。'}
};
$('retake').onclick=()=>{
  if(!confirm('端末への保存は済みましたか？ この画面の動画を破棄して編集に戻ります。'))return;
  clip=null;$('playback').pause();$('playback').removeAttribute('src');$('playback').load();
  $('download').removeAttribute('href');URL.revokeObjectURL(url);url='';edit();
};
function background(){
  if(mode==='record')finish('画面が切り替わり、録画が中断されました。');
  else if(['ready','count','opening'].includes(mode))edit('画面が切り替わったためカメラを閉じました。');
  else if(mode==='practice'){play(false);release()}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)background();else if(!studio.hidden)stayAwake()});
window.addEventListener('pagehide',background);
window.addEventListener('beforeunload',e=>{if(clip||['record','ending'].includes(mode)){e.preventDefault();e.returnValue=true}});
orientation.addEventListener('change',()=>{
  if(mode==='count')cancelCount('向きが変わりました。画角を確認してください');
  if(mode==='record')message(startPortrait===orientation.matches?'':'録画開始時の向きに戻してください');
  layout();
});


