'use strict';
const $=s=>document.querySelector(s),uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const initial=()=>{const zones=[{id:'z1',name:'팽이(베이블레이드) 존',direction:'←',note:'우승 시 1코인 지급!',groups:[{id:'g1',name:'일반석',price:'2코인',status:'auto'}]},{id:'z2',name:'팬사인존',direction:'↑',note:'',groups:[{id:'g2',name:'일반석',price:'1코인',status:'auto'}]},{id:'z3',name:'최면 & 수면존',direction:'↑',note:'',groups:[{id:'g3',name:'비즈니스',price:'2코인',status:'auto'},{id:'g4',name:'이코노미',price:'1코인',status:'auto'}]}];let objects=[];const add=(g,n,x,y)=>{for(let i=0;i<n;i++)objects.push({id:uid(),type:'seat',group:g,name:String(i+1),x:x+i%3*14,y:y+Math.floor(i/3)*16,w:12,h:13,start:null});};add('g1',5,4,5);add('g2',5,54,5);add('g3',2,4,66);add('g4',3,54,66);objects.push({id:uid(),type:'wall',name:'가벽',x:48,y:2,w:2,h:96},{id:uid(),type:'wall',name:'가벽',x:2,y:45,w:96,h:2});return {title:'FESTIVAL GUIDE',mode:'count',threshold:70,seconds:8,auto:true,zones,objects,history:[]}};
const config=window.FESTIVAL_FIREBASE||{};
const configured=!!(config.apiKey&&config.authDomain&&config.projectId&&config.appId);
const KEY='festival-guide-github-v2-'+(configured?config.projectId:'demo');let state;try{state=JSON.parse(localStorage.getItem(KEY))||initial();if(!Array.isArray(state.zones)||!Array.isArray(state.objects))state=initial()}catch{state=initial()}
const MENU_PIN_KEY='festival-guide-menu-pinned';let menuPinned=false,pinnedSlide=0;try{const saved=localStorage.getItem(MENU_PIN_KEY);menuPinned=['1','price','status'].includes(saved);pinnedSlide=saved==='status'?1:0}catch{}
let view=location.hash==='#admin'?'admin':'display',tab='operation',slide=menuPinned?pinnedSlide:0,selected=null,filter='all',lastSlide=Date.now(),animate=false,installEvent=null,drag=null,revision=0,saving=false,queued=false,toastTimer,pending=false;
let authAPI=null,dbAPI=null,auth=null,db=null,board=null,user=null,pinSession=false,pinBusy=false,pinError='',authReady=!configured,remoteReady=false,connected=false,latest=null,cloudError='',connection=configured?'Firebase 연결 중':'체험 모드 · 이 기기에만 저장';
if(!configured&&!localStorage.getItem(KEY))localStorage.setItem(KEY,JSON.stringify(state));
const isAdmin=()=>!!user&&(user.uid===config.adminUid||pinSession);
const canEdit=()=>!configured||(isAdmin()&&remoteReady&&connected&&!cloudError);
const groups=()=>state.zones.flatMap(z=>z.groups.map(g=>({...g,zone:z.name}))),groupOf=id=>groups().find(g=>g.id===id),seats=g=>state.objects.filter(o=>o.type==='seat'&&(!g||o.group===g)),stats=g=>{const all=seats(g),used=all.filter(o=>o.start!=null).length;return {total:all.length,used,left:all.length-used}},status=g=>{const s=stats(g.id);return g.status==='free'?'free':g.status==='busy'?'busy':s.total>0&&s.used/s.total*100>=state.threshold?'busy':'free'},duration=start=>{let t=Math.max(0,Math.floor((Date.now()-start)/1000));return [Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(n=>String(n).padStart(2,'0')).join(':')};
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2500)}
function store(){localStorage.setItem(KEY,JSON.stringify(state))}
function save(){store();if(configured){queued=true;syncWrite()}}
function acceptRecord(record,force=false){
  latest=record;
  if(!record){revision=0;remoteReady=true;updateSync();return}
  try{
    const next=JSON.parse(record.payload);
    if(!valid(next))throw Error('저장된 설정 형식 오류');
    if(revision===record.revision&&remoteReady&&!force)return;
    revision=record.revision;remoteReady=true;state=next;store();
    if(!document.activeElement?.matches('input,select')||force)render();else pending=true;
  }catch(e){cloudError='저장된 데이터 형식 오류';updateSync()}
}
async function syncWrite(){
  if(saving||!queued||!canEdit())return;
  saving=true;queued=false;
  const base=revision,snapshot=JSON.stringify(state);
  connection='Firebase 저장 중';updateSync();
  try{
    const result=await dbAPI.runTransaction(board,current=>{
      if((current?.revision||0)!==base)return;
      return {revision:base+1,payload:snapshot};
    },{applyLocally:false});
    if(!result.committed){
      queued=false;acceptRecord(result.snapshot.val(),true);
      toast('다른 관리자가 먼저 수정했습니다. 최신 상태를 불러왔어요. 다시 시도하세요.');
    }else{
      const saved=result.snapshot.val();
      if(latest&&latest.revision>saved.revision){
        queued=false;acceptRecord(latest,true);toast('다른 관리자 변경을 불러왔습니다.');
      }else{
        revision=saved.revision;latest=saved;
        if(view==='admin'&&revision===1&&!document.activeElement?.matches('input,select'))render();
      }
    }
  }catch(e){
    queued=false;toast('Firebase 저장 실패: '+(e.code||e.message));
    if(latest)acceptRecord(latest,true);
    else {remoteReady=false;cloudError='초기 저장 실패 · 설정과 DB 규칙 확인';render()}
  }finally{
    saving=false;connection=connected?'Firebase 실시간 연결':'Firebase 연결 끊김';updateSync();
    if(queued)syncWrite();
  }
}
async function bootCloud(){
  if(!configured)return;
  try{
    const base='https://www.gstatic.com/firebasejs/10.14.1/';
    const [appAPI,a,d]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
    authAPI=a;dbAPI=d;
    const {adminUid,...firebaseConfig}=config;
    const fb=appAPI.initializeApp(firebaseConfig);
    auth=a.getAuth(fb);
    if(config.databaseURL){db=d.getDatabase(fb);board=d.ref(db,'festival/board')}
    a.onAuthStateChanged(auth,async u=>{
      if(pinBusy){user=u;authReady=true;return}
      user=u;pinSession=false;authReady=!u||!u.isAnonymous;
      if(u?.isAnonymous&&db){
        try{const snap=await d.get(d.ref(db,'festival/adminSessions/'+u.uid));if(auth.currentUser?.uid===u.uid)pinSession=snap.exists()}catch{}
      }
      if(auth.currentUser?.uid!==(u?.uid))return;
      authReady=true;if(!pinBusy)render();
    });
    if(!db){connection='Realtime Database 주소 설정 대기';updateSync();return}
    d.onValue(d.ref(db,'.info/connected'),snap=>{
      connected=snap.val()===true;
      connection=connected?'Firebase 실시간 연결':'Firebase 연결 끊김';
      updateSync();if(connected&&queued)syncWrite();
    });
    d.onValue(board,snap=>{
      const record=snap.val();
      if(saving||queued||drag){latest=record;return}
      cloudError='';
      acceptRecord(record);if(view==='admin'&&!document.activeElement?.matches('input,select'))render();
    },err=>{cloudError='DB 읽기 실패 · Firebase Rules 확인';connection=cloudError;remoteReady=false;updateSync();render()});
  }catch(e){cloudError='Firebase 연결 실패 · 인터넷과 설정 확인';connection=cloudError;authReady=true;render()}
}
function loginScreen(){
  const message=!authReady?'관리자 인증 확인 중…':'관리자 PIN을 입력하세요. 한 번 인증하면 이 기기에서 유지됩니다.';
  return '<div class="panel pin-box"><h1>축제 운영 관리자</h1><p class="muted">'+esc(message)+'</p>'+
  (authReady&&auth&&db?'<form id="pinForm" class="fields"><label>관리자 PIN<input name="pin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN 입력" pattern="[0-9]{4,12}" minlength="4" maxlength="12" required></label><button class="primary" type="submit" '+(pinBusy?'disabled':'')+'>'+(pinBusy?'확인 중…':'입장')+'</button></form>':'')+
  (pinError?'<p role="alert" style="color:#b52b3b;font-weight:700">'+esc(pinError)+'</p>':'')+
  (cloudError?'<p class="muted">'+esc(cloudError)+'</p>':'')+'<button data-act="display">안내판으로 돌아가기</button></div>';
}
document.addEventListener('submit',async e=>{
  if(e.target.id!=='pinForm')return;
  e.preventDefault();if(pinBusy||!auth||!db)return;
  const input=e.target.elements.pin,entered=input.value.trim();
  if(!/^[0-9]{4,12}$/.test(entered))return;
  pinBusy=true;pinError='';render();
  try{
    await authAPI.setPersistence(auth,authAPI.browserLocalPersistence);
    if(auth.currentUser&&!auth.currentUser.isAnonymous)await authAPI.signOut(auth);
    const u=auth.currentUser|| (await authAPI.signInAnonymously(auth)).user;
    const sessionRef=dbAPI.ref(db,'festival/adminSessions/'+u.uid);
    try{await dbAPI.set(sessionRef,entered)}
    catch(err){
      const numeric=Number(entered);
      if(!/permission.?denied/i.test(err.code||err.message)||!Number.isSafeInteger(numeric)||String(numeric)!==entered)throw err;
      await dbAPI.set(sessionRef,numeric);
    }
    user=u;pinSession=true;authReady=true;pinError='';
  }catch(err){
    pinSession=false;authReady=true;
    pinError=err.code==='auth/operation-not-allowed'?'Firebase에서 익명 인증을 먼저 활성화하세요.':err.code==='PERMISSION_DENIED'||err.code==='permission-denied'?'PIN이 틀렸거나 Firebase 규칙 설정이 완료되지 않았습니다.':'인증 실패: '+(err.code||err.message);
  }finally{pinBusy=false;render()}
});
function updateSync(){let a=$('#sync');if(a)a.textContent=cloudError||connection;let b=$('#liveStatus');if(b)b.textContent=configured?(connected&&remoteReady?(revision>0?'실시간 연동':'초기 데이터 등록 대기'):'연결 대기 · 마지막 정보'):'축제 운영 중'}
let fadeLayer=null;
function clearFade(){if(fadeLayer){fadeLayer.remove();fadeLayer=null}$('#app').classList.remove('page-slide-in');document.body.classList.remove('page-sliding')}
function selectView(v){clearFade();view=v;location.hash=v==='admin'?'admin':'display';if(v==='display')lastSlide=Date.now();render()}
function toggleMenuPin(){
  menuPinned=!menuPinned;
  if(menuPinned)pinnedSlide=slide;
  try{localStorage.setItem(MENU_PIN_KEY,menuPinned?(pinnedSlide===1?'status':'price'):'0')}catch{}
  lastSlide=Date.now();clearFade();render();
}
function switchSlide(i){
  if(menuPinned&&i!==pinnedSlide)return;
  if(slide===i){lastSlide=Date.now();return}
  clearFade();
  const previous=view==='display'?$('#app .screen'):null;
  if(previous&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    const layer=previous.cloneNode(true);
    layer.classList.add('page-slide-out');
    layer.setAttribute('aria-hidden','true');
    layer.inert=true;
    layer.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
    fadeLayer=layer;
    document.body.classList.add('page-sliding');
    document.body.appendChild(layer);
    $('#app').classList.add('page-slide-in');
    layer.addEventListener('animationend',()=>{if(fadeLayer===layer)clearFade()},{once:true});
    setTimeout(()=>{if(fadeLayer===layer)clearFade()},2100);
  }
  slide=i;lastSlide=Date.now();animate=false;render();
}
function groupDisplay(g,zone){const s=stats(g.id),single=zone.groups.length===1,st=status(g),note=slide===0&&single&&zone.note,mode=['count','status'].includes(zone.displayMode)?zone.displayMode:state.mode;let value,cls='';if(slide===0)value=esc(g.price);else if((mode==='status'||zone.id==='z3'||(zone.name.includes('최면')&&zone.name.includes('수면')))&&s.total>0&&s.left===0){value='만석';cls='full'}else if(mode==='status'){value=st==='free'?'여유':'혼잡';cls=st}else{value=s.left+'자리 남음<small>'+s.used+'/'+s.total+' 사용 중</small>';cls=s.left===0?'full':st}return '<div class="group '+cls+(single?' single':' multi')+(note?' has-note':'')+'"><span class="group-label">'+esc(single?(slide===0?'이용 가격':'현재 현황'):g.name)+'</span>'+(note?'<span class="group-note">'+esc(zone.note)+'</span>':'')+'<span class="group-value">'+value+'</span></div>'}
function display(){return '<div class="screen '+(slide===0?'price-screen':'status-screen')+'"><div class="display-top"><span class="brand">'+esc(state.title)+'</span><span class="live" id="liveStatus">'+esc(configured?(connected&&remoteReady?(revision>0?'실시간 연동':'초기 데이터 등록 대기'):'연결 대기 · 마지막 정보'):'축제 운영 중')+'</span></div><div class="heading"><div><h1>'+(slide===0?'가격표':'실시간 혼잡도')+'</h1></div><span class="page-num">0'+(slide+1)+' / 02</span></div><div class="slides"><div class="slide '+(animate?'enter':'')+'">'+state.zones.map(z=>'<section class="zone-card"><div class="zone-top"><div class="arrow">'+esc(z.direction)+'</div><div class="zone-name">'+esc(z.name)+'</div></div><div class="group-list '+(z.groups.length===1?'single-list':'multi-list')+'">'+z.groups.map(g=>groupDisplay(g,z)).join('')+'</div>'+(slide===0&&z.note&&z.groups.length!==1?'<p class="note">'+esc(z.note)+'</p>':'')+'</section>').join('')+'</div></div><footer class="display-foot"><div class="dots"><button class="dot '+(slide===0?'on':'')+'" data-act="slide" data-id="0" aria-label="가격표" '+(menuPinned&&pinnedSlide!==0?'disabled aria-disabled="true"':'')+'></button><button class="dot '+(slide===1?'on':'')+'" data-act="slide" data-id="1" aria-label="혼잡도" '+(menuPinned&&pinnedSlide!==1?'disabled aria-disabled="true"':'')+'></button></div><div class="foot-actions"><button class="pin-menu '+(menuPinned?'pinned':'')+'" data-act="pin-menu" aria-pressed="'+menuPinned+'">'+(menuPinned?'고정 해제':'화면 고정')+'</button><button class="ghost" data-act="fullscreen" aria-label="전체 화면">⛶</button>'+(installEvent?'<button class="ghost" data-act="install">설치</button>':'')+'<button class="ghost" data-act="admin">관리</button></div></footer></div>'}
const field=(label,attrs,value,type='text')=>'<label>'+esc(label)+'<input type="'+type+'" '+attrs+' value="'+esc(value)+'"></label>';
const opts=(list,now)=>list.map(([v,l])=>'<option value="'+esc(v)+'" '+(String(v)===String(now)?'selected':'')+'>'+esc(l)+'</option>').join('');
const select=(label,attrs,list,now)=>'<label>'+esc(label)+'<select '+attrs+'>'+opts(list,now)+'</select></label>';
const action=(name,label,id='',cls='')=>'<button class="'+cls+'" data-act="'+name+'" data-id="'+esc(id)+'">'+label+'</button>';
function objectMarkup(o){const g=groupOf(o.group),used=o.start!=null;return '<button class="obj '+o.type+(used?' used':'')+(selected===o.id&&tab==='layout'?' selected':'')+'" data-obj="'+esc(o.id)+'" style="left:'+o.x+'%;top:'+o.y+'%;width:'+o.w+'%;height:'+o.h+'%" title="'+esc(o.type==='seat'?(g?.zone||'')+' '+(g?.name||'')+' '+o.name:'가벽')+'">'+(o.type==='seat'?'<span>'+esc(o.name)+'</span><small '+(used?'data-start="'+o.start+'"':'')+'>'+(used?duration(o.start):'여유')+'</small>':'')+'</button>'}
function operation(){const list=seats().filter(o=>filter==='all'||o.group===filter);return '<div class="panel"><div class="panel-head"><div><h2>'+(tab==='layout'?'자리 배치 편집':'자리 운영')+'</h2><p class="muted">'+(tab==='layout'?'자리를 끌어 이동하고, 오른쪽에서 크기와 구역을 바꾸세요.':'자리를 한 번 누르면 사용 시작, 다시 누르면 이용 종료입니다.')+'</p></div><div class="toolbar">'+(tab==='layout'?action('addseat','＋ 자리 추가','','primary')+action('addwall','＋ 가벽 추가'):select('구역 필터','id="filter"',[['all','전체 구역'],...groups().map(g=>[g.id,g.zone+' · '+g.name])],filter))+'</div></div><div class="canvas '+(tab==='layout'?'edit':'')+'" id="canvas">'+state.objects.filter(o=>tab==='layout'||o.type==='wall'||filter==='all'||o.group===filter).map(objectMarkup).join('')+'</div><div class="legend"><span><i class="swatch free-swatch"></i>여유</span><span><i class="swatch used-swatch"></i>사용 중</span><span><i class="swatch wall-swatch"></i>가벽</span></div></div>'+ (tab==='layout'?inspector():'<div class="panel"><div class="panel-head"><h3>사용 현황</h3><strong>'+list.filter(o=>o.start!=null).length+'자리 사용 중</strong></div><div class="section-list">'+(list.length?list.map(o=>'<div class="seat-row '+(o.start!=null?'used':'')+'"><div><strong>'+esc(o.name)+'</strong><div>'+esc(groupOf(o.group)?.zone||'')+' · '+esc(groupOf(o.group)?.name||'')+'</div></div><span '+(o.start!=null?'data-start="'+o.start+'"':'')+'>'+(o.start!=null?duration(o.start):'여유')+'</span>'+action('toggle',o.start!=null?'종료':'시작',o.id,o.start!=null?'danger':'')+'</div>').join(''):'<div class="empty">등록된 자리가 없습니다.</div>')+'</div></div>')}
function inspector(){let o=state.objects.find(o=>o.id===selected);return '<div class="panel"><div class="panel-head"><h3>배치 설정</h3></div>'+(o?'<div class="fields">'+field('이름','data-object="name"',o.name)+(o.type==='seat'?select('구역 / 좌석 종류','data-object="group"',groups().map(g=>[g.id,g.zone+' · '+g.name]),o.group):'')+'<div class="pair">'+field('가로 위치 (%)','data-object="x" min="0" max="100" step="0.5"',o.x,'number')+field('세로 위치 (%)','data-object="y" min="0" max="100" step="0.5"',o.y,'number')+field('너비 (%)','data-object="w" min="1" max="100" step="0.5"',o.w,'number')+field('높이 (%)','data-object="h" min="1" max="100" step="0.5"',o.h,'number')+'</div><div class="toolbar">'+action('duplicate','복제',o.id)+action('deleteobj','삭제',o.id,'danger')+'</div><p class="muted">가벽은 너비 또는 높이를 작게 설정해 자유롭게 배치할 수 있습니다.</p></div>':'<p class="muted">자리나 가벽을 선택하면 위치·크기·이름을 수정할 수 있습니다.</p>')+'</div>'}
function settings(){let html='<div class="panel"><h2>안내판 설정</h2>'+field('안내판 이름','data-setting="title"',state.title)+select('혼잡도 기본 표시 방식','data-setting="mode"',[['count','남은 자리 수 / 사용 중 인원'],['status','여유 / 혼잡 / 만석']],state.mode)+field('자동 혼잡 기준 (%)','data-setting="threshold" min="1" max="100"',state.threshold,'number')+field('자동 전환 간격 (초)','data-setting="seconds" min="3" max="120"',state.seconds,'number')+'<label class="check"><input type="checkbox" data-setting="auto" '+(state.auto?'checked':'')+'>가격표와 혼잡도 자동 슬라이드</label></div><div class="panel"><h2>구역 및 가격</h2>'+state.zones.map(z=>'<div class="setting-zone">'+field('구역 이름','data-zone="'+z.id+'" data-prop="name"',z.name)+select('이 구역의 혼잡도 표시','data-zone="'+z.id+'" data-prop="displayMode"',[['inherit','전체 기본 설정 사용'],['count','남은 자리 수 / 사용 인원'],['status','여유 / 혼잡 / 만석']],z.displayMode||'inherit')+select('안내 방향','data-zone="'+z.id+'" data-prop="direction"',[['←','← 왼쪽'],['↑','↑ 위쪽'],['→','→ 오른쪽'],['↓','↓ 아래쪽'],['↖','↖ 왼쪽 위'],['↗','↗ 오른쪽 위']],z.direction)+field('추가 안내','data-zone="'+z.id+'" data-prop="note"',z.note)+z.groups.map(g=>'<div class="group-settings"><div class="group-fields">'+field('좌석 종류','data-group="'+g.id+'" data-prop="name"',g.name)+field('가격','data-group="'+g.id+'" data-prop="price"',g.price)+select('혼잡도','data-group="'+g.id+'" data-prop="status"',[['auto','자동'],['free','여유'],['busy','혼잡']],g.status)+action('deletegroup','삭제',g.id,'danger')+'</div><span class="muted">'+stats(g.id).total+'자리 등록됨</span></div>').join('')+'<div class="toolbar">'+action('addgroup','＋ 좌석 종류',z.id)+action('deletezone','구역 삭제',z.id,'danger')+'</div></div>').join('')+action('addzone','＋ 구역 추가','','primary')+'</div><div class="panel wide"><h2>기록 및 데이터</h2><p class="muted">이용 종료 기록 '+state.history.length+'건 · 현재 사용 시작 시각과 배치는 자동 저장됩니다.</p><div class="toolbar">'+action('export','설정 백업 (JSON)')+action('csv','이용 기록 (CSV)')+action('import','백업 불러오기')+action('reset','초기 설정 복원','','danger')+'</div><input type="file" accept=".json" id="importFile" hidden></div>';return '<div class="settings-grid">'+html+'</div>'}
function admin(){if(configured&&(!authReady||!isAdmin()))return loginScreen();const s=stats();return '<div class="admin"><header class="admin-top"><div><h1>축제 운영 관리자</h1><span class="sync" id="sync">'+esc(cloudError||connection)+'</span></div><div class="toolbar">'+action('display','안내판 보기','','primary')+action('newdisplay','안내판 새 창')+(configured&&revision===0&&remoteReady?action('initialize','초기 데이터 등록','','primary'):'')+(configured?action('logout','로그아웃'):'')+(installEvent?action('install','앱 설치'):'')+'</div></header><div class="summary"><div class="stat">전체 자리<strong>'+s.total+'</strong></div><div class="stat">사용 중<strong style="color:#d43c4b">'+s.used+'</strong></div><div class="stat">남은 자리<strong style="color:#07865e">'+s.left+'</strong></div></div><nav class="tabs">'+[['operation','자리 운영'],['layout','배치 편집'],['settings','안내판 설정']].map(([id,label])=>action('tab',label,id,tab===id?'active':'')).join('')+'</nav>'+(tab==='settings'?settings():'<div class="work">'+operation()+'</div>')+'</div>'}
function render(){const app=$('#app');app.innerHTML=view==='admin'?admin():display();animate=false}
function toggle(id){if(!canEdit()){toast('관리자 로그인 및 Firebase 연결이 필요합니다.');return}let o=state.objects.find(o=>o.id===id&&o.type==='seat');if(!o)return;if(o.start==null){o.start=Date.now();toast(o.name+'번 자리 이용 시작')}else{state.history.push({seat:o.name,group:groupOf(o.group)?.zone+' · '+groupOf(o.group)?.name,start:o.start,end:Date.now()});o.start=null;toast(o.name+'번 자리 이용 종료')}save();render()}
function normalize(o){o.w=clamp(Number(o.w)||1,1,100);o.h=clamp(Number(o.h)||1,1,100);o.x=clamp(Number(o.x)||0,0,100-o.w);o.y=clamp(Number(o.y)||0,0,100-o.h)}
function download(name,content,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function valid(s){return s&&typeof s.title==='string'&&['count','status'].includes(s.mode)&&Array.isArray(s.zones)&&s.zones.every(z=>typeof z.name==='string'&&Array.isArray(z.groups))&&Array.isArray(s.objects)&&s.objects.every(o=>['seat','wall'].includes(o.type)&&[o.x,o.y,o.w,o.h].every(Number.isFinite))&&Array.isArray(s.history)}
document.addEventListener('click',async e=>{let b=e.target.closest('[data-act]'),obj=e.target.closest('[data-obj]');if(obj&&tab==='operation'){toggle(obj.dataset.obj);return}if(!b)return;const a=b.dataset.act,id=b.dataset.id;let o,z,g;
if(['addseat','addwall','duplicate','deleteobj','addzone','addgroup','deletegroup','deletezone','import','reset','initialize'].includes(a)&&!canEdit()){toast('관리자 로그인 및 Firebase 연결이 필요합니다.');return}
switch(a){
case 'logout':
  if(saving||queued){toast('저장 완료 후 로그아웃하세요.');return}
  if(auth){try{if(user?.isAnonymous&&db)await dbAPI.remove(dbAPI.ref(db,'festival/adminSessions/'+user.uid))}catch{}pinSession=false;pinError='';await authAPI.signOut(auth)}
  return;
case 'initialize':save();render();return;
case 'pin-menu':toggleMenuPin();return;
case 'slide':switchSlide(Number(id));return;
case 'admin':selectView('admin');return;case 'display':selectView('display');return;case 'newdisplay':window.open(location.href.split('#')[0]+'#display','festival-display');return;
case 'fullscreen':try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('이 브라우저에서는 전체 화면을 지원하지 않습니다.')}return;
case 'install':if(installEvent){await installEvent.prompt();installEvent=null;render()}return;
case 'tab':tab=id;selected=null;render();return;
case 'toggle':toggle(id);return;
case 'addseat':if(!groups().length){toast('설정에서 구역과 좌석 종류를 먼저 추가하세요.');return}o={id:uid(),type:'seat',name:String(seats().length+1),group:groups()[0].id,x:5,y:5,w:12,h:13,start:null};state.objects.push(o);selected=o.id;break;
case 'addwall':o={id:uid(),type:'wall',name:'가벽',x:20,y:45,w:35,h:2};state.objects.push(o);selected=o.id;break;
case 'duplicate':o=state.objects.find(o=>o.id===id);if(!o)return;o={...o,id:uid(),name:o.name+' 복사',x:o.x+4,y:o.y+4,start:null};normalize(o);state.objects.push(o);selected=o.id;break;
case 'deleteobj':o=state.objects.find(o=>o.id===id);if(o?.start!=null&&!confirm('사용 중인 자리를 삭제할까요?'))return;state.objects=state.objects.filter(o=>o.id!==id);selected=null;break;
case 'addzone':state.zones.push({id:uid(),name:'새 구역',direction:'↑',note:'',displayMode:'inherit',groups:[{id:uid(),name:'일반석',price:'1코인',status:'auto'}]});break;
case 'addgroup':z=state.zones.find(z=>z.id===id);z.groups.push({id:uid(),name:'새 좌석 종류',price:'1코인',status:'auto'});break;
case 'deletegroup':z=state.zones.find(z=>z.groups.some(g=>g.id===id));if(!confirm('이 좌석 종류와 배치된 자리도 삭제할까요?'))return;z.groups=z.groups.filter(g=>g.id!==id);state.objects=state.objects.filter(o=>o.group!==id);filter='all';break;
case 'deletezone':z=state.zones.find(z=>z.id===id);if(!confirm('구역과 배치된 자리를 삭제할까요?'))return;state.objects=state.objects.filter(o=>!z.groups.some(g=>g.id===o.group));state.zones=state.zones.filter(z=>z.id!==id);filter='all';break;
case 'export':download('festival-backup.json',JSON.stringify(state,null,2),'application/json');return;
case 'csv':{const q=v=>'"'+String(v).replaceAll('"','""')+'"';download('festival-history.csv','\ufeff'+['자리,구역,시작,종료,이용 초',...state.history.map(h=>[h.seat,h.group,new Date(h.start).toLocaleString('ko-KR'),new Date(h.end).toLocaleString('ko-KR'),Math.round((h.end-h.start)/1000)].map(q).join(','))].join('\n'),'text/csv');return}
case 'import':$('#importFile').click();return;
case 'reset':if(!confirm('모든 자리, 설정, 이용 기록을 초기화할까요?'))return;state=initial();filter='all';break;
default:return}save();render()});
document.addEventListener('change',async e=>{const t=e.target,d=t.dataset;if(t.id==='filter'){filter=t.value;render();return}if(t.id==='importFile'){if(!canEdit()){toast('Firebase 연결이 필요합니다.');return}try{const s=JSON.parse(await t.files[0].text());if(!valid(s))throw Error();if(confirm('현재 설정을 백업 내용으로 교체할까요?')){state=s;filter='all';save();render();toast('백업을 불러왔습니다.')}}catch{toast('올바른 백업 JSON 파일이 아닙니다.')}return}
if((d.setting||d.zone||d.group||d.object)&&!canEdit()){toast('관리자 로그인 및 Firebase 연결이 필요합니다.');render();return}if(d.setting){state[d.setting]=t.type==='checkbox'?t.checked:t.type==='number'?clamp(Number(t.value)||Number(t.min),Number(t.min),Number(t.max)):t.value}else if(d.zone){state.zones.find(z=>z.id===d.zone)[d.prop]=t.value}else if(d.group){state.zones.flatMap(z=>z.groups).find(g=>g.id===d.group)[d.prop]=t.value}else if(d.object){let o=state.objects.find(o=>o.id===selected);if(!o)return;o[d.object]=t.type==='number'?Number(t.value):t.value;normalize(o)}else return;save();render()});
document.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-obj]');if(!b||view!=='admin'||tab!=='layout'||!canEdit())return;e.preventDefault();let o=state.objects.find(x=>x.id===b.dataset.obj);selected=o.id;const r=$('#canvas').getBoundingClientRect();drag={id:o.id,px:e.clientX,py:e.clientY,x:o.x,y:o.y,r,element:b,pointer:e.pointerId};b.setPointerCapture(e.pointerId);document.querySelectorAll('.obj.selected').forEach(el=>el.classList.remove('selected'));b.classList.add('selected')});
document.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.pointer)return;let o=state.objects.find(o=>o.id===drag.id);o.x=Math.round((drag.x+(e.clientX-drag.px)/drag.r.width*100)*2)/2;o.y=Math.round((drag.y+(e.clientY-drag.py)/drag.r.height*100)*2)/2;normalize(o);drag.element.style.left=o.x+'%';drag.element.style.top=o.y+'%'});
function endDrag(e){if(!drag||e.pointerId!==drag.pointer)return;if(!canEdit()){let o=state.objects.find(o=>o.id===drag.id);o.x=drag.x;o.y=drag.y;drag=null;render();toast('연결이 끊겨 이동을 취소했습니다.');return}drag=null;save();render()}document.addEventListener('pointerup',endDrag);document.addEventListener('pointercancel',endDrag);
let swipeX=null;document.addEventListener('touchstart',e=>{if(view==='display')swipeX=e.touches[0].clientX},{passive:true});document.addEventListener('touchend',e=>{if(view==='display'&&swipeX!==null){if(Math.abs(e.changedTouches[0].clientX-swipeX)>50)switchSlide(1-slide);swipeX=null}},{passive:true});
window.addEventListener('hashchange',()=>{let next=location.hash==='#admin'?'admin':'display';if(view!==next){clearFade();view=next;render()}});window.addEventListener('storage',e=>{if(!configured&&e.key===KEY&&e.newValue){state=JSON.parse(e.newValue);render()}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;render()});
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
setInterval(()=>{document.querySelectorAll('[data-start]').forEach(e=>e.textContent=duration(Number(e.dataset.start)));if(view==='display'&&!menuPinned&&state.auto&&Date.now()-lastSlide>=state.seconds*1000)switchSlide(1-slide);if(pending&&!document.activeElement?.matches('input,select')){pending=false;render()}},250);
render();bootCloud();
