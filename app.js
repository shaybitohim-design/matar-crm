// מטר – מערכת לידים (אתר עצמאי על Supabase)
const SUPABASE_URL='https://zwgqthcgnurpnbjnetbn.supabase.co';
const SUPABASE_KEY='sb_publishable_6Zm-ia9wYVO9np-wiI8L0A_wwgU0Uqx';
const sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true}});

const STATUS=['חדש','בטיפול','הצעה נשלחה','נסגר','לא רלוונטי'];
const STAGE={pool:'ברשימה',hot:'ליד חם – לחלוקה',seller:'אצל מוכרן',cb:'שיחה חוזרת',no:'לא רלוונטי',na:'לא ענה'};
const ROLE={surveyor:'סוקרת',seller:'מוכרן',admin:'מנהל'};
const $=id=>document.getElementById(id);
const app=$('app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast=t=>{const e=$('toast');e.textContent=t;e.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show'),2400)};
const pad=n=>String(n).padStart(2,'0');
const dLocal=(d=new Date())=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>dLocal();
const startOfDay=()=>{const d=new Date();d.setHours(0,0,0,0);return d.toISOString()};
const fmtTime=ts=>{if(!ts)return '';const d=new Date(ts);return (dLocal(d)===today()?'':pad(d.getDate())+'/'+pad(d.getMonth()+1)+' ')+pad(d.getHours())+':'+pad(d.getMinutes())};
const normPhone=v=>{let s=String(v??'').replace(/\D/g,'');if(s.startsWith('972'))s='0'+s.slice(3);if(s.length===9&&/^[2-9]/.test(s))s='0'+s;return /^0\d{8,9}$/.test(s)?s:''};
const showPhone=p=>p&&p.length===10?p.slice(0,3)+'-'+p.slice(3):p||'';
const opt=(arr,v)=>arr.map(([val,lab])=>`<option value="${esc(val)}"${String(val)===String(v??'')?' selected':''}>${esc(lab)}</option>`).join('');
function modal(html){$('modalBox').innerHTML=html;$('modal').classList.add('show')}
function closeModal(){$('modal').classList.remove('show')}
const fail=(e,msg)=>{console.error(e);toast(msg||'שגיאה: '+(e?.message||''));};

let me=null, people=[], view=null, cur=null, data={}, chan=null;
const pname=id=>(people.find(p=>p.id===id)||{}).full_name||'';
const sellers=()=>people.filter(p=>p.active&&(p.role==='seller'||p.also_seller));
const tabsFor=r=>(r==='surveyor'?[['survey','חייגן'],...(me&&me.also_seller?[['seller','הלידים שלי']]:[]),['lists','קמפיינים']]:r==='seller'?[['survey','חייגן'],['seller','הלידים שלי']]:[['survey','חייגן'],['dist','חלוקה'],['seller','הלידים שלי'],['lists','קמפיינים'],['mgr','ביצועים'],['users','משתמשים']]).concat([['ask','שאל'],['rates','תעריפונים']]);

// ---------- auth ----------
function loginView(msg){
  $('tabs').innerHTML='';$('who').innerHTML='';
  app.innerHTML=`<div class="login card"><h2>כניסה למערכת</h2><p class="mute">שם המשתמש (אימייל) והסיסמה שקיבלתם מהמנהל.</p>
  <form id="loginForm"><label for="em">אימייל</label><input id="em" type="email" autocomplete="username" dir="ltr" required>
  <label for="pw">סיסמה</label><input id="pw" type="password" autocomplete="current-password" dir="ltr" required>
  <div class="btns"><button class="b p" type="submit" id="loginBtn">כניסה</button></div>${msg?`<div class="alert" style="margin-top:12px">${esc(msg)}</div>`:''}</form></div>`;
}
function setPwView(msg){
  $('tabs').innerHTML='';
  app.innerHTML=`<div class="login card"><h2>בחירת סיסמה</h2><p class="mute">בחרו סיסמה לכניסה למערכת (לפחות 8 תווים).</p>
  <form id="pwForm"><label for="np1">סיסמה חדשה</label><input id="np1" type="password" autocomplete="new-password" dir="ltr" minlength="8" required>
  <label for="np2">שוב, לאימות</label><input id="np2" type="password" autocomplete="new-password" dir="ltr" minlength="8" required>
  <div class="btns"><button class="b p" type="submit" id="pwBtn">שמירת הסיסמה</button></div>${msg?`<div class="alert" style="margin-top:12px">${esc(msg)}</div>`:''}</form></div>`;
}
const needPw=/type=(invite|recovery|signup)/.test(location.hash);
async function afterLogin(){
  const {data:{user}}=await sb.auth.getUser();
  if(!user){loginView();return}
  if(needPw&&!afterLogin.pwDone){setPwView();return}
  const {data:prof,error}=await sb.from('profiles').select('*').eq('id',user.id).maybeSingle();
  if(error||!prof||!prof.active){await sb.auth.signOut();loginView('המשתמש לא פעיל. פנו למנהל.');return}
  me=prof;
  const {data:ps}=await sb.from('profiles').select('*').order('full_name');people=ps||[];
  const tabs=tabsFor(me.role);
  const hv=(location.hash||'').slice(1);view=tabs.some(t=>t[0]===hv)?hv:tabs[0][0];
  $('who').innerHTML=`<span>${esc(me.full_name)} · ${esc(ROLE[me.role])}</span><button id="chpw">החלפת סיסמה</button><button id="logout">יציאה</button>`;
  if(me.role!=='seller')listen();/* 27/12: the phone connects only when the dialer is started (or for a manual call), never just by logging in */
  if(!afterLogin.timer){const tick=async()=>{if(me.role!=='seller'){await loadTalk();if(view==='survey'&&!cur&&!(app.contains(document.activeElement)&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)))render()}const had=data_spam&&data_spam.tot>=30&&data_spam.rate<35;await spamCheck();const low=data_spam&&data_spam.tot>=30&&data_spam.rate<35;if(low!==had&&!(app.contains(document.activeElement)&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)))render();
      if(cur&&cur.phone){const {data:cl}=await sb.from('calls').select('at,type,status,duration,extension,rep,record_url,summary,transcript').eq('phone',cur.phone).order('at').limit(100);if(cl&&cl.length!==(cur._calls||[]).length){cur._calls=cl;if(!(app.contains(document.activeElement)&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)))render()}}};
    tick();afterLogin.timer=setInterval(tick,60000);
    // keep Voicenter's queue topped up while the dialer is on, so the surveyor never has to restart it
    setInterval(()=>{if(dialOn&&dialList)feedDialer(dialList,true)},4000)}
  const ph=new URLSearchParams(location.search).get('phone');
  if(ph&&me.role!=='seller'){view='survey';await openCard(ph)}else await go(view);
}
function listen(){
  if(chan)return;
  chan=sb.channel('leads-live').on('postgres_changes',{event:'*',schema:'public',table:'leads'},()=>{clearTimeout(listen.t);listen.t=setTimeout(()=>{if(['dist','mgr'].includes(view)||(view==='survey'&&!cur))refresh(true)},600)}).subscribe();
}

// ---------- data per view ----------
const COLS='id,phone,name,extra,list_id,stage,surveyor_id,seller_id,status,insurance,id_num,birth,id_issue,email,notes,cb_date,cb_time,seller_cb,price,seller_notes,seller_cbt,calls,handled_at,assigned_at';
async function load(v){
  if(v==='survey'){
    const [a,b,c,d,e]=await Promise.all([
      sb.from('leads').select(COLS).eq('surveyor_id',me.id).gte('handled_at',startOfDay()).order('handled_at',{ascending:false}).limit(500),
      sb.from('leads').select(COLS).eq('surveyor_id',me.id).eq('stage','cb').order('cb_date').order('cb_time').limit(300),
      sb.from('lists').select('id,name,total,active').eq('active',true).order('created_at',{ascending:false}),
      sb.from('leads').select('id',{count:'exact',head:true}).eq('surveyor_id',me.id).eq('status','נסגר'),
      sb.from('lead_events').select('lead_id',{count:'exact',head:true}).eq('user_id',me.id).gte('at',startOfDay())]);
    const isSel=me.role==='seller'||me.also_seller;
    const [s,h]=await Promise.all([
      isSel?sb.from('leads').select(COLS).eq('stage','seller').eq('seller_id',me.id).limit(500):{data:[]},
      me.role==='admin'?sb.from('leads').select(COLS).eq('stage','hot').order('handled_at').limit(300):{data:[]}]);
    const selOpen=(s.data||[]).filter(l=>!['נסגר','לא רלוונטי'].includes(l.status));
    // one follow-up list like ToChat: surveyor call-backs + my leads as seller, ordered by date and time
    const fu=[...(b.data||[]).map(l=>({...l,_k:'cb',_d:l.cb_date||'',_t:l.cb_time||''})),...selOpen.map(l=>({...l,_k:'sel',_d:l.seller_cb||'',_t:l.seller_cbt||''}))]
      .sort((x,y)=>((x._d||'9999')+(x._t||'99')).localeCompare((y._d||'9999')+(y._t||'99')));
    const cbsAll=fu;
    return {mine:a.data||[],cbsAll,hot:h.data||[],cbs:cbsAll.filter(l=>l._d&&l._d<=today()),lists:c.data||[],closed:d.count||0,actions:e.count||0};
  }
  if(v==='dist'){
    const [a,b]=await Promise.all([
      sb.from('leads').select(COLS).eq('stage','hot').order('handled_at').limit(300),
      sb.from('leads').select(COLS).eq('stage','seller').order('assigned_at',{ascending:false}).limit(300)]);
    return {hot:a.data||[],sel:b.data||[]};
  }
  if(v==='seller'){const a=await sb.from('leads').select(COLS).eq('stage','seller').eq('seller_id',me.id).order('assigned_at',{ascending:false}).limit(500);return {mine:a.data||[]}}
  if(v==='lists'){spamCheck().then(()=>{if(view==='lists')render()});const [a,b]=await Promise.all([sb.from('lists').select('*').order('created_at',{ascending:false}),sb.rpc('campaign_stats')]);const st={};(b.data||[]).forEach(r=>st[r.list_id]=r);return {lists:a.data||[],stats:st,showNew:data.showNew||false}}
  if(v==='mgr'){await spamCheck();
    const [a,b]=await Promise.all([
      sb.from('leads').select('surveyor_id,stage').gte('handled_at',startOfDay()).limit(5000),
      sb.from('leads').select('seller_id,status,price').eq('stage','seller').limit(5000)]);
    return {td:a.data||[],sl:b.data||[]};
  }
  if(v==='users'){const a=await sb.from('profiles').select('*').order('full_name');people=a.data||people;return {}}
  return {};
}
async function go(v){view=v;if(v==='ask'){try{await loadAsk()}catch(e){}}try{if(location.hash.slice(1)!==v)history.replaceState(null,'','#'+v)}catch(e){}renderTabs();app.innerHTML='<div class="card empty">טוען…</div>';await refresh()}
async function refresh(soft){
  if(soft&&app.contains(document.activeElement)&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;
  if(soft&&view==='lists'&&data.showNew)return;
  try{data=await load(view)}catch(e){fail(e,'שגיאה בטעינה')}
  render();
}
const ICO={ask:'<path d="M4 3h16a2 2 0 012 2v11a2 2 0 01-2 2H9l-5 4v-4H4a2 2 0 01-2-2V5a2 2 0 012-2zm3 6v2h2V9H7zm4 0v2h2V9h-2zm4 0v2h2V9h-2z"/>',rates:'<path d="M6 2h12a2 2 0 012 2v16a2 2 0 01-2 2H6a2 2 0 01-2-2V4a2 2 0 012-2zm1 3v4h10V5H7zm0 7v2h2v-2H7zm4 0v2h2v-2h-2zm4 0v6h2v-6h-2zm-8 4v2h2v-2H7zm4 0v2h2v-2h-2z"/>',survey:'<path d="M6.6 10.8a15 15 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1z"/>',
 dist:'<path d="M3 5h18v2H3zm0 6h18v2H3zm0 6h18v2H3z"/>',seller:'<path d="M12 12a4 4 0 100-8 4 4 0 000 8zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5z"/>',
 lists:'<path d="M3 10v4h3l5 4V6L6 10H3zm13.5 2A4.5 4.5 0 0014 8v8a4.5 4.5 0 002.5-4zM14 3.2v2.1a7 7 0 010 13.4v2.1a9 9 0 000-17.6z"/>',
 mgr:'<path d="M5 9h3v11H5zm5.5-5h3v16h-3zM16 13h3v7h-3z"/>',users:'<path d="M19.4 13a7.6 7.6 0 000-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 00-1.7-1L15 3h-4l-.4 2.7a7.4 7.4 0 00-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 000 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 001.7 1L11 21h4l.4-2.7a7.4 7.4 0 001.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z"/>'};
function renderTabs(){const t=tabsFor(me.role);$('tabs').innerHTML=t.length>1?t.map(([v,l])=>`<button role="tab" data-v="${v}" data-label="${esc(l)}" aria-label="${esc(l)}" aria-selected="${v===view}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICO[v]||''}</svg></button>`).join(''):''}

// ---------- views ----------
let sTab='cb', sQuery='', sResults=null, dialOn=false, dialList='';
const dayLbl=d=>{if(!d)return '';if(d===today())return 'היום';const t=dLocal(new Date(Date.now()+864e5));if(d===t)return 'מחר';const [y,m,dd]=d.split('-');return dd+'.'+m+'.'+y.slice(2)};
// ---------- surveyor screen (ToChat layout) ----------
let lTab='act', pick=null;
const availKey=()=>'matar.avail.'+today();
function availSec(){let a=+localStorage.getItem(availKey())||0;if(dialOn&&availSec.from)a+=Math.floor((Date.now()-availSec.from)/1000);return a}
function availStop(){if(availSec.from){try{localStorage.setItem(availKey(),String((+localStorage.getItem(availKey())||0)+Math.floor((Date.now()-availSec.from)/1000)))}catch(e){}availSec.from=0}}
let talkToday=null;
async function loadTalk(){try{const ext=(SIP_EXT.find(x=>x[0]===(sipSaved()||{}).u)||[])[1]||'';const nm=ext.split(' (')[0];
  const {data}=await sb.from('calls').select('duration,status,extension,rep').gte('at',startOfDay()).limit(5000);
  talkToday=(data||[]).filter(c=>/ANSWER/i.test(c.status||'')&&(!nm||String(c.extension||'').includes(nm)||String(c.rep||'')===me.full_name)).reduce((t,c)=>t+(c.duration||0),0)}catch(e){talkToday=null}}
const hms=s=>{s=Math.max(0,Math.round(s||0));return Math.floor(s/3600)+':'+pad(Math.floor(s%3600/60))};
const EV={note:'הערה',cb:'נקבעה שיחת מעקב',hot:'מעוניין – הועבר לאיציק לחלוקה',no:'סומן לא רלוונטי',na:'לא ענה',vm:'תא קולי – ניסיון חוזר',sip_invite:'שיחה נכנסת',assign:'הועבר למוכרן',created:'לקוח/ה נוצר/ה',seller_update:'עדכון מוכרן'};
function survey(){
  const {mine=[],cbs=[],cbsAll=[],hot=[],lists=[],closed=0}=data;
  const newCalls=mine.filter(l=>(l.calls||0)<=1).length;
  const listName=id=>(lists.find(x=>x.id===id)||{}).name||'';
  const now=pad(new Date().getHours())+':'+pad(new Date().getMinutes());
  // ----- right panel -----
  const bar=dialOn
    ?`<div class="t2-bar on"><span>📞 ${cur?'החייגן פועל':'זמינה – ממתינה לשיחה'}</span><button id="dialOff" class="t2-stbtn" style="background:#fc4929;padding:0 14px;white-space:nowrap">⏸ הפסקת החייגן</button></div>`
    :`<button class="t2-bar" id="dialOn" ${dialList?'':'data-need="1"'}><span>📞 הפעלת חייגן אוטומטי</span><span class="t2-barbtn">▶</span></button>`;
  const setup=`<div class="t2-setup"><div class="phst ${phone.state}"><span></span>${phoneLbl()}${phone.state!=='ready'?` <button class="t2-link" id="phoneBtn">חיבור טלפון</button>`:` <button class="t2-link" id="phoneSwitch">החלפת שלוחה</button>`}</div>
    <select id="dialList" aria-label="בחירת קמפיין"><option value="">בחירת קמפיין</option>${opt(lists.map(x=>[String(x.id),x.name+' ('+(x.total||0).toLocaleString('he-IL')+')']),dialList)}</select></div>`;
  const tabs=`<div class="t2-tabs"><button data-st="mine" aria-selected="${sTab==='mine'}">${cur?'<i class="t2-ok">✓</i> ':''}בטיפולי</button><button data-st="cb" aria-selected="${sTab==='cb'}">שיחות מעקב</button><button data-st="search" aria-selected="${sTab==='search'}">חיפוש</button></div>`;
  const item=l=>{if(l._k==='sel'||l._k==='hot'){const late=l._d&&(l._d<today()||(l._d===today()&&(l._t||'')<now));
      return `<button class="t2-item${cur&&cur.phone===l.phone?' on':''}" data-open="${esc(l.phone)}"><span class="t2-iname">${esc(l.name||showPhone(l.phone))}</span>
      <span class="t2-isub">${l._k==='hot'?`<b class="t2-late">לחלוקה</b> <span>מ${esc(pname(l.surveyor_id))}</span>`:l._d?`<b class="t2-fu">Follow Up</b> <span class="${late?'t2-late':''}">${esc((l._t?l._t+' | ':'')+dayLbl(l._d))}</span>`:`<b class="t2-fu">${esc(l.status||'חדש')}</b> <span>ליד חדש · מ${esc(pname(l.surveyor_id))}</span>`}</span></button>`}
    const late=l.stage==='cb'&&((l.cb_date||'')<today()||(l.cb_date===today()&&(l.cb_time||'')<now));
    return `<button class="t2-item${cur&&cur.phone===l.phone?' on':''}" data-open="${esc(l.phone)}"><span class="t2-iname">${esc(l.name||showPhone(l.phone))}</span>
    <span class="t2-isub">${l.stage==='cb'?`<b class="t2-fu">Follow Up</b> <span class="${late?'t2-late':''}">${esc((l.cb_time?l.cb_time+' | ':'')+dayLbl(l.cb_date))}</span>`:`${esc(pname(l.surveyor_id)||'')} <span>${esc(fmtTime(l.handled_at)||'')}</span>`}</span></button>`};
  let rbody;
  const lock=!!(cur&&me.role==='surveyor'&&['hot','seller'].includes(cur.stage)&&cur.seller_id!==me.id);
  if(sTab==='mine'&&cur){const l=cur,v=k=>esc(l[k]??'');const wa=l.phone?'https://wa.me/972'+l.phone.slice(1):'';
    rbody=`<button class="t2-link t2-back" data-st="cb">« חזרה לשיחות מעקב</button><div class="t2-cust"><div class="t2-chead"><div><b><i class="t2-ok">✓</i> ${esc(l.name||'לקוח/ה חדש/ה')}</b><div class="t2-cphone" dir="ltr">📞 ${esc(showPhone(l.phone))} <button class="t2-copy" data-copy="${esc(l.phone)}" aria-label="העתקת המספר">⧉</button></div></div>${wa?`<a class="t2-wa" href="${wa}" target="_blank" rel="noopener" aria-label="וואטסאפ">💬</a>`:''}</div>
    <div class="t2-fields"${lock?' inert style="opacity:.6"':''}>
     <label>שם<input id="c_name" value="${v('name')}"></label>
     <label>מה יש לו היום<input id="c_ins" value="${v('insurance')}" placeholder="למשל: בריאות בהראל, 180 ₪"></label>
     <label>תעודת זהות<input id="c_id" inputmode="numeric" value="${v('id_num')}"></label>
     <label>תאריך לידה<input id="c_birth" type="date" value="${v('birth')}"></label>
     <label>תאריך הנפקת ת.ז.<input id="c_issue" type="date" value="${v('id_issue')}"></label>
     <label>אימייל<input id="c_mail" type="email" dir="ltr" value="${v('email')}"></label></div>${l.id&&!lock?`<div style="display:flex;justify-content:flex-end;padding:8px 2px 2px"><button class="b p" id="detSave" style="min-width:90px">💾 שמור</button></div>`:''}</div>`;
  }else if(sTab==='search'){
    rbody=`<form id="sform" class="t2-search"><input id="sq" value="${esc(sQuery)}" placeholder="שם / טלפון" aria-label="חיפוש"></form><button class="t2-link t2-new" id="newLead">+ יצירת לקוח/ה חדש/ה</button>
     <div class="t2-list">${sResults?(sResults.map(item).join('')||'<div class="t2-empty">אין תוצאות</div>'):(()=>{let r=[];try{r=JSON.parse(localStorage.getItem('matar.recent.'+me.id)||'[]')}catch(e){}
       return r.length?r.map(x=>`<button class="t2-item${cur&&cur.phone===x.p?' on':''}" data-open="${esc(x.p)}"><span class="t2-iname">${esc(x.n||showPhone(x.p))}</span><span class="t2-isub"><span>${esc(me.full_name)}</span><span>${esc(fmtTime(x.t))}</span></span></button>`).join(''):'<div class="t2-empty">כאן יופיעו הלקוחות האחרונים שפתחת</div>'})()}</div>`;
  }else if(sTab==='cb'){
    rbody=`${hot.length?`<div class="t2-count">${hot.length} לידים לחלוקה</div><div class="t2-list" style="flex:none;max-height:40%">${hot.map(l=>item({...l,_k:'hot'})).join('')}</div>`:''}<div class="t2-count">${cbsAll.length} שיחות מעקב</div><div class="t2-list">${cbsAll.map(item).join('')||'<div class="t2-empty">אין שיחות מעקב</div>'}</div>`;
  }else{rbody=`<div class="t2-list">${mine.map(item).join('')||'<div class="t2-empty">אין עדיין לקוחות בטיפול היום</div>'}</div>`}
  const right=`<aside class="t2-right">${cur||dialOn?bar:''}${pendBox()}${tabs}${rbody}</aside>`;
  // ----- middle -----
  let mid;
  if(!cur){mid=dialOn?`<div class="t2-box t2-wait"><div class="t2-waitic">📞</div><h2>ממתינים לשיחה…</h2>
    <p>קמפיין: <b>${esc(listName(+dialList)||'—')}</b></p>
    <div class="phst ${phone.state}" style="margin:6px 0"><span></span>${phoneLbl()}</div>
    ${feedInfo?`<p class="${feedInfo.sent?'mute':'alert'}">${esc(feedInfo.msg)}</p>`:''}
    <p class="mute">כשלקוח עונה, הכרטיס שלו ייפתח כאן.</p>
    <button class="t2-stbtn" id="dialOff" style="background:#fc4929;padding:0 24px">⏸ הפסקת החייגן</button></div>`
    :`<div class="t2-start"><div class="t2-sth">הפעלת חייגן אוטומטי</div><div class="t2-stb">
      <p class="mute" style="margin:0 0 8px">${phone.state==='off'?'⏹ החייגן כבוי והטלפון מנותק. לא ייכנסו שיחות.':phone.state==='ready'?'החייגן כבוי, אבל הטלפון עדיין מחובר ושיחות יכולות להיכנס. <button class="t2-link" id="phoneOff">ניתוק הטלפון</button>':''}</p>
      <div class="phst ${phone.state}"><span></span>${phoneLbl()}${phone.state!=='ready'?` <button class="t2-link" id="phoneBtn">חיבור טלפון</button>`:` <button class="t2-link" id="phoneSwitch">החלפת שלוחה</button>`}</div>
      <select id="dialList" aria-label="בחירת קמפיין"><option value="">בחירת קמפיין</option>${opt(lists.map(x=>[String(x.id),x.name+' ('+(x.total||0).toLocaleString('he-IL')+')']),dialList)}</select>
      <button class="t2-stbtn" id="dialOn" ${dialList?'':'data-need="1"'}>הפעלת חייגן אוטומטי</button></div></div>`}
  else{const l=cur;const st=l.stage==='cb'?`<b class="t2-fu">Follow Up</b> (${esc([l.cb_time,dayLbl(l.cb_date)].filter(Boolean).join(', '))})`:esc(l.id?(STAGE[l.stage]||''):'חדש');
    const ev=[...(l._ev||[]).filter(e=>!/^sip_/.test(e.action)),...(l._calls||[]).map(c=>({action:'call',at:c.at,call:c}))].sort((a,b)=>String(a.at).localeCompare(String(b.at)));
    const lastCall=(l._calls||[]).filter(c=>Array.isArray(c.transcript)&&c.transcript.length).slice(-1)[0];
    // events copied from ToChat (Idan's mirrored leads) – shown like ToChat's history
    const tcEv=e=>{const d=e.data||{};
      if(d.kind==='History'&&d.title){const ls=(d.lines||[]).filter(x=>x!=='האזנה'&&!/^שימו לב: המידע שנוצר על ידי ה-AI/.test(x));const meta=ls.filter(x=>x.length<=30),body=ls.filter(x=>x.length>30);
        return `<div class="t2-ev"><span class="t2-evt">${esc(fmtTime(e.at))}</span><span class="t2-evdot note"></span><div class="t2-evb"><div><b>${esc(d.title)}</b> · <span class="mute">${esc(meta.join(' · '))}${meta.length?' · ':''}טוצ'אט</span></div>${body.length?`<div class="t2-bub" style="white-space:pre-line">${esc(body.join('\n'))}</div>`:''}</div></div>`}const L={Comment:'הערה',Followup:'Follow Up',Done:'הליד נסגר',SubStatusChanged:'שינוי סטטוס',CallRecordCreated:'📞 שיחה',AISummary:'סיכום AI',History:'היסטוריה'};
      const fd=d.followDate?new Date(d.followDate).toLocaleString('he-IL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
      return `<div class="t2-ev"><span class="t2-evt">${esc(fmtTime(e.at))}</span><span class="t2-evdot note"></span><div class="t2-evb"><div><b>${esc(L[d.kind]||d.kind||'עדכון')}</b> · <span class="mute">${esc(d.by||'')} · טוצ'אט</span>${fd?' · '+esc(fd):''}${d.status?' · '+esc(d.status):''}${d.sec?' · '+Math.floor(d.sec/60)+':'+pad(d.sec%60)+" דק'":''}</div>
      ${d.text?`<div class="t2-bub">${esc(d.text)}</div>`:''}${d.link?`<a class="t2-rec" href="${esc(d.link)}" target="_blank" rel="noopener">▶ השמעת ההקלטה</a>`:''}${d.summary?`<div class="t2-bub"><b>סיכום AI:</b> ${esc(d.summary)}</div>`:''}</div></div>`};
    const callEv=c=>{const m=Math.floor((c.duration||0)/60),sec=pad((c.duration||0)%60);const ans=/ANSWER/i.test(c.status||'');
      const spk=x=>({Speaker0:'נציג/ה',Speaker1:'לקוח/ה'}[x]||x||'');const tr=Array.isArray(c.transcript)?c.transcript.map(t=>`<div><b>${esc(spk(String(t.speaker??'')))}:</b> ${esc(t.text||'')}</div>`).join(''):'';
      return `<div class="t2-ev"><span class="t2-evt">${esc(fmtTime(c.at))}</span><span class="t2-evdot call${ans?'':' miss'}"></span><div class="t2-evb"><div><b>📞 ${ans?'שיחה':'שיחה שלא נענתה'}</b>${ans?` · ${m}:${sec} דק'`:''}${c.rep||c.extension?` · <span class="mute">${esc(c.rep||c.extension)}</span>`:''}</div>
      ${c.record_url&&ans?`<a class="t2-rec" href="${esc(c.record_url)}" target="_blank" rel="noopener">▶ השמעת ההקלטה</a>`:''}
      ${c.summary?`<div class="t2-bub"><b>סיכום AI:</b> ${esc(c.summary)}</div>`:''}${tr?`<details class="t2-tr"${c===lastCall?' open':''}><summary>תמלול השיחה</summary>${tr}</details>`:''}</div></div>`};
    const evs=ev.length?ev.map(e=>{if(e.action==='call')return callEv(e.call);if(e.action==='tc')return tcEv(e);const d=e.data||{};const txt=e.action==='note'?d.text:(d.notes||'');const extra=e.action==='cb'&&d.cb_date?` · ${esc(d.cb_time||'')} | ${esc(d.cb_date)}`:e.action==='seller_update'?` · ${esc(d.status||'')}${d.seller_cb?' · Follow Up '+esc(d.seller_cbt||'')+' | '+esc(dayLbl(d.seller_cb)):''}`:'';
      return `<div class="t2-ev"><span class="t2-evt">${esc(fmtTime(e.at))}</span><span class="t2-evdot ${e.action}"></span><div class="t2-evb"><div><b>${esc(e.action==='hot'&&e.data?.to?'מעוניין – הועבר ישירות ל'+pname(e.data.to):(EV[e.action]||e.action))}</b> · <span class="mute">${esc(pname(e.user_id)||'')}</span>${extra}</div>${txt?`<div class="t2-bub">${esc(txt)}</div>`:''}</div></div>`}).join(''):'<div class="t2-empty">אין עדיין היסטוריה ללקוח הזה</div>';
    mid=`${callBar()}<div class="t2-top3"><div class="t2-box"><div class="t2-bt">הערת יצירה</div><div class="t2-bv">${esc(l.extra||'אין הערת יצירה')}</div></div>
     <div class="t2-box"><div class="t2-bt">סטטוס שיחה</div><div class="t2-bv">${st}</div></div>
     <div class="t2-box"><div class="t2-bt">קמפיין</div><div class="t2-bv">📣 ${esc(listName(l.list_id)||'ללא קמפיין')}</div></div></div>
     <div class="t2-box t2-hist"><div class="t2-bt">היסטוריה</div><div class="t2-camp">📣 <b>${esc(listName(l.list_id)||'ללא קמפיין')}</b> | ${st}${l.calls?` | שיחה מספר ${l.calls+1}`:''}</div>
      <div class="t2-evs">${evs}</div><form id="noteForm" class="t2-note"><input id="noteTxt" placeholder="הוספת הערה..." aria-label="הוספת הערה"><button class="t2-send" type="submit" aria-label="שליחה">➤</button></form></div>`}
  // ----- left panel -----
  const kpi=(ic,big,lbl)=>`<div class="t2-kpi"><span class="t2-kic">${ic}</span><div><div class="t2-kbig">${big}</div><div class="mute">${lbl}</div></div></div>`;
  const perf=`${kpi('⟲',cbs.length,'שיחות מעקב להיום')}${kpi('₪',closed,'עסקאות סגורות')}${kpi('👤',newCalls,'שיחות עם לקוחות חדשים')}${kpi('☎',mine.length,'סה"כ שיחות שנוהלו היום')}${(()=>{const av=availSec(),tk=talkToday;const pct=av>60&&tk!=null?Math.min(100,Math.round(tk/av*100)):null;
     return kpi('◷',tk==null?'—':hms(tk),'זמן בשיחה היום')+kpi('⏱',hms(av),'זמן זמינה בחייגן היום')+`<div class="t2-kpi" style="${pct!=null&&pct<75?'border-color:#fc4929':''}"><span class="t2-kic">%</span><div><div class="t2-kbig" style="color:${pct==null?'inherit':pct>=75?'#0cc13f':'#fc4929'}">${pct==null?'—':pct+'%'}</div><div class="mute">ניצולת: זמן בשיחה מתוך זמן זמינה (יעד 75%–80%)</div></div></div>`})()}`;
  const tab=cur?lTab:'perf';
  const sellerOwn=!!(cur&&cur.stage==='seller'&&cur.seller_id===me.id);
  const adminHand=!sellerOwn&&cur&&me.role==='admin'&&['hot','seller'].includes(cur.stage);
  const sellerActs=sellerOwn?`<div class="t2-bt">הליד שלי</div>
    <div class="info">הועבר על ידי <b>${esc(pname(cur.surveyor_id)||'—')}</b>${cur.assigned_at?' · '+esc(fmtTime(cur.assigned_at)):''}</div>
    ${cur.notes?`<div class="t2-bub"><b>הערות הסוקרת:</b> ${esc(cur.notes)}</div>`:''}
    <label class="t2-in">סטטוס<select id="c_sst">${opt(STATUS.map(s=>[s,s]),cur.status||'חדש')}</select></label>
    <div class="t2-bt" style="margin-top:8px">Follow Up – מתי לחזור</div>
    <div class="t2-two"><label class="t2-in">שעה<input id="c_scbt" type="time" value="${esc(cur.seller_cbt||'')}"></label><label class="t2-in">תאריך<input id="c_scb" type="date" value="${esc(cur.seller_cb||'')}"></label></div>
    <label class="t2-in">מחיר הצעה (₪ לחודש)<input id="c_price" inputmode="decimal" value="${esc(cur.price??'')}"></label>
    <label class="t2-in">הערות מוכרן<textarea id="c_snotes" rows="3">${esc(cur.seller_notes||'')}</textarea></label>
    <div class="t2-foot"><button class="t2-close" id="sellerSave">שמירה ויציאה ⊗</button><button class="t2-x" data-o="close" title="יציאה בלי שמירה" aria-label="יציאה בלי שמירה">✕</button></div>`:'';
  const acts=sellerOwn?sellerActs:adminHand?`<div class="t2-bt">${cur.stage==='hot'?'ליד לחלוקה':'הליד אצל '+esc(pname(cur.seller_id))}</div>
    <div class="info">הועבר על ידי <b>${esc(pname(cur.surveyor_id)||'—')}</b>${cur.handled_at?' · '+esc(fmtTime(cur.handled_at)):''}</div>
    ${cur.notes?`<div class="t2-bub"><b>הערות הסוקרת:</b> ${esc(cur.notes)}</div>`:''}
    <label class="t2-in">${cur.stage==='hot'?'העברה למוכרן':'העברה למוכרן אחר'}<select id="c_assign"><option value="">בחירה</option>${opt(sellers().map(p=>[p.id,p.full_name]),cur.stage==='seller'?cur.seller_id:'')}</select></label>
    <button class="t2-fubtn on" id="assignBtn">העבר</button>
    <div class="t2-foot"><button class="t2-close" data-o="close">יציאה מהכרטיס</button></div>`:lock?`<div class="alert">🔒 הליד הזה הועבר ${cur.stage==='seller'?'למוכרן':'לאיציק לחלוקה'}. אי אפשר לטפל בו שוב מכאן.</div><div class="t2-foot"><button class="t2-close" data-o="close">יציאה מהכרטיס</button></div>`:cur?`<div class="t2-bt">סטטוס ליד</div>
    <button class="t2-fubtn${pick==='cb'?' on':''}" data-pick="cb">Follow Up</button>
    <div class="t2-two"><button class="t2-ok2${pick==='hot'?' on':''}" data-pick="hot">${pick==='hot'?'✓ מעוניין – העבר '+(cur._to?'ל'+esc(pname(cur._to)):'לאיציק'):'✓ מעוניין – העברה'}</button><button class="t2-no2${pick==='no'?' on':''}" data-pick="no">✕ לא רלוונטי</button></div>
    <button class="t2-vm" data-o="vm" title="מנתק את השיחה ומחזיר את הליד לחייגן לניסיון חוזר">📼 תא קולי – ניתוק וניסיון חוזר</button>
    <button class="t2-link" data-pick="na" style="${pick==='na'?'font-weight:800':''}">${pick==='na'?'● ':''}לא ענה / ניתק</button>
    <div class="t2-two"><label class="t2-in">שעה<input id="c_cbt" type="time" value="${esc(cur.cb_time||'')}"></label><label class="t2-in">תאריך<input id="c_cbd" type="date" value="${esc(cur.cb_date||'')}"></label></div>
    ${pick==='hot'?`<label class="t2-in">העברה להמשך טיפול אל<select id="c_to">${opt([['','איציק – לחלוקה'],...sellers().filter(p=>p.id!==me.id||me.role!=='surveyor').map(p=>[p.id,p.full_name+' (ישירות)'])],cur._to||'')}</select></label>`:`<label class="t2-in">נציג/ה מטפל/ת<select id="c_rep">${opt([[me.id,'אני - '+me.full_name]],me.id)}</select></label>`}
    <label class="t2-in">הערה<textarea id="c_notes" rows="3">${esc(cur.notes||'')}</textarea></label>
    <div class="t2-foot"><button class="t2-close" data-o="go">סגירת פנייה ויציאה ⊗</button><button class="t2-x" data-o="close" title="יציאה בלי שמירה" aria-label="יציאה בלי שמירה">✕</button></div>`:'';
  const left=`<aside class="t2-left"><div class="t2-tabs"><button data-lt="act" aria-selected="${tab==='act'}" ${cur?'':'disabled'}>פעולות</button><button data-lt="perf" aria-selected="${tab==='perf'}">הביצועים שלי</button></div>
    <div class="t2-lbody">${tab==='act'?acts:perf}</div></aside>`;
  return `<div class="t2">${right}<section class="t2-mid">${mid}</section>${left}</div>`;
}
const statusTag=s=>{const c={'נסגר':'ok','הצעה נשלחה':'warn','חדש':'hot'}[s]||'';return `<span class="tag ${c}">${esc(s||'חדש')}</span>`};
function dist(){
  const {hot=[],sel=[]}=data;const urgent=hot.filter(l=>l.cb_date===today());const S=sellers().map(p=>[p.id,p.full_name]);
  return `${urgent.map(l=>`<div class="alert"><b>שיחה חוזרת היום${l.cb_time?' ב־'+esc(l.cb_time):''}:</b> ${esc(l.name||showPhone(l.phone))} (מ${esc(pname(l.surveyor_id))}) – צריך לחלק עכשיו.</div>`).join('')}
  <div class="card"><h2>לידים חמים לחלוקה (${hot.length})</h2>${hot.length?`<div class="scroll"><table class="stack"><thead><tr><th>לקוח</th><th>סוקרת</th><th>מה יש לו</th><th>הערות</th><th>למוכרן</th><th></th></tr></thead><tbody>${hot.map(l=>`<tr><td><b>${esc(l.name||'—')}</b><br><span class="mute" dir="ltr">${esc(showPhone(l.phone))}</span><br><button class="t2-link" data-lead="${l.id}">פתיחת הליד ›</button></td><td>${esc(pname(l.surveyor_id))}<br><span class="mute">${esc(fmtTime(l.handled_at))}</span></td><td>${esc(l.insurance)}</td><td>${esc(l.notes)}${l.cb_date?`<br><span class="tag warn">לחזור ${esc(l.cb_date===today()?'היום':l.cb_date)} ${esc(l.cb_time||'')}</span>`:''}</td><td><select data-as="${l.id}" aria-label="מוכרן"><option value="">בחירה</option>${opt(S,'')}</select></td><td><button class="b p" data-give="${l.id}">העבר</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">אין לידים שמחכים לחלוקה</div>'}</div>
  <div class="card"><h2>לידים אצל המוכרנים (${sel.length})</h2><p class="mute">אפשר להעביר כל ליד למוכרן אחר.</p>${sel.length?`<div class="scroll"><table class="stack"><thead><tr><th>לקוח</th><th>מוכרן</th><th>סטטוס</th><th>שיחה חוזרת</th><th>העברה</th></tr></thead><tbody>${sel.map(l=>`<tr><td>${esc(l.name||showPhone(l.phone))}<br><span class="mute">מ${esc(pname(l.surveyor_id))}</span><br><button class="t2-link" data-lead="${l.id}">פתיחת הליד ›</button></td><td>${esc(pname(l.seller_id))}</td><td>${statusTag(l.status)}</td><td class="n">${esc(l.seller_cb||'')}</td><td><select data-re="${l.id}" aria-label="העברה">${opt(S,l.seller_id)}</select></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">עוד לא חולקו לידים</div>'}</div>`;
}
function seller(){
  const {mine=[]}=data;const open=mine.filter(l=>!['נסגר','לא רלוונטי'].includes(l.status));const due=open.filter(l=>l.seller_cb&&l.seller_cb<=today());
  return `<div class="stats"><div class="card"><div class="mute">לידים פתוחים</div><div class="big">${open.length}</div></div><div class="card"><div class="mute">לחזור היום</div><div class="big">${due.length}</div></div><div class="card"><div class="mute">נסגרו</div><div class="big">${mine.filter(l=>l.status==='נסגר').length}</div></div></div>
  ${mine.length?mine.map(l=>`<div class="card"><b style="font-size:19px">${esc(l.name||'—')}</b> ${statusTag(l.status)} <button class="t2-link" data-lead="${l.id}">פתיחת הליד ›</button><div class="mute"><span dir="ltr">${esc(showPhone(l.phone))}</span> · מ${esc(pname(l.surveyor_id))} · ${esc(fmtTime(l.assigned_at))}</div>
  <div class="mute" style="margin-top:6px">יש לו היום: ${esc(l.insurance||'—')}${l.notes?' · '+esc(l.notes):''}</div>
  <div class="f2" style="font-size:15px;margin-top:6px">${[['ת.ז.',l.id_num],['תאריך לידה',l.birth],['הנפקת ת.ז.',l.id_issue],['אימייל',l.email]].map(([a,b])=>`<div><span class="mute">${a}:</span> ${esc(b||'—')}</div>`).join('')}</div>
  <div class="f2"><div><label>סטטוס</label><select data-f="status" data-id="${l.id}">${opt(STATUS.map(s=>[s,s]),l.status||'חדש')}</select></div><div><label>שיחה חוזרת</label><input type="date" data-f="seller_cb" data-id="${l.id}" value="${esc(l.seller_cb||'')}"></div><div><label>מחיר הצעה (₪ לחודש)</label><input inputmode="decimal" data-f="price" data-id="${l.id}" value="${esc(l.price??'')}"></div></div>
  <label>הערות מוכרן</label><textarea rows="2" data-f="seller_notes" data-id="${l.id}">${esc(l.seller_notes||'')}</textarea></div>`).join(''):'<div class="card empty">אין לך לידים כרגע</div>'}`;
}
async function spamCheck(){try{const since=new Date(Date.now()-3*3600e3).toISOString();
  const {data}=await sb.from('calls').select('status,type').gte('at',since).limit(5000);const out=(data||[]).filter(c=>!/incoming/i.test(c.type||''));
  const tot=out.length,ans=out.filter(c=>/ANSWER/i.test(c.status||'')).length;data_spam={tot,ans,rate:tot?Math.round(ans/tot*100):null};}catch(e){data_spam=null}
  try{const {data:ns}=await sb.from('number_status').select('number,app,label,spam,scanned_at').order('number');data_nums=ns||[]}catch(e){data_nums=[]}}
let data_spam=null,data_nums=[];
// Voicenter spam report (copied daily into number_status): red banner for every number an app marked as spam
function numBanner(){const bad=(data_nums||[]).filter(n=>n.spam);if(!bad.length)return '';const by={};bad.forEach(n=>{(by[n.number]=by[n.number]||[]).push(n.app)});
  return `<div class="alert" style="margin-bottom:12px;background:#fde2e1;border-color:#e5484d;color:#9b1c1c">🚫 <b>מספר יוצא סומן כספאם:</b> ${Object.entries(by).map(([k,v])=>esc(k.replace(/^(\d{3})(\d{3})(\d{4})$/,'$1-$2-$3'))+' ('+esc(v.join(', '))+')').join(' · ')}. לפי דוח הספאם של Voicenter – כדאי להחליף את המספר.</div>`}
function numTable(){const ns=data_nums||[];if(!ns.length)return '';const last=ns.map(n=>n.scanned_at).filter(Boolean).sort().pop();
  return `<h3>מספרים יוצאים – דוח ספאם (Voicenter)</h3><table class="stack"><tr><th>מספר</th><th>אפליקציה</th><th>סיווג</th><th>השם שהלקוח רואה</th></tr>${ns.map(n=>`<tr><td>${esc(n.number)}</td><td>${esc(n.app)}</td><td>${n.spam?'<b style="color:#c00">ספאם</b>':'✅ לא ספאם'}</td><td>${esc(n.label||'')}</td></tr>`).join('')}</table><div class="muted" style="margin:4px 0 14px">סריקה אחרונה: ${last?esc(new Date(last).toLocaleString('he-IL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})):'—'}</div>`}
function spamBanner(onlyLow){const s=data_spam;if(!s||!s.tot)return '';const spam=s.tot>=30&&s.rate<10,weak=s.tot>=30&&s.rate<35;const low=weak;if(onlyLow&&!low)return '';
  const head=spam?'⚠️ <b>ייתכן שהמספר 072-2514246 סומן כספאם:</b> ':weak?'⚠️ <b>אחוז מענה נמוך (היעד 35% ומעלה) – הנציגות מחכות יותר מדי:</b> ':'<b>אחוז מענה ב־3 השעות האחרונות:</b> ';
  const tail=spam?'. כדאי לבדוק את המספר באפליקציות זיהוי ולשקול להחליף מספר יוצא.':weak?'. כדאי לבדוק את המספר יוצא ואת איכות הרשימה.':'';
  return `<div class="${low?'alert':'info'}" style="margin-bottom:12px">${head}${s.ans} נענו מתוך ${s.tot} שיחות יוצאות (${s.rate}%)${tail}</div>`}
function lists(){
  const {lists=[],stats={}}=data;const adm=me.role==='admin';
  const pct=(n,t)=>t?Math.round(n/t*100)+'%':'0%';
  const card=b=>{const x=stats[b.id]||{};const t=+x.total||0,h=+x.handled||0;
    const rows=[['שיחות שנוהלו',h,pct(h,t)],['לידים חמים',+x.hot||0,pct(+x.hot||0,h)],['לא ענו',+x.no_answer||0,pct(+x.no_answer||0,h)],['לא מעוניינים',+x.not_interested||0,pct(+x.not_interested||0,h)],['עסקאות סגורות',+x.closed||0,pct(+x.closed||0,h)]];
    return `<div class="cp${b.active?'':' off'}"><div class="cp-h"><div><b>${esc(b.name)}</b><div class="mute" style="font-size:12px">${esc(fmtTime(b.created_at))}</div></div>
     ${adm?`<button class="cp-sw" role="switch" aria-checked="${b.active}" data-toggle="${b.id}" aria-label="הפעלת קמפיין"><i></i></button>`:`<span class="tag${b.active?' ok':''}">${b.active?'פעיל':'כבוי'}</span>`}</div>
     <div class="cp-g"><div><span class="mute">לידים פעילים</span><b>${(+x.active_leads||0).toLocaleString('he-IL')}</b>${+x.handled_today?`<em>+${x.handled_today} היום</em>`:''}</div><div><span class="mute">סה"כ ברשימה</span><b>${t.toLocaleString('he-IL')}</b></div>
     <div><span class="mute">ממתינים לחיוג</span><b>${(+x.waiting||0).toLocaleString('he-IL')}</b></div><div><span class="mute">שיחות מעקב להיום</span><b>${(+x.cb_today||0).toLocaleString('he-IL')}</b></div></div>
     ${rows.map(([l,n,p])=>`<div class="cp-r"><span>${l} <span class="mute">(${p})</span></span><b>${n.toLocaleString('he-IL')}</b></div>`).join('')}
     ${adm?`<div class="cp-r"><span>נשלחו לחייגן <b>${(+b.sent||0).toLocaleString('he-IL')}</b></span><span><select data-cnt="${b.id}" aria-label="כמה מספרים לשלוח"><option>20</option><option selected>50</option><option>100</option><option>300</option><option>1000</option><option value="all">הכל</option></select> <button class="btn" data-push="${b.id}">שליחה לחייגן</button></span></div>`:''}</div>`};
  const newCard=adm?`<button class="cp cp-new" id="newCamp"><span>+</span>קמפיין חדש</button>`:'';
  return `${spamBanner()}<h2>קמפיינים</h2><div class="cps">${newCard}${lists.filter(b=>b.active).map(card).join('')}</div>
  ${adm&&data.showNew?`<div class="card" id="newBox"><h2>קמפיין חדש</h2><p class="mute">קובץ Excel או CSV. המערכת מזהה לבד את עמודת הטלפון ואת עמודת השם. מספרים כפולים או לא תקינים מסוננים, ומספר שכבר קיים במערכת נשאר בקמפיין הקודם שלו.</p>
  <div class="row"><div><label for="bname">שם הקמפיין</label><input id="bname" placeholder="למשל: G3 דצמבר"></div><div><label for="file">קובץ</label><input id="file" type="file" accept=".csv,.xlsx,.xls,.txt"></div></div><div id="preview"></div></div>`:''}
  ${lists.some(b=>!b.active)?`<details class="card"><summary><b>קמפיינים לא פעילים (${lists.filter(b=>!b.active).length})</b></summary><div class="cps" style="margin-top:12px">${lists.filter(b=>!b.active).map(card).join('')}</div></details>`:''}
  ${adm?`<div class="info">כדי שהחייגן של ויסנטר יחייג לקמפיין, מעלים את אותו קובץ גם לקמפיין בממשק של ויסנטר, עד שהחיבור הישיר יושלם. כתובת לפתיחת כרטיס אוטומטית: <b dir="ltr">${esc(location.origin+location.pathname)}?phone=XXX</b></div>`:''}`;
}
function mgr(){
  const {td=[],sl=[]}=data;
  const sv=people.filter(p=>p.role==='surveyor').map(p=>{const a=td.filter(l=>l.surveyor_id===p.id);return {n:p.full_name,a:a.length,h:a.filter(l=>l.stage==='hot'||l.stage==='seller').length}});
  const se=sellers().map(p=>{const a=sl.filter(l=>l.seller_id===p.id);return {n:p.full_name,a:a.length,c:a.filter(l=>l.status==='נסגר').length,p:a.reduce((s,l)=>s+(parseFloat(l.price)||0),0)}});
  const mx=Math.max(1,...sv.map(x=>x.h));
  return `<div class="stats"><div class="card"><div class="mute">שיחות שטופלו היום</div><div class="big">${td.length}</div></div><div class="card"><div class="mute">לידים חמים היום</div><div class="big">${sv.reduce((a,b)=>a+b.h,0)}</div></div></div>
  <div class="grid"><div class="card"><h2>סוקרות – היום</h2>${sv.length?sv.map(x=>`<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(x.n)}</span><span><b>${x.h}</b> חמים מתוך ${x.a}</span></div><div class="bar"><i style="width:${x.h/mx*100}%"></i></div></div>`).join(''):'<div class="empty">אין סוקרות במערכת</div>'}</div>
  <div class="card"><h2>מוכרנים</h2><table class="stack"><thead><tr><th>מוכרן</th><th>לידים</th><th>נסגרו</th><th>סך הצעות (₪)</th></tr></thead><tbody>${se.map(x=>`<tr><td>${esc(x.n)}</td><td class="n">${x.a}</td><td class="n">${x.c}</td><td class="n">${x.p.toLocaleString('he-IL')}</td></tr>`).join('')}</tbody></table></div></div><div class="card" style="margin-top:14px">${numTable()||'<div class="muted">אין עדיין נתוני דוח ספאם.</div>'}</div>`;
}
function users(){
  const R=[['surveyor','סוקרת'],['seller','מוכרן'],['admin','מנהל']];
  return `<div class="card"><h2>פתיחת משתמש חדש</h2><form id="nuForm" class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;align-items:end" autocomplete="off">
  <label>שם<input id="nu_name" required></label>
  <label>אימייל<input id="nu_mail" type="email" dir="ltr" required placeholder="shay.bitohim+name@gmail.com"></label>
  <label>תפקיד<select id="nu_role">${opt(R,'surveyor')}</select></label>
  <label><span><input type="checkbox" id="nu_also"> גם מוכרן (מקבל לידים)</span></label>
  <label>סיסמה (לפחות 6 תווים)<input id="nu_pw" type="text" autocomplete="new-password" dir="ltr" required minlength="6"></label>
  <button class="b p" id="nuBtn">פתיחת משתמש</button></form></div>
  <div class="card"><h2>משתמשים (${people.length})</h2><table class="stack"><thead><tr><th>שם</th><th>תפקיד</th><th>גם מוכרן</th><th>פעיל</th><th>סיסמה</th></tr></thead><tbody>${people.map(p=>`<tr><td><input data-u="full_name" data-id="${p.id}" value="${esc(p.full_name)}" aria-label="שם"></td><td><select data-u="role" data-id="${p.id}" aria-label="תפקיד" ${p.id===me.id?'disabled':''}>${opt(Object.entries(ROLE),p.role)}</select></td><td><select data-u="also_seller" data-id="${p.id}" aria-label="גם מוכרן">${opt([['false','לא'],['true','כן']],String(!!p.also_seller))}</select></td><td><select data-u="active" data-id="${p.id}" aria-label="פעיל" ${p.id===me.id?'disabled':''}>${opt([['true','פעיל'],['false','חסום']],String(p.active))}</select></td><td><button class="b" type="button" data-pw="${p.id}" data-pwn="${esc(p.full_name)}">החלפת סיסמה</button></td></tr>`).join('')}</tbody></table></div>`;
}
let skipKeep=false;
// "שאל": questions about clients, answered by the office bot (Zapier) through the ask table
let askRows=[],askT=null;
async function loadAsk(){const {data}=await sb.from('ask').select('id,question,answer,status,created_at,asked_by').order('created_at',{ascending:false}).limit(30);askRows=(data||[]).reverse()}
function ask(){
  const pending=askRows.some(r=>r.status!=='done');clearTimeout(askT);if(pending)askT=setTimeout(async()=>{if(view!=='ask')return;await loadAsk();const f=$('askQ'),v=f?f.value:'';render();if($('askQ')){$('askQ').value=v}},5000);
  setTimeout(()=>{const b=$('askBox');if(b)b.scrollTop=b.scrollHeight},0);
  return `<div class="card" style="max-width:820px;margin:0 auto;display:flex;flex-direction:column;height:calc(100vh - 110px)">
   <h3 style="margin:0 0 4px">שאל על לקוח</h3><div class="muted" style="margin-bottom:10px">שואלים כמו בבוט בטלגרם: שם או ת"ז של לקוח ומה רוצים לדעת. התשובה מגיעה מהבוט של המשרד (Surense, מיילים).</div>
   <div id="askBox" style="flex:1;overflow:auto;background:#f6f7f9;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:10px">
   ${askRows.length?askRows.map(r=>`<div style="align-self:flex-start;max-width:80%;background:#2456c9;color:#fff;padding:8px 12px;border-radius:12px;white-space:pre-wrap">${esc(r.question)}<div style="font-size:11px;opacity:.75;margin-top:3px">${esc(pname(r.asked_by)||'')} · ${esc(fmtTime(r.created_at))}</div></div>
     <div style="align-self:flex-end;max-width:80%;background:#fff;border:1px solid #e3e6ec;padding:8px 12px;border-radius:12px;white-space:pre-wrap">${r.status==='done'?esc(r.answer||''):'<span class="muted">⏳ ממתין לתשובה…</span>'}</div>`).join(''):'<div class="muted" style="margin:auto">עוד לא נשאלו שאלות</div>'}
   </div>
   <form id="askForm" style="display:flex;gap:8px;margin-top:10px"><textarea id="askQ" rows="2" placeholder="למשל: מה הפוליסות של ישראל ישראלי ת.ז. 123456789?" style="flex:1;resize:none"></textarea><button class="b p" type="submit" style="min-width:90px">שלח</button></form></div>`}
// rates comparison page (copied from the artifact "השוואת תעריפי ביטוח"), shown inside the site
function rates(){return `<iframe id="ratesFrame" src="/rates.html?v=1" title="תעריפונים" style="width:100%;height:calc(100vh - 90px);border:0;border-radius:12px;background:#fff"></iframe>`}
const dialBan=()=>`<div id="dialBan" class="t2-bar on" style="cursor:default;margin-bottom:12px;border-radius:8px"><span>📞 החייגן פועל – לקוחות מחוברים אלייך אוטומטית</span><button id="dialOff" class="t2-stbtn" style="background:#fc4929;padding:0 14px;white-space:nowrap">⏸ הפסקת החייגן</button></div>`;
function render(){if(!me)return;if(view==='rates'&&$('ratesFrame')){renderTabs();return}if(!skipKeep&&cur)Object.assign(cur,readCard());skipKeep=false;renderTabs();app.innerHTML=(me.role==='admin'?numBanner():'')+(dialOn&&view!=='survey'?dialBan():'')+(view==='lists'?'':spamBanner(true))+({survey,dist,seller,lists,mgr,users,rates,ask}[view]||survey)();if(view==='survey'&&!cur&&dialOn)$('ph')?.focus();fone()}


// ---------- browser phone (Voicenter WebRTC via opensips-js) ----------
const SIP_DOMAIN='sip09.voicenter.co';
const SIP_EXT=[['F2ErFBxO','משתמש 1 (שלוחה 11)'],['gBPQJGLB','משתמש 2 (שלוחה 12)']];
const phone={ua:null,state:'off',callId:null,start:0,muted:false,ended:false,timer:null};
const phoneLbl=()=>({off:'טלפון לא מחובר',connecting:'מתחבר לטלפון…',ready:'טלפון מחובר',error:'שגיאה בחיבור הטלפון'})[phone.state];
function loadOjs(){return window.OpensipsJS?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@voicenter-team/opensips-js@1.0.148/dist/opensips-js.iife.js';s.onload=ok;s.onerror=()=>no(new Error('טעינת רכיב הטלפון נכשלה'));document.head.appendChild(s)})}
function sipSaved(){try{return JSON.parse(localStorage.getItem('matar.sip')||'null')}catch(e){return null}}
function phoneDialog(msg){
  const sv=sipSaved()||{};
  modal(`<h2>חיבור הטלפון</h2><p class="mute">פעם אחת בכל מחשב. את סיסמת ה-SIP רואים בממשק של ויסנטר: הגדרות ← שלוחות ← סמל העין ליד "סיסמת SIP".</p>
  <form id="sipForm"><label for="sipU">שלוחה</label><select id="sipU">${opt(SIP_EXT,SIP_EXT.some(e=>e[0]===sv.u)?sv.u:SIP_EXT[0][0])}</select>
  <label for="sipU2" class="mute" style="font-size:13px">או שם משתמש SIP אחר (לשלוחה חדשה)</label><input id="sipU2" dir="ltr" autocomplete="off" value="${esc(SIP_EXT.some(e=>e[0]===sv.u)?'':(sv.u||''))}">
  <label for="sipP">סיסמת SIP</label><input id="sipP" type="password" dir="ltr" autocomplete="off" required>
  <label style="display:flex;gap:8px;align-items:center;margin-top:12px;color:var(--ink)"><input id="sipR" type="checkbox" style="width:auto;min-height:0" checked> לזכור במחשב הזה</label>
  ${msg?`<div class="alert" style="margin-top:10px">${esc(msg)}</div>`:''}
  <div class="btns"><button class="b p" type="submit">חיבור</button><button class="b" type="button" data-close>ביטול</button></div></form>`);
}
let phoneBC=null;try{phoneBC=new BroadcastChannel('matar-phone');phoneBC.onmessage=e=>{if(e.data==='takeover'&&phone.ua){const old=phone.ua;phone.ua=null;try{old.stop&&old.stop()}catch(_){}phone.state='off';availStop();dialOn=false;feedInfo=null;const b=$('dialBan');if(b)b.remove();render();toast('הטלפון עבר ללשונית אחרת')}}}catch(e){}
window.addEventListener('pagehide',()=>{try{stashCard()}catch(e){}availStop();try{phone.ua&&phone.ua.stop&&phone.ua.stop()}catch(e){}});
// calls from the dialer queue reach only someone who pressed "start dialer" (like ToChat): otherwise the phone is on do-not-disturb and the queue passes the customer to the next free surveyor
// 27/12: do-not-disturb answered every queue call with 'busy' when ANY open tab on the same extension had the dialer off,
// so Voicenter saw the surveyor as busy and marked all dialer calls 'busy'. It is never used now – a tab without the dialer just rings with answer / decline.
// the phone is connected only while the dialer is on, so only surveyors who pressed "start dialer" get queue calls
function phoneStop(){const ua=phone.ua;phone.ua=null;try{ua&&ua.stop&&ua.stop()}catch(e){}phone.state='off';render()}
// 29/12: one way to stop the dialer (button, logout, session ended, another tab took the phone): no new numbers go out and the phone is disconnected, so queue calls cannot reach her
function stopDialer(){availStop();dialOn=false;feedInfo=null;ringStop();const b=$('dialBan');if(b)b.remove();
  if(phone.callId){phone.stopAfter=true;toast('החייגן הופסק. הטלפון יתנתק בסוף השיחה הזאת');render()}else{phoneStop();toast('החייגן הופסק. הטלפון מנותק')}}
function waitReady(ms){return new Promise(ok=>{const t0=Date.now();const iv=setInterval(()=>{if(phone.state==='ready'){clearInterval(iv);ok(true)}else if(Date.now()-t0>ms||phone.state==='error'){clearInterval(iv);ok(false)}},250)})}
function applyDND(){try{phone.ua&&phone.ua.audio.setDND(false)}catch(e){}}
async function phoneConnect(u,p){
  phone.state='connecting';render();
  try{
    // the browser must allow the microphone, otherwise every incoming call is rejected
    try{const st=await navigator.mediaDevices.getUserMedia({audio:true});st.getTracks().forEach(t=>t.stop())}
    catch(err){phone.state='error';render();phoneDialog('הדפדפן לא מאשר שימוש במיקרופון, ולכן אי אפשר לענות לשיחות. לוחצים על סמל המנעול ליד כתובת האתר ← מיקרופון ← "אפשר", ומתחברים שוב. ('+(err.name||err.message)+')');return}
    await loadOjs();
    const Cls=window.OpensipsJS.default||window.OpensipsJS;
    if(phone.ua){const old=phone.ua;phone.ua=null;try{old.stop&&old.stop()}catch(e){}}
    const ua=new Cls({configuration:{session_timers:false,uri:`sip:${u}@${SIP_DOMAIN}`,password:p},socketInterfaces:[`wss://${SIP_DOMAIN}`],sipDomain:SIP_DOMAIN,sipOptions:{session_timers:false,extraHeaders:[],pcConfig:{}},modules:['audio']});
    phone.ua=ua;try{phoneBC&&phoneBC.postMessage('takeover')}catch(e){}
    const mine=()=>phone.ua===ua; // ignore events from an older connection
    ua.on('ready',v=>{if(!mine())return;applyDND()});
    ua.on('registered',()=>{if(!mine())return;applyDND();phone.regAt=Date.now();if(phone.state!=='ready'){phone.state='ready';render();toast('הטלפון מחובר לוויסנטר')}});
    ua.on('unregistered',()=>{if(!mine())return;phone.state='connecting';render();setTimeout(()=>{if(mine()){try{ua.register()}catch(_){}}},2000)});
    ua.on('connection',v=>{if(!mine())return;if(!v){phone.state='connecting';render()}});
    ua.on('changeActiveCalls',c=>{if(mine())onCalls(c)});
    ua.on('registrationFailed',e=>{if(!mine())return;const cause=(e&&e.cause)||'';const code=e&&e.response&&e.response.status_code;console.warn('SIP registrationFailed',cause,code);
      if(/Authentication|Rejected/i.test(cause)||code===401||code===403){phone.state='error';render();phoneDialog('ויסנטר דחה את הסיסמה ('+(code||cause)+'). העתיקו את סיסמת ה-SIP מהממשק של ויסנטר והדביקו.')}
      else{phone.state='connecting';render();toast('החיבור לטלפון נפל ('+(cause||code||'?')+') – מתחבר מחדש…');setTimeout(()=>{if(mine()&&phone.state!=='ready'){try{ua.register()}catch(_){}}},3000)}});
    ua.begin();
    setTimeout(()=>{if(phone.ua===ua&&phone.state==='connecting'){phone.state='error';render();phoneDialog('לא הצלחתי להתחבר לשרת של ויסנטר. בדקו את הסיסמה או את האינטרנט.')}},15000);
  }catch(e){phone.state='error';render();phoneDialog(e.message||'שגיאה')}
}
// like ToChat: starting the dialer (or switching campaign) puts the next numbers of that campaign into Voicenter's dialer
let feedInfo=null;
// like ToChat: the dialer only calls while the surveyor is free – at most PACE calls waiting in Voicenter, none while she is in a call or filling the card
const PACE=2;let pacing=false;
async function vcPending(){try{const {data:c}=await sb.functions.invoke('dialer',{body:{action:'check'}});return JSON.parse(c.voicenter).Data.TotalPendingCalls||0}catch(e){return null}}
const busy=()=>!!(phone.callId||phone.ringId||cur);
// shows the surveyor which numbers the dialer is calling right now (sent in the last 90 seconds)
const answeredNums=new Set();
async function dialingNow(listId){try{const {data}=await sb.from('leads').select('name,phone').eq('list_id',+listId).eq('stage','pool').eq('sent_to_dialer',true).gt('sent_at',new Date(Date.now()-40e3).toISOString()).order('sent_at',{ascending:false}).limit(3);const d2=(data||[]).filter(l=>!answeredNums.has(normPhone(l.phone)));if(!d2.length)return '';return 'מחייג עכשיו ל: '+d2.map(l=>(l.name?l.name+' ':'')+showPhone(l.phone)).join(' · ')}catch(e){return ''}}
async function feedDialer(listId,quiet){if(!listId||!dialOn||busy()||pacing)return;pacing=true;
  try{
  const pend=await vcPending();if(pend===null){if(!quiet){feedInfo={sent:0,msg:'לא הצלחתי לבדוק את החייגן – מנסה שוב'};render()}return}
  // numbers sent in the last 90 seconds that have no result yet are still ringing – count them too, so we never have more than PACE calls out at once
  let fly=0;try{const {count}=await sb.from('leads').select('id',{count:'exact',head:true}).eq('list_id',+listId).eq('sent_to_dialer',true).gt('sent_at',new Date(Date.now()-40e3).toISOString());fly=count||0}catch(e){}
  // 27/12: Voicenter itself dials at most its 'parallel calls' setting; we only keep PACE numbers waiting there so it never runs dry between calls
  const need=PACE-pend;if(need<=0||busy()||!dialOn)return;
  if(!quiet){feedInfo={sent:1,msg:'מכניס מספרים לחייגן…'};render()}
  let {data:r,error}=await sb.functions.invoke('dialer',{body:{action:'add',list_id:+listId,limit:need}});
  // the login token may have just expired (e.g. the tab was in the background): renew it and try once more before showing an error
  if((error||r?.error)&&dialOn){try{await sb.auth.refreshSession();({data:r,error}=await sb.functions.invoke('dialer',{body:{action:'add',list_id:+listId,limit:need}}))}catch(e){}}
  if(error||r?.error){let m=r?.error||error.message;try{m=(await error.context.json()).error||m}catch(e){}feedInfo={sent:0,msg:'לא הצלחתי להכניס מספרים לחייגן: '+m};render();return}
  if(r.sent){const w=await dialingNow(listId);feedInfo={sent:r.sent,msg:w||'החייגן מחייג'};render();return}
  if(fly>0){const w=await dialingNow(listId);const m=w||'החייגן מחייג – מחכים שמישהו יענה';if(!feedInfo||feedInfo.msg!==m){feedInfo={sent:fly,msg:m};render()}return}
  if(pend===0){feedInfo={sent:0,msg:'אין כרגע מספרים לחיוג בקמפיין הזה. מספרים שלא ענו יחזרו לחייגן אוטומטית בזמן הניסיון החוזר שלהם. אפשר לבחור קמפיין אחר.'};render()}
  }finally{pacing=false}}
function dialCtl(a){try{sb.functions.invoke('dialer',{body:{action:a}}).catch(()=>{})}catch(e){}}
// a call reached her: calls that are still waiting in Voicenter are cancelled, so nobody else is dialled while she talks (their numbers come back to the list without losing an attempt)
function pauseDialer(){} // cancelling waiting calls mid-shift stopped Voicenter from dialing (21/12) – the 7-call limit alone keeps new calls from going out while she talks
// clearing the waiting calls can leave the Voicenter campaign stopped (21/12), so it is started again before new numbers go in
async function resumeDialer(){if(!(dialOn&&dialList))return;try{await sb.functions.invoke('dialer',{body:{action:'start'}})}catch(e){}feedDialer(dialList,true)}
function startCallUi(id,num){phone.callId=id;pauseDialer();phone.ended=false;phone.start=Date.now();
  clearInterval(phone.timer);phone.timer=setInterval(()=>{const el=$('callTimer');if(el){const s=Math.floor((Date.now()-phone.start)/1000);el.textContent=pad(Math.floor(s/60))+':'+pad(s%60)}},1000);
  const fromDialer=dialOn||!!phone.stopAfter;if(view!=='survey'&&!dialOn){render();return}
  if(normPhone(num))openCard(num,fromDialer);else{cur={phone:'',name:'',extra:'',stage:'pool',calls:0};render();toast('שיחה נכנסה בלי מספר מזוהה')}}
// every answer attempt is logged (sip_answer) so a failed auto-answer can be seen afterwards
async function plog(action,data,num){try{const p=normPhone(num||phone.num||'');if(!p)return;const {data:l}=await sb.from('leads').select('id').eq('phone',p).maybeSingle();if(!l)return;
  await sb.from('lead_events').insert({lead_id:l.id,user_id:me&&me.id,action,data:Object.assign({dialOn,dialList,view,cur:!!cur},data||{})})}catch(e){}}
function answer(id,num){phone.num=num;try{answeredNums.add(normPhone(num))}catch(e){}const t0=Date.now();try{ringCtx&&ringCtx.state==='suspended'&&ringCtx.resume()}catch(e){}
  return Promise.resolve().then(()=>phone.ua.audio.answerCall(id)).then(r=>{tick('start');plog('sip_answer',{ok:true,ms:Date.now()-t0})},e=>{console.error(e);plog('sip_answer',{ok:false,err:String(e&&(e.name||e.message)||e).slice(0,300)});toast('המענה לשיחה נכשל: '+(e&&(e.name||e.message)||e))})}
let ringCtx=null,ringTimer=null;
// 29/12: short beeps for the surveyor – a high double 'ti-ti' when a customer is connected, a low tone when the call ends
function tick(kind){try{ringCtx=ringCtx||new (window.AudioContext||window.webkitAudioContext)();if(ringCtx.state==='suspended')ringCtx.resume();const bell=(f,at,vol)=>{const t0=ringCtx.currentTime+at;for(const [m,v] of [[1,1],[2.76,.35],[5.4,.15]]){const o=ringCtx.createOscillator(),g=ringCtx.createGain();o.type='sine';o.frequency.value=f*m;g.gain.setValueAtTime(0.0001,t0);g.gain.exponentialRampToValueAtTime(vol*v,t0+.01);g.gain.exponentialRampToValueAtTime(0.0001,t0+1.1);o.connect(g);g.connect(ringCtx.destination);o.start(t0);o.stop(t0+1.2)}};if(kind==='end'){bell(660,0,.15);bell(440,.35,.15)}else{bell(880,0,.15);bell(1175,.22,.15)}}catch(e){}}

function ringStart(name,num,id){ringStop();const d=document.createElement('div');d.id='ringBox';
  d.style.cssText='position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:9999;background:#1f4e78;color:#fff;padding:14px 18px;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.3);display:flex;gap:12px;align-items:center;font-size:17px';
  d.innerHTML=`<span>📞 שיחה נכנסת: <b>${esc(name||showPhone(num)||'מספר חסוי')}</b>${name?` <span dir="ltr">${esc(showPhone(num))}</span>`:''}</span><button class="b p" id="ringAns" style="background:#1d9e5a;color:#fff">ענה</button><button class="b h" id="ringRej">דחה</button>`;
  document.body.appendChild(d);d.dataset.id=id;d.dataset.num=num;
  try{ringCtx=ringCtx||new (window.AudioContext||window.webkitAudioContext)();const beep=()=>{const o=ringCtx.createOscillator(),g=ringCtx.createGain();o.frequency.value=440;g.gain.value=.08;o.connect(g);g.connect(ringCtx.destination);o.start();setTimeout(()=>o.stop(),400)};beep();ringTimer=setInterval(beep,1500)}catch(e){}}
function ringStop(){clearInterval(ringTimer);ringTimer=null;const d=$('ringBox');if(d)d.remove();phone.ringId=null}
async function isDialerLead(num){const p=normPhone(num);if(!p||!dialList)return false;
  try{const q=sb.from('leads').select('id').eq('phone',p).eq('list_id',+dialList).eq('sent_to_dialer',true).limit(1);const r=await Promise.race([q,new Promise(res=>setTimeout(()=>res({data:null}),1500))]);return !!(r.data&&r.data.length)}catch(e){return false}}
// keeps the SIP headers of each incoming call on the lead, so dialer calls can be told apart from customers calling back
async function logInvite(c,num){try{const rq=c._request||{};const h={};for(const [k,v] of Object.entries(rq.headers||{})){if(/auth/i.test(k))continue;h[k]=(v||[]).map(x=>String(x.raw||x.parsed||x)).join(' | ').slice(0,300)}
  const p=normPhone(num);if(!p)return;const {data:l}=await sb.from('leads').select('id').eq('phone',p).maybeSingle();if(!l)return;
  await sb.from('lead_events').insert({lead_id:l.id,user_id:me.id,action:'sip_invite',data:{dialOn,dialList,from:String(rq.from||''),headers:h}})}catch(e){console.warn('logInvite',e)}}
async function leadModal(id){
  const [{data:l},{data:ev}]=await Promise.all([sb.from('leads').select(COLS).eq('id',id).single(),sb.from('lead_events').select('action,data,at,user_id').eq('lead_id',id).order('at').limit(300)]);
  if(!l){toast('הליד לא נמצא');return}
  const {data:cl}=await sb.from('calls').select('at,type,status,duration,extension,rep,record_url,summary,transcript').eq('phone',l.phone).order('at').limit(100);
  const {data:li}=l.list_id?await sb.from('lists').select('name').eq('id',l.list_id).maybeSingle():{data:null};
  const spk=x=>({Speaker0:'נציג/ה',Speaker1:'לקוח/ה'}[x]||x||'');
  const items=[...(ev||[]).filter(e=>!/^sip_/.test(e.action)).map(e=>({at:e.at,html:`<b>${esc(e.action==='hot'&&e.data?.to?'מעוניין – הועבר ישירות ל'+pname(e.data.to):(EV[e.action]||e.action))}</b> · <span class="mute">${esc(pname(e.user_id))}</span>${(e.data?.text||e.data?.notes)?`<div class="t2-bub">${esc(e.data.text||e.data.notes)}</div>`:''}`})),
    ...(cl||[]).map(c=>{const ans=/ANSWER/i.test(c.status||'');const tr=Array.isArray(c.transcript)?c.transcript.map(t=>`<div><b>${esc(spk(String(t.speaker??'')))}:</b> ${esc(t.text||'')}</div>`).join(''):'';
      return {at:c.at,html:`<b>📞 ${ans?'שיחה':'שיחה שלא נענתה'}</b>${ans?` · ${Math.floor((c.duration||0)/60)}:${pad((c.duration||0)%60)} דק'`:''}${c.rep||c.extension?` · <span class="mute">${esc(c.rep||c.extension)}</span>`:''}
      ${c.record_url&&ans?`<div><a class="t2-rec" href="${esc(c.record_url)}" target="_blank" rel="noopener">▶ השמעת ההקלטה</a></div>`:''}${c.summary?`<div class="t2-bub"><b>סיכום AI:</b> ${esc(c.summary)}</div>`:''}${tr?`<details class="t2-tr" open><summary>תמלול השיחה</summary>${tr}</details>`:''}`}})].sort((a,b)=>String(a.at).localeCompare(String(b.at)));
  const f=(a,b)=>`<div><span class="mute">${a}:</span> ${esc(b||'—')}</div>`;
  modal(`<h2>${esc(l.name||showPhone(l.phone))}</h2>
   <div class="info" style="margin-bottom:10px">הועבר על ידי <b>${esc(pname(l.surveyor_id)||'—')}</b>${l.handled_at?' · '+esc(fmtTime(l.handled_at)):''}${l.seller_id?` · אצל <b>${esc(pname(l.seller_id))}</b>`:''} · קמפיין: ${esc(li?.name||'—')}</div>
   <div class="f2" style="font-size:15px">${f('טלפון',showPhone(l.phone))}${f('מה יש לו היום',l.insurance)}${f('ת.ז.',l.id_num)}${f('תאריך לידה',l.birth)}${f('הנפקת ת.ז.',l.id_issue)}${f('אימייל',l.email)}${f('שיחה חוזרת',[l.cb_date,l.cb_time].filter(Boolean).join(' '))}</div>
   ${l.notes?`<div class="t2-bub" style="margin-top:8px"><b>הערות הסוקרת:</b> ${esc(l.notes)}</div>`:''}
   <h3 style="margin:14px 0 6px">היסטוריה ושיחות</h3><div style="max-height:45vh;overflow-y:auto">${items.length?items.map(x=>`<div class="t2-ev"><span class="t2-evt">${esc(fmtTime(x.at))}</span><span class="t2-evdot"></span><div class="t2-evb">${x.html}</div></div>`).join(''):'<div class="t2-empty">אין עדיין היסטוריה</div>'}</div>
   <div class="btns"><button class="b" data-close>סגירה</button></div>`)}
function onCalls(calls){
  const ids=Object.keys(calls||{});
  if(phone.ringId&&!ids.includes(phone.ringId)){ringStop();toast('המתקשר ניתק')}
  if(phone.callId&&!ids.includes(phone.callId)){ // call ended
    tick('end');plog('sip_end',{sec:phone.start?Math.round((Date.now()-phone.start)/1000):null});phone.callId=null;phone.ended=true;clearInterval(phone.timer);phone.muted=false;render();if(phone.stopAfter&&!dialOn){phone.stopAfter=false;setTimeout(phoneStop,500)}return}
  if(!phone.callId&&!phone.ringId&&ids.length){
    const id=ids[0],c=calls[id];const num=c._remote_identity?._uri?._user||'';
    if(c.direction!=='incoming'||c._is_confirmed){startCallUi(id,num);return}
    phone.ringId=id;logInvite(c,num);
    // a customer the dialer called while the surveyor is in dialer mode goes straight in (like ToChat); any other incoming call rings with answer / decline
    (async()=>{const auto=dialOn&&!cur;if(phone.ringId!==id)return; // like ToChat: while the dialer is on and no card is open the call goes straight in; otherwise it rings with answer / decline
      if(auto){phone.ringId=null;answer(id,num);startCallUi(id,num);return}
      let name='';try{const p=normPhone(num);if(p){const {data}=await sb.from('leads').select('name').eq('phone',p).maybeSingle();name=data?.name||''}}catch(e){}
      if(phone.ringId===id)ringStart(name,num,id)})();
  }
}
// ---------- floating phone (dial any number, for every role) ----------
let foneOpen=false,foneNum='';
function fone(){let d=$('fone');if(!me){if(d)d.remove();return}
  if(!d){d=document.createElement('div');d.id='fone';document.body.appendChild(d)}
  const keep=document.activeElement&&document.activeElement.id==='foneNum';
  const inCall=!!phone.callId;
  const st=`<div class="phst ${phone.state}"><span></span>${phoneLbl()}${phone.state!=='ready'?` <button class="t2-link" id="phoneBtn">חיבור</button>`:` <button class="t2-link" id="phoneSwitch">החלפת שלוחה</button>`}</div>`;
  const keys=['1','2','3','4','5','6','7','8','9','*','0','#'].map(k=>`<button type="button" data-key="${k}">${k}</button>`).join('');
  d.innerHTML=`<button id="foneTgl" class="fone-tgl${inCall?' on':''}" aria-expanded="${foneOpen}" aria-label="טלפון">📞${inCall&&!(view==='survey'&&cur)?' <span id="foneT" dir="ltr">'+fmtDur()+'</span>':''}</button>
  ${foneOpen||(inCall&&!(view==='survey'&&cur))?`<div class="fone-pan">${st}
   ${inCall?`<div class="fone-call"><b>בשיחה</b> <span dir="ltr" id="foneT2">${fmtDur()}</span></div><div class="fone-row"><button class="b" id="muteBtn">${phone.muted?'ביטול השתקה':'השתקה'}</button><button class="b h" id="hangBtn">ניתוק</button></div><div class="fone-pad">${keys}</div>`
   :`<input id="foneNum" dir="ltr" inputmode="tel" placeholder="מספר טלפון" value="${esc(foneNum)}" autocomplete="off"><div class="fone-pad">${keys}</div><div class="fone-row"><button class="b p" id="foneCall">📞 חיוג</button><button class="b" id="foneDel">⌫</button></div>`}</div>`:''}`;
  if(keep){const i=$('foneNum');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}}}
const fmtDur=()=>{const s=phone.start?Math.floor((Date.now()-phone.start)/1000):0;return pad(Math.floor(s/60))+':'+pad(s%60)};
setInterval(()=>{if(phone.callId){for(const i of ['foneT','foneT2']){const t=$(i);if(t)t.textContent=fmtDur()}}},1000);
function foneDial(){const raw=(foneNum||'').replace(/[^\d*#+]/g,'');let n=raw.startsWith('+972')?'0'+raw.slice(4):raw;
  if(phone.state!=='ready'){const sv=sipSaved();if(!sv||!sv.p){phoneDialog();return}toast('מחבר את הטלפון…');(async()=>{if(phone.state!=='connecting')phoneConnect(sv.u,sv.p);if(await waitReady(15000))foneDial()})();return}
  if(n.length<3){toast('מקלידים מספר');return}
  if(phone.callId){toast('כבר יש שיחה פעילה');return}
  try{phone.ua.audio.initCall(n,false);toast('מחייג ל-'+n+'…')}catch(e){fail(e,'החיוג נכשל');return}
  autoLead(n)}
// a seller who dials a number that is not in the system gets a lead for it automatically, so the call, recording and summary show in "הלידים שלי"
async function autoLead(n){try{if(!/^0\d{8,9}$/.test(n))return;if(!(me.role==='seller'||me.role==='admin'||me.also_seller))return;
  const {data:ex}=await sb.from('leads').select('id').eq('phone',n).maybeSingle();if(ex)return;
  const {error}=await sb.from('leads').insert({phone:n,name:'',stage:'seller',seller_id:me.id,status:'בטיפול',assigned_at:new Date().toISOString(),extra:'נפתח אוטומטית מחיוג ידני'});
  if(!error){toast('נפתח ליד חדש ב"הלידים שלי" למספר '+n);setTimeout(()=>refresh(true),1500)}}catch(e){}}
function callBar(){
  if(phone.callId)return `<div class="callbar on"><span class="pulse"></span><b>בשיחה</b> <span id="callTimer" dir="ltr">${fmtDur()}</span><span style="flex:1"></span><button class="b" id="muteBtn">${phone.muted?'ביטול השתקה':'השתקה'}</button><button class="b h" id="hangBtn">ניתוק</button></div>`;
  if(phone.ended)return `<div class="callbar"><b>השיחה הסתיימה</b> – בוחרים תוצאה. "לא רלוונטי" ו"לא ענה" נשמרים בלחיצה אחת</div>`;
  return '';
}

// ---------- calls waiting for a result ----------
// 29/12: when the next customer comes in (or the card is closed) before a result was chosen, the card is kept in a short list so she can go back to it.
// Only id, phone, name and time are kept on the computer; what she already typed is saved on the lead itself.
const pendKey=()=>'matar.pend.'+me.id;
function pendList(){try{return JSON.parse(localStorage.getItem(pendKey())||'[]')}catch(e){return []}}
function pendSave(a){try{localStorage.setItem(pendKey(),JSON.stringify(a.slice(0,30)))}catch(e){}}
function pendDrop(id){pendSave(pendList().filter(x=>x.id!==id))}
async function stashCard(){const l=cur;if(!me||!l||!l._needs||!l.id||['hot','seller'].includes(l.stage))return;
  const f=readCard();l._needs=false;
  pendSave([{id:l.id,phone:l.phone,name:f.name||l.name||'',t:Date.now()},...pendList().filter(x=>x.id!==l.id)]);
  toast('הכרטיס של '+(f.name||showPhone(l.phone))+' נשמר ב"ממתינים לתוצאה"');
  const row={name:f.name,insurance:f.insurance,id_num:f.id_num,birth:f.birth||null,id_issue:f.id_issue||null,email:f.email,notes:f.notes};
  for(const k of Object.keys(row))if(row[k]===undefined)delete row[k];
  const {error}=await sb.from('leads').update(row).eq('id',l.id);if(error)fail(error,'הפרטים שהוקלדו בכרטיס הקודם לא נשמרו')}
function pendBox(){const a=pendList().filter(x=>!cur||x.id!==cur.id);if(!a.length)return '';
  return `<div class="t2-pend" style="background:#fff7e0;border-bottom:1px solid #f0d58a;max-height:40%;overflow-y:auto;flex:none"><div class="t2-count" style="font-weight:700;color:#7a5200">⏳ ממתינים לתוצאה (${a.length})</div>${a.map(x=>`<div style="padding:8px 14px;border-bottom:1px solid #f3e3b3"><b>${esc(x.name||showPhone(x.phone))}</b> <span class="mute">${esc(fmtTime(new Date(x.t).toISOString()))}</span><div style="display:flex;gap:6px;margin-top:6px"><button class="b" data-pendopen="${x.id}" style="flex:1;min-height:36px;padding:4px 8px">פתיחת הכרטיס</button><button class="b" data-pendno="${x.id}" style="flex:1;min-height:36px;padding:4px 8px;color:#c62f12">✕ לא רלוונטי</button></div></div>`).join('')}</div>`}
// one click from the list; it never touches the card or the call that is open now
async function pendNo(id){const p=pendList().find(x=>String(x.id)===String(id));if(!p){render();return}
  const {data:l,error:e1}=await sb.from('leads').select('id,stage,calls,handled_at').eq('id',p.id).single();if(e1){fail(e1);render();return}
  if(['hot','seller'].includes(l.stage)||(l.handled_at&&Date.parse(l.handled_at)>p.t)){pendDrop(p.id);toast('הלקוח הזה כבר טופל');render();return}
  const {error}=await sb.from('leads').update({stage:'no',surveyor_id:me.id,handled_at:new Date().toISOString(),calls:(l.calls||0)+1}).eq('id',p.id);
  if(error){fail(error,'השמירה נכשלה – נסו שוב');render();return}
  sb.from('lead_events').insert({lead_id:p.id,user_id:me.id,action:'no',data:{}}).then(()=>{});
  pendDrop(p.id);toast((p.name||showPhone(p.phone))+' – סומן לא רלוונטי');if(cur)render();else await refresh()}
// ---------- customer card ----------
async function openCard(raw,needs){
  const p=normPhone(raw);if(!p){toast('מספר לא תקין');return}
  view='survey';renderTabs();
  const {data:l,error}=await sb.from('leads').select(COLS).eq('phone',p).maybeSingle();
  if(error){fail(error);return}
  const was=!!(cur&&cur.phone===p&&cur._needs);if(cur&&cur.phone!==p)stashCard();
  cur=l||{phone:p,name:'',extra:'',stage:'pool',calls:0};cur._needs=!!needs||was||pendList().some(x=>x.id===cur.id);pick=null;lTab='act';sTab='mine';
  try{const k='matar.recent.'+me.id;let r=JSON.parse(localStorage.getItem(k)||'[]').filter(x=>x.p!==p);r.unshift({p,n:cur.name||'',t:new Date().toISOString()});localStorage.setItem(k,JSON.stringify(r.slice(0,50)))}catch(e){}
  if(cur.id){const {data:ev}=await sb.from('lead_events').select('action,data,at,user_id').eq('lead_id',cur.id).order('at').limit(200);cur._ev=ev||[]}
  {const {data:cl}=await sb.from('calls').select('at,type,status,duration,extension,rep,record_url,summary,transcript').eq('phone',p).order('at').limit(100);cur._calls=cl||[]}
  if(!data.mine)data=await load('survey');
  skipKeep=true;render();$('c_name')?.focus();
}
function readCard(){const m={name:'c_name',insurance:'c_ins',id_num:'c_id',birth:'c_birth',id_issue:'c_issue',email:'c_mail',notes:'c_notes',cb_date:'c_cbd',cb_time:'c_cbt',status:'c_sst',seller_cb:'c_scb',seller_cbt:'c_scbt',price:'c_price',seller_notes:'c_snotes'};const o={};
  for(const [k,id] of Object.entries(m)){const el=$(id);if(el){let v=el.value.trim();if(['birth','id_issue','cb_date','seller_cb','price'].includes(k)&&!v)v=null;o[k]=v}else if(cur&&k in cur)o[k]=cur[k]??(['birth','id_issue','cb_date','seller_cb','price'].includes(k)?null:'')}return o}
function doneCard(card,id){card._needs=false;pendDrop(id);if(cur===card){cur=null;phone.ended=false;clearPhoneParam()}}
async function outcome(o){
  if(o!=='close'&&cur&&me.role==='surveyor'&&['hot','seller'].includes(cur.stage)){toast('הליד כבר הועבר לחלוקה – אי אפשר לטפל בו');return}
  if(o==='go'){if(!pick){toast('בוחרים סטטוס: Follow Up, עסקה נסגרה, לא רלוונטי או לא ענה');return}o=pick}
  if(o==='vm'){await voicemail();return}
  if(o==='na'&&cur&&cur.id&&cur.stage==='cb'){await voicemail(true);return}
  if(o==='close'){if(phone.callId){toast('קודם מנתקים את השיחה');return}stashCard();cur=null;phone.ended=false;clearPhoneParam();render();resumeDialer();return}
  const card=cur,f=readCard();
  if(o==='cb'&&!f.cb_date)f.cb_date=dLocal(new Date(Date.now()+864e5));
  const stage=o==='na'?(cur.stage&&!['pool','na'].includes(cur.stage)?cur.stage:'na'):o;
  const row={...f,stage,surveyor_id:me.id,handled_at:new Date().toISOString(),calls:(cur.calls||0)+1};
  if(o==='cb'){row.dial_attempts=0;row.dial_day=null;row.dial_day_n=0;row.next_try=null;row.sent_to_dialer=false}
  const to=o==='hot'?($('c_to')?.value||cur._to||''):'';if(to){row.stage='seller';row.seller_id=to;row.status='חדש';row.assigned_at=new Date().toISOString()}
  const btns=app.querySelectorAll('[data-o]');btns.forEach(b=>b.disabled=true);
  let res;
  if(cur.id)res=await sb.from('leads').update(row).eq('id',cur.id).select('id').single();
  else res=await sb.from('leads').insert({...row,phone:cur.phone,extra:cur.extra||''}).select('id').single();
  if(res.error){btns.forEach(b=>b.disabled=false);fail(res.error,'השמירה נכשלה – נסו שוב');return}
  sb.from('lead_events').insert({lead_id:res.data.id,user_id:me.id,action:o,data:{to:to||undefined,notes:f.notes||undefined,cb_date:o==='cb'?f.cb_date:undefined,cb_time:o==='cb'?f.cb_time:undefined}}).then(()=>{});
  toast({hot:to?'הליד הועבר ל'+pname(to):'הליד הועבר לאיציק לחלוקה',cb:'נקבעה שיחה חוזרת',no:'סומן לא רלוונטי',na:'נשמר'}[o]);
  doneCard(card,res.data.id);resumeDialer();await refresh();
}
// voicemail answered: hang up and send the lead back to the dialer by the same retry rule as unanswered calls
// (copied from ToChat: attempts 1-9 every 3 hours, 9-13 once a day, at most 3 a day, after 13 the lead is closed; dialing hours Sun-Thu 09:00-18:00)
function nextTryLocal(now,n,dn,id){
  const work=d=>d.getDay()<=4, at=(d,h,m)=>{const x=new Date(d);x.setHours(h,m,0,0);return x};
  const nextWork=d=>{const x=new Date(d);do{x.setDate(x.getDate()+1)}while(!work(x));return x};
  const morning=d=>new Date(at(nextWork(d),9,0).getTime()+(id%60)*6e4);
  if(dn>=3)return morning(now);
  if(n<9){const t=new Date(now.getTime()+3*36e5);return (work(t)&&t<=at(now,17,45)&&t.getDate()===now.getDate())?t:morning(now)}
  const t=nextWork(now);t.setHours(Math.min(Math.max(now.getHours(),9),17),now.getMinutes(),0,0);return t;
}
// Follow Up not answered (copied from ToChat): back to the dialer for any free agent - attempt 1-2 after 1 hour, then once a day, up to 10 attempts
function nextTryFU(now,n,id){
  const work=d=>d.getDay()<=4;
  if(n<2){const t=new Date(now.getTime()+36e5);if(work(t)&&t.getHours()<18&&t.getDate()===now.getDate())return t}
  const t=new Date(now);do{t.setDate(t.getDate()+1)}while(!work(t));t.setHours(Math.min(Math.max(now.getHours(),9),17),now.getMinutes(),0,0);return t;
}
async function voicemail(fuNa){
  const fu=fuNa||cur.stage==='cb';
  if(phone.callId){try{phone.ua.audio.terminateCall(phone.callId)}catch(e){}}
  if(!cur.id){cur=null;phone.ended=false;render();toast('נותק');resumeDialer();return}
  const card=cur,f=readCard();
  const {data:l,error:e1}=await sb.from('leads').select('id,dial_attempts,dial_day,dial_day_n,calls').eq('id',cur.id).single();
  if(e1){fail(e1);return}
  const now=new Date(),day=dLocal(now),dn=(l.dial_day===day?(l.dial_day_n||0):0)+1,n=(l.dial_attempts||0)+1;
  const row={notes:f.notes,surveyor_id:me.id,handled_at:now.toISOString(),calls:(l.calls||0)+1,dial_attempts:n,dial_day:day,dial_day_n:dn,sent_to_dialer:false};
  const max=fu?10:13;
  if(n>=max){row.stage='na';row.next_try=null}else{row.stage='pool';row.next_try=(fu?nextTryFU(now,n,l.id):nextTryLocal(now,n,dn,l.id)).toISOString()}
  const {error}=await sb.from('leads').update(row).eq('id',l.id);
  if(error){fail(error,'השמירה נכשלה – נסו שוב');return}
  sb.from('lead_events').insert({lead_id:l.id,user_id:me.id,action:fuNa?'na':'vm',data:{fu:fu||undefined,attempt:n,next_try:row.next_try||undefined}}).then(()=>{});
  toast(n>=max?(fu?'Follow Up – ':'תא קולי – ')+max+' ניסיונות, הליד סומן "לא ענה"':(fuNa?'לא ענה – ':'תא קולי – ')+'הליד יחזור לחייגן '+new Date(row.next_try).toLocaleString('he-IL',{weekday:'short',hour:'2-digit',minute:'2-digit'}));
  doneCard(card,l.id);resumeDialer();await refresh();
}
function clearPhoneParam(){try{if(location.search)history.replaceState(null,'',location.pathname+'#'+view)}catch(e){}}

// ---------- import ----------
let parsed=null;
async function readFile(file){
  if(/\.xlsx?$/i.test(file.name)){
    if(!window.XLSX){await new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
    const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''});
  }
  const txt=await file.text();const first=txt.split('\n')[0];const sep=first.includes('\t')?'\t':(first.split(';').length>first.split(',').length?';':',');
  return txt.split(/\r?\n/).filter(x=>x.trim()).map(line=>{const out=[];let c='',q=false;for(const ch of line){if(ch==='"')q=!q;else if(ch===sep&&!q){out.push(c);c=''}else c+=ch}out.push(c);return out.map(s=>s.trim())});
}
function analyse(rows){
  if(!rows.length)return null;
  const cols=Math.max(...rows.slice(0,50).map(r=>r.length)),sample=rows.slice(0,200);
  let pc=-1,best=0;for(let c=0;c<cols;c++){const n=sample.filter(r=>normPhone(r[c])).length;if(n>best){best=n;pc=c}}
  if(pc<0)return null;
  const head=rows[0].map(x=>String(x||''));const hasHead=!normPhone(rows[0][pc]);
  let nc=hasHead?head.findIndex(h=>/שם|name/i.test(h)&&!/משפחה|last/i.test(h)):-1;const lc=hasHead?head.findIndex(h=>/משפחה|last/i.test(h)):-1;
  if(nc<0){for(let c=0;c<cols;c++){if(c===pc)continue;if(sample.filter(r=>/[֐-׿a-z]{2}/i.test(r[c]||'')).length>sample.length*.5){nc=c;break}}}
  const seen=new Set(),out=[];let bad=0,dup=0;
  for(const r of rows.slice(hasHead?1:0)){const p=normPhone(r[pc]);if(!p){bad++;continue}if(seen.has(p)){dup++;continue}seen.add(p);
    const nm=[nc>=0?r[nc]:'',lc>=0&&lc!==nc?r[lc]:''].filter(Boolean).join(' ').trim();
    const ex=r.map((v,i)=>i!==pc&&i!==nc&&i!==lc&&v?(hasHead&&head[i]?head[i]+': ':'')+v:'').filter(Boolean).join(' · ').slice(0,160);
    out.push({phone:p,name:nm,extra:ex})}
  return {rows:out,bad,dup};
}
async function saveList(){
  if(!parsed?.rows.length)return;
  const name=($('bname').value||'').trim()||('רשימה '+today());
  $('saveList').disabled=true;
  const {data:lst,error}=await sb.from('lists').insert({name,total:parsed.rows.length,created_by:me.id}).select('id').single();
  if(error){$('saveList').disabled=false;fail(error);return}
  const size=1000;let done=0;
  try{
    for(let i=0;i<parsed.rows.length;i+=size){
      const part=parsed.rows.slice(i,i+size).map(r=>({...r,list_id:lst.id}));
      const {error:e}=await sb.from('leads').upsert(part,{onConflict:'phone',ignoreDuplicates:true});if(e)throw e;
      done+=part.length;$('impBar').style.width=(done/parsed.rows.length*100)+'%';$('impTxt').textContent=`${done.toLocaleString('he-IL')} מתוך ${parsed.rows.length.toLocaleString('he-IL')}`;
    }
    parsed=null;data.showNew=false;toast('הקמפיין נשמר');await refresh();
  }catch(e){fail(e,'הטעינה נעצרה באמצע – אפשר לטעון שוב, כפולים יסוננו');$('saveList').disabled=false}
}

// ---------- events ----------
document.addEventListener('submit',async e=>{
  e.preventDefault();
  if(e.target.id==='pwSetForm'){const b=$('pwSetBtn');b.disabled=true;const id=e.target.dataset.id,pw=$('pwSetVal').value;
    const {data:r,error}=await sb.functions.invoke('users',{body:{action:'set_password',id,password:pw}});b.disabled=false;
    if(error||!r?.ok){let m=r?.error;try{m=m||(await error.context.json()).error}catch{}toast('הסיסמה לא שונתה: '+(m||'שגיאה'));return}
    $('modal').classList.remove('show');toast('הסיסמה שונתה');return}
  if(e.target.id==='nuForm'){const b=$('nuBtn');b.disabled=true;
    const body={full_name:$('nu_name').value.trim(),email:$('nu_mail').value.trim(),role:$('nu_role').value,also_seller:$('nu_also').checked,password:$('nu_pw').value};
    const {data:r,error}=await sb.functions.invoke('users',{body});b.disabled=false;
    if(error||!r?.ok){let m=r?.error;try{m=m||(await error.context.json()).error}catch{}toast('לא נפתח: '+(m||'שגיאה'));return}
    toast('המשתמש '+body.full_name+' נפתח');await go('users');return}
  if(e.target.id==='loginForm'){
    $('loginBtn').disabled=true;
    const {error}=await sb.auth.signInWithPassword({email:$('em').value.trim(),password:$('pw').value});
    if(error){loginView('אימייל או סיסמה שגויים');return}
    afterLogin();
  }
  if(e.target.id==='pwForm'){
    const a=$('np1').value,b=$('np2').value;if(a!==b){setPwView('הסיסמאות לא זהות');return}
    $('pwBtn').disabled=true;const {error}=await sb.auth.updateUser({password:a});
    if(error){setPwView('לא הצלחתי לשמור: '+error.message);return}
    afterLogin.pwDone=true;try{history.replaceState(null,'',location.pathname)}catch(_){}toast('הסיסמה נשמרה');afterLogin();
  }
  if(e.target.id==='sipForm'){const u=($('sipU2')?.value||'').trim()||$('sipU').value,p=$('sipP').value;if($('sipR').checked){try{localStorage.setItem('matar.sip',JSON.stringify({u,p}))}catch(_){}}closeModal();phoneConnect(u,p);return}
  if(e.target.id==='lookup')openCard($('ph').value);
  if(e.target.id==='noteForm'){const txt=$('noteTxt').value.trim();if(!txt||!cur)return;
    if(!cur.id){const r=await sb.from('leads').insert({phone:cur.phone,name:$('c_name')?.value||null,stage:'pool',surveyor_id:me.id,sent_to_dialer:true}).select('id').single();if(r.error){fail(r.error);return}cur.id=r.data.id}
    const ev={lead_id:cur.id,user_id:me.id,action:'note',data:{text:txt}};const {error}=await sb.from('lead_events').insert(ev);if(error){fail(error);return}
    (cur._ev=cur._ev||[]).push({...ev,at:new Date().toISOString()});render();setTimeout(()=>{const b=document.querySelector('.t2-evs');if(b)b.scrollTop=b.scrollHeight;$('noteTxt')?.focus()},30);return}
  if(e.target.id==='nlForm'){const p=normPhone($('nlP').value);if(!p){toast('מספר טלפון לא תקין');return}
    const {data:ex}=await sb.from('leads').select('id,name').eq('phone',p).maybeSingle();
    if(ex){closeModal();toast('הלקוח כבר קיים במערכת – פותח את הכרטיס');openCard(p);return}
    const {error}=await sb.from('leads').insert({phone:p,name:$('nlN').value.trim()||null,notes:$('nlT').value.trim()||null,stage:'pool',surveyor_id:me.id,sent_to_dialer:true});
    if(error){fail(error);return}closeModal();toast('הלקוח נוצר');openCard(p);return}
  if(e.target.id==='askForm'){e.preventDefault();const q=$('askQ').value.trim();if(!q)return;const {error}=await sb.from('ask').insert({question:q,asked_by:me.id,status:'new'});if(error){fail(error,'השליחה נכשלה');return}await loadAsk();render();return}
  if(e.target.id==='sform'){sQuery=$('sq').value.trim();const q=sQuery.replace(/[%,()]/g,'');const p=q.replace(/\D/g,'');let r=sb.from('leads').select(COLS).limit(50);r=p.length>=4?r.ilike('phone','%'+p+'%'):r.ilike('name','%'+q+'%');const {data:d,error}=await r;if(error){fail(error);return}sResults=d||[];render();const sq=$('sq');if(sq){sq.focus();sq.setSelectionRange(sq.value.length,sq.value.length)}}
});
document.addEventListener('click',async e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.id==='logout'){if(phone.callId){toast('קודם מנתקים את השיחה');return}if(dialOn||phone.ua)stopDialer();try{await stashCard()}catch(e){}if(chan){sb.removeChannel(chan);chan=null}await sb.auth.signOut({scope:'local'});me=null;cur=null;loginView();fone();return}
  if(t.id==='chpw'){afterLogin.pwDone=false;setPwView();return}
  // 29/12: the manager sets a new password for an employee from the users screen
  if(t.dataset.pw){modal(`<h2>סיסמה חדשה ל${esc(t.dataset.pwn)}</h2><form id="pwSetForm" data-id="${t.dataset.pw}" autocomplete="off"><label>סיסמה חדשה (לפחות 6 תווים)<input id="pwSetVal" type="text" dir="ltr" autocomplete="new-password" required minlength="6"></label><div class="btns"><button class="b p" type="submit" id="pwSetBtn">שמירה</button><button class="b" type="button" data-close>ביטול</button></div></form>`);setTimeout(()=>{const i=$('pwSetVal');if(i)i.focus()},50);return}
  if(t.dataset.v){stashCard();cur=null;go(t.dataset.v);return}
  if(t.dataset.st&&(t.closest('.t2-tabs')||t.classList.contains('t2-back'))){sTab=t.dataset.st;if(sTab!=='search')sResults=null;render();return}
  if(t.dataset.lt){lTab=t.dataset.lt;render();return}
  if(t.dataset.pendno){t.disabled=true;await pendNo(t.dataset.pendno);return}
  if(t.dataset.pendopen){if(phone.callId){toast('אפשר לפתוח אחרי שהשיחה הנוכחית תסתיים');return}const x=pendList().find(x=>String(x.id)===t.dataset.pendopen);if(x)await openCard(x.phone,true);return}
  if(['no','na'].includes(t.dataset.pick)&&cur&&cur._needs&&!phone.callId){pick=t.dataset.pick;outcome(pick);return}
  if(t.dataset.pick){pick=pick===t.dataset.pick?null:t.dataset.pick;if(pick==='cb'&&!$('c_cbd').value){const d=new Date(Date.now()+864e5);$('c_cbd').value=dLocal(d);cur.cb_date=$('c_cbd').value}render();return}
  if(t.dataset.copy){try{navigator.clipboard.writeText(t.dataset.copy);toast('המספר הועתק')}catch(e){}return}
  if(t.id==='dialOn'&&t.dataset.need){toast('בוחרים קמפיין');return}
  if(t.id==='dialOn'){if(phone.state!=='ready'){const sv=sipSaved();if(!sv||!sv.p){phoneDialog();return}toast('מחבר את הטלפון…');(async()=>{if(phone.state!=='connecting')phoneConnect(sv.u,sv.p);if(await waitReady(15000)){const b=$('dialOn');if(b)b.click()}else toast('לא הצלחתי לחבר את הטלפון')})();return}dialOn=true;phone.stopAfter=false;availSec.from=Date.now();applyDND();render();(async()=>{try{await sb.functions.invoke('dialer',{body:{action:'start'}})}catch(e){}feedDialer(dialList)})();return}
  if(t.id==='dialOff'){stopDialer();return}
  if(t.id==='phoneOff'){stopDialer();return}
  if(t.id==='phoneSwitch'){phoneDialog();return}
  if(t.id==='phoneBtn'){const sv=sipSaved();if(sv&&sv.p&&phone.state==='off'){phoneConnect(sv.u,sv.p)}else phoneDialog();return}
  if(t.id==='newLead'){modal(`<h2>יצירת לקוח/ה חדש/ה</h2><p class="mute">לקוח שנוסף כאן לא נכנס לחייגן. הוא נפתח בכרטיס, וממשיכים איתו כרגיל: מעוניין, שיחה חוזרת וכו'.</p>
    <form id="nlForm"><label for="nlP">טלפון</label><input id="nlP" inputmode="tel" required placeholder="050-0000000"><label for="nlN">שם</label><input id="nlN"><label for="nlT">הערות</label><textarea id="nlT" rows="3"></textarea>
    <div class="btns" style="margin-top:12px"><button class="b p" type="submit">יצירה ופתיחת כרטיס</button></div></form>`);setTimeout(()=>$('nlP')?.focus(),50);return}
  if(t.dataset.lead){if(me.role==='admin'){const {data:l}=await sb.from('leads').select('phone').eq('id',t.dataset.lead).single();if(l){sTab='mine';await openCard(l.phone)}return}leadModal(t.dataset.lead);return}
  if(t.id==='assignBtn'){const to=$('c_assign').value;if(!to){toast('בחרו מוכרן');return}t.disabled=true;
    const {error}=await sb.from('leads').update({stage:'seller',seller_id:to,status:'חדש',assigned_at:new Date().toISOString()}).eq('id',cur.id);
    if(error){t.disabled=false;fail(error);return}sb.from('lead_events').insert({lead_id:cur.id,user_id:me.id,action:'assign',data:{notes:'הועבר ל'+pname(to)}}).then(()=>{});
    toast('הליד הועבר ל'+pname(to));cur=null;go('dist');return}
  if(t.id==='ringAns'){const d=$('ringBox');const id=d.dataset.id,num=d.dataset.num;ringStop();answer(id,num);startCallUi(id,num);return}
  if(t.id==='ringRej'){const d=$('ringBox');const id=d.dataset.id;ringStop();try{phone.ua.audio.terminateCall(id)}catch(e){}return}
  if(t.id==='foneTgl'){foneOpen=!foneOpen;fone();if(foneOpen)$('foneNum')?.focus();return}
  if(t.dataset.key){const k=t.dataset.key;if(phone.callId){try{phone.ua.audio.sendDTMF?phone.ua.audio.sendDTMF(phone.callId,k):null}catch(e){}return}foneNum+=k;fone();return}
  if(t.id==='foneDel'){foneNum=foneNum.slice(0,-1);fone();return}
  if(t.id==='foneCall'){foneDial();return}
  if(t.id==='detSave'&&cur&&cur.id){const f=readCard();const row={name:f.name,insurance:f.insurance,id_num:f.id_num,birth:f.birth||null,id_issue:f.id_issue||null,email:f.email};
    for(const k of Object.keys(row))if(row[k]===undefined)delete row[k];
    t.disabled=true;const {error}=await sb.from('leads').update(row).eq('id',cur.id);t.disabled=false;if(error){fail(error,'השמירה נכשלה');return}
    Object.assign(cur,row);toast('הפרטים נשמרו');render();return}
  if(t.id==='adminSave'&&cur&&cur.id){const f=readCard();const row={name:f.name,insurance:f.insurance,id_num:f.id_num,birth:f.birth||null,id_issue:f.id_issue||null,email:f.email};
    for(const k of Object.keys(row))if(row[k]===undefined)delete row[k];
    t.disabled=true;const {error}=await sb.from('leads').update(row).eq('id',cur.id);t.disabled=false;if(error){fail(error,'השמירה נכשלה');return}
    toast('הפרטים נשמרו');cur=null;phone.ended=false;clearPhoneParam();await refresh();return}
  if(t.id==='sellerSave'&&cur&&cur.id){const f=readCard();
    const row={name:f.name,insurance:f.insurance,id_num:f.id_num,birth:f.birth,id_issue:f.id_issue,email:f.email,status:f.status||'חדש',seller_cb:f.seller_cb,seller_cbt:f.seller_cbt||'',price:f.price==null||f.price===''?null:Number(String(f.price).replace(/[^\d.]/g,''))||null,seller_notes:f.seller_notes||''};
    for(const k of Object.keys(row))if(row[k]===undefined)delete row[k];
    t.disabled=true;const {error}=await sb.from('leads').update(row).eq('id',cur.id);t.disabled=false;if(error){fail(error,'השמירה נכשלה');return}
    sb.from('lead_events').insert({lead_id:cur.id,user_id:me.id,action:'seller_update',data:{status:row.status,seller_cb:row.seller_cb||undefined,seller_cbt:row.seller_cbt||undefined,notes:row.seller_notes||undefined}}).then(()=>{});
    if(phone.callId){toast('נשמר. השיחה עדיין פעילה');return}
    toast('נשמר');cur=null;sTab='cb';phone.ended=false;data=await load('survey');skipKeep=true;render();return}
  if(t.id==='hangBtn'){try{phone.ua.audio.terminateCall(phone.callId)}catch(e){fail(e)}return}
  if(t.id==='muteBtn'){try{phone.muted?phone.ua.audio.unmute():phone.ua.audio.mute();phone.muted=!phone.muted;render()}catch(e){fail(e)}return}
  if(t.dataset.o){outcome(t.dataset.o);return}
  if(t.dataset.open){openCard(t.dataset.open);return}
  if(t.dataset.give){const s=app.querySelector(`[data-as="${t.dataset.give}"]`).value;if(!s){toast('בחרו מוכרן');return}t.disabled=true;
    const {error}=await sb.from('leads').update({stage:'seller',seller_id:s,status:'חדש',assigned_at:new Date().toISOString()}).eq('id',t.dataset.give);
    if(error){t.disabled=false;fail(error);return}toast('הליד חולק ל'+pname(s));refresh();return}
  if(t.id==='newCamp'){data.showNew=!data.showNew;render();if(data.showNew)$('bname')?.focus();return}
  if(t.dataset.push){const id=t.dataset.push;const sel=document.querySelector(`[data-cnt="${id}"]`)?.value||'50';const all=sel==='all';const n=all?Infinity:+sel;const b=data.lists.find(x=>String(x.id)===id);
    const st=data.stats?.[b.id]||{};const left=Math.max(0,(+st.total||b.total||0)-(+b.sent||0));
    if(!confirm(`לשלוח ${all?'את כל המספרים שעוד לא נשלחו (בערך '+left.toLocaleString('he-IL')+')':n+' מספרים'} מהקמפיין "${b.name}" לחייגן של ויסנטר? החייגן יתחיל להתקשר אליהם בשעות הפעילות.`))return;
    t.disabled=true;let sent=0,rej=0,msg='';
    try{while(sent<n){const chunk=Math.min(1000,n-sent);t.textContent=`שולח... ${sent.toLocaleString('he-IL')}`;
      const {data:r,error}=await sb.functions.invoke('dialer',{body:{action:'add',list_id:+id,limit:chunk}});
      if(error||r?.error){let m=r?.error||error.message;try{m=(await error.context.json()).error||m}catch(e){}msg='השליחה נעצרה: '+m;break}
      sent+=r.sent||0;rej+=(r.tried||0)-(r.sent||0);
      if(!r.tried||!r.sent){if(!sent)msg=r.message||('לא נשלח כלום: '+(r.voicenter||''));break}
      if(r.tried<chunk)break}}
    finally{t.disabled=false;t.textContent='שליחה לחייגן'}
    toast((sent?`נשלחו ${sent.toLocaleString('he-IL')} מספרים לחייגן`+(rej?` (${rej} נדחו)`:''):'')+(msg?(sent?' · ':'')+msg:''));
    b.sent=(+b.sent||0)+sent;render();return}
  if(t.dataset.toggle){const b=data.lists.find(x=>String(x.id)===t.dataset.toggle);const v=!b.active;const {error}=await sb.from('lists').update({active:v}).eq('id',b.id);if(error){fail(error);return}b.active=v;toast(v?'הקמפיין הופעל':'הקמפיין כובה');render();return}
  if(t.id==='saveList'){saveList();return}
  if(t.id==='cancelImp'){parsed=null;$('preview').innerHTML='';$('file').value='';return}
  if('close' in t.dataset){closeModal();return}
});
document.addEventListener('change',async e=>{
  const t=e.target;
  if(t.dataset.re){const {error}=await sb.from('leads').update({seller_id:t.value,assigned_at:new Date().toISOString()}).eq('id',t.dataset.re);error?fail(error):toast('הועבר ל'+pname(t.value));return}
  if(t.id==='c_to'){if(cur)cur._to=t.value;render();return}
  if(t.id==='dialList'){dialList=t.value;render();if(dialOn)feedDialer(dialList);return}
  if(t.dataset.f){let v=t.value.trim();if(t.dataset.f==='price')v=v===''?null:parseFloat(v.replace(/[^\d.]/g,''))||null;if(t.dataset.f==='seller_cb'&&!v)v=null;
    const {error}=await sb.from('leads').update({[t.dataset.f]:v}).eq('id',t.dataset.id);error?fail(error,'השמירה נכשלה'):toast('נשמר');return}
  if(t.dataset.u){let v=t.value;if(t.dataset.u==='active'||t.dataset.u==='also_seller')v=v==='true';const {error}=await sb.from('profiles').update({[t.dataset.u]:v}).eq('id',t.dataset.id);if(error){fail(error);return}const p=people.find(x=>x.id===t.dataset.id);if(p)p[t.dataset.u]=v;toast('נשמר');return}
  if(t.id==='file'&&t.files[0]){
    const f=t.files[0];$('preview').innerHTML='<p class="mute">קורא את הקובץ…</p>';
    try{parsed=analyse(await readFile(f));
      if(!parsed?.rows.length){$('preview').innerHTML='<div class="alert">לא נמצאה בקובץ עמודה של מספרי טלפון.</div>';return}
      if(!$('bname').value)$('bname').value=f.name.replace(/\.[^.]+$/,'');
      $('preview').innerHTML=`<div class="info"><b>${parsed.rows.length.toLocaleString('he-IL')}</b> מספרים תקינים${parsed.dup?` · ${parsed.dup.toLocaleString('he-IL')} כפולים סוננו`:''}${parsed.bad?` · ${parsed.bad.toLocaleString('he-IL')} שורות בלי טלפון תקין`:''}</div>
      <table class="stack"><thead><tr><th>טלפון</th><th>שם</th><th>פרטים נוספים</th></tr></thead><tbody>${parsed.rows.slice(0,5).map(r=>`<tr><td class="n">${esc(showPhone(r.phone))}</td><td>${esc(r.name||'—')}</td><td>${esc(r.extra)}</td></tr>`).join('')}</tbody></table>
      <div class="btns"><button class="b p" id="saveList">שמירת הרשימה</button><button class="b" id="cancelImp">ביטול</button></div><div class="mute" id="impTxt"></div><div class="prog"><i id="impBar"></i></div>`;
    }catch(err){$('preview').innerHTML='<div class="alert">לא הצלחתי לקרוא את הקובץ. נסו לשמור אותו כ-CSV.</div>'}
  }
});
$('modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal()});
window.addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(me&&h!==view&&tabsFor(me.role).some(t=>t[0]===h)){stashCard();cur=null;go(h)}});
sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT'){if(me&&(dialOn||phone.ua))stopDialer();me=null;loginView()}});
afterLogin();

document.addEventListener('input',e=>{if(e.target.id==='foneNum')foneNum=e.target.value;
  // search while typing (like ToChat): no need to press Enter
  if(e.target.id==='sq'){clearTimeout(window.__sqT);const v=e.target.value.trim(),d=v.replace(/\D/g,'');if(d.length>=4||(!d.length&&v.length>=2)){window.__sqT=setTimeout(()=>{const f=$('sform');if(f&&$('sq')&&$('sq').value.trim()===v){f.requestSubmit?f.requestSubmit():f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))}},500)}}});
document.addEventListener('keydown',e=>{if(e.target.id==='foneNum'&&e.key==='Enter'){e.preventDefault();foneDial()}});
document.addEventListener('keydown',e=>{if(e.target&&e.target.id==='askQ'&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();const f=$('askForm');if(f)f.requestSubmit?f.requestSubmit():f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))}});
