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
const sellers=()=>people.filter(p=>p.active&&(p.role==='seller'||p.role==='admin'));
const tabsFor=r=>r==='surveyor'?[['survey','סוקרת']]:r==='seller'?[['seller','הלידים שלי']]:[['dist','חלוקה'],['seller','הלידים שלי'],['survey','מסך סוקרת'],['lists','רשימות'],['mgr','ביצועים'],['users','משתמשים']];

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
  if(me.role!=='seller')listen();
  const ph=new URLSearchParams(location.search).get('phone');
  if(ph&&me.role!=='seller'){view='survey';await openCard(ph)}else await go(view);
}
function listen(){
  if(chan)return;
  chan=sb.channel('leads-live').on('postgres_changes',{event:'*',schema:'public',table:'leads'},()=>{clearTimeout(listen.t);listen.t=setTimeout(()=>{if(['dist','mgr'].includes(view)||(view==='survey'&&!cur))refresh(true)},600)}).subscribe();
}

// ---------- data per view ----------
const COLS='id,phone,name,extra,list_id,stage,surveyor_id,seller_id,status,insurance,id_num,birth,id_issue,email,notes,cb_date,cb_time,seller_cb,price,seller_notes,calls,handled_at,assigned_at';
async function load(v){
  if(v==='survey'){
    const [a,b]=await Promise.all([
      sb.from('leads').select(COLS).eq('surveyor_id',me.id).gte('handled_at',startOfDay()).order('handled_at',{ascending:false}).limit(60),
      sb.from('leads').select(COLS).eq('surveyor_id',me.id).eq('stage','cb').lte('cb_date',today()).order('cb_date').limit(60)]);
    return {mine:a.data||[],cbs:b.data||[]};
  }
  if(v==='dist'){
    const [a,b]=await Promise.all([
      sb.from('leads').select(COLS).eq('stage','hot').order('handled_at').limit(300),
      sb.from('leads').select(COLS).eq('stage','seller').order('assigned_at',{ascending:false}).limit(300)]);
    return {hot:a.data||[],sel:b.data||[]};
  }
  if(v==='seller'){const a=await sb.from('leads').select(COLS).eq('stage','seller').eq('seller_id',me.id).order('assigned_at',{ascending:false}).limit(500);return {mine:a.data||[]}}
  if(v==='lists'){const a=await sb.from('lists').select('*').order('created_at',{ascending:false});return {lists:a.data||[]}}
  if(v==='mgr'){
    const [a,b]=await Promise.all([
      sb.from('leads').select('surveyor_id,stage').gte('handled_at',startOfDay()).limit(5000),
      sb.from('leads').select('seller_id,status,price').eq('stage','seller').limit(5000)]);
    return {td:a.data||[],sl:b.data||[]};
  }
  if(v==='users'){const a=await sb.from('profiles').select('*').order('full_name');people=a.data||people;return {}}
  return {};
}
async function go(v){view=v;try{if(location.hash.slice(1)!==v)history.replaceState(null,'','#'+v)}catch(e){}renderTabs();app.innerHTML='<div class="card empty">טוען…</div>';await refresh()}
async function refresh(soft){
  if(soft&&app.contains(document.activeElement)&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;
  try{data=await load(view)}catch(e){fail(e,'שגיאה בטעינה')}
  render();
}
function renderTabs(){const t=tabsFor(me.role);$('tabs').innerHTML=t.length>1?t.map(([v,l])=>`<button role="tab" data-v="${v}" aria-selected="${v===view}">${l}</button>`).join(''):''}

// ---------- views ----------
function survey(){
  const {mine=[],cbs=[]}=data;const hot=mine.filter(l=>l.stage==='hot'||l.stage==='seller').length;
  let left;
  if(!cur){
    left=`<div class="card"><div class="wait"><span class="pulse"></span><h2 style="margin:0">ממתינה לשיחה</h2></div>
    <p class="mute">כשהחייגן מחבר שיחה, הכרטיס ייפתח לבד (אחרי הגדרת הפופ־אפ בוויסנטר). עד אז: הקלידי את המספר שמופיע בתוסף של ויסנטר.</p>
    <form id="lookup"><label for="ph">מספר הלקוח שעל הקו</label><input id="ph" class="phone" inputmode="tel" autocomplete="off" placeholder="050-0000000">
    <div class="btns"><button class="b p" type="submit">פתיחת כרטיס לקוח</button></div></form></div>`;
  }else{
    const l=cur, v=k=>esc(l[k]??'');
    left=`<div class="card cust"><span class="tag ok">בשיחה</span>${l.id&&l.stage!=='pool'?` <span class="tag">${esc(STAGE[l.stage]||'')}</span>`:''}
    <input id="c_name" class="phone" style="margin-top:8px" value="${v('name')}" placeholder="שם הלקוח" aria-label="שם הלקוח">
    <div class="mute" dir="ltr" style="text-align:right">${esc(showPhone(l.phone))}</div>
    <div class="mute">${l.id?(l.calls?'שיחה מספר '+(l.calls+1):'מהרשימה'):'מספר שלא נמצא ברשימות'}${l.extra?' · '+esc(l.extra):''}</div>
    <label for="c_ins">מה יש לו היום</label><input id="c_ins" value="${v('insurance')}" placeholder="למשל: בריאות בהראל, 180 ₪">
    <div class="f2"><div><label for="c_id">תעודת זהות</label><input id="c_id" inputmode="numeric" value="${v('id_num')}"></div>
    <div><label for="c_birth">תאריך לידה</label><input id="c_birth" type="date" value="${v('birth')}"></div>
    <div><label for="c_issue">תאריך הנפקת ת.ז.</label><input id="c_issue" type="date" value="${v('id_issue')}"></div>
    <div><label for="c_mail">אימייל</label><input id="c_mail" type="email" dir="ltr" value="${v('email')}"></div></div>
    <label for="c_notes">הערות</label><textarea id="c_notes" rows="3">${v('notes')}</textarea>
    <div class="f2"><div><label for="c_cbd">שיחה חוזרת – תאריך</label><input id="c_cbd" type="date" value="${v('cb_date')}"></div><div><label for="c_cbt">שעה</label><input id="c_cbt" type="time" value="${v('cb_time')}"></div></div>
    <div class="btns"><button class="b h" data-o="hot">מעוניין – להעברה למוכרן</button><button class="b" data-o="cb">שיחה חוזרת</button><button class="b" data-o="no">לא רלוונטי</button><button class="b" data-o="na">לא ענה / ניתק</button><button class="b" data-o="close">סגירה בלי שמירה</button></div></div>`;
  }
  return `<div class="stats"><div class="card"><div class="mute">לידים חמים היום</div><div class="big">${hot}</div></div><div class="card"><div class="mute">שיחות שטופלו היום</div><div class="big">${mine.length}</div></div><div class="card"><div class="mute">שיחות חוזרות להיום</div><div class="big">${cbs.length}</div></div></div>
  <div class="grid"><div>${left}</div><div>
  ${cbs.length?`<div class="card"><h2>שיחות חוזרות</h2><table class="stack"><thead><tr><th>לקוח</th><th>מתי</th><th></th></tr></thead><tbody>${cbs.map(l=>`<tr><td>${esc(l.name||showPhone(l.phone))}</td><td class="n">${esc((l.cb_date===today()?'היום':l.cb_date)+' '+(l.cb_time||''))}</td><td><button class="b" data-open="${esc(l.phone)}">פתיחה</button></td></tr>`).join('')}</tbody></table></div>`:''}
  <div class="card"><h2>טיפלתי היום</h2>${mine.length?`<table class="stack"><thead><tr><th>לקוח</th><th>שעה</th><th>מצב</th></tr></thead><tbody>${mine.map(l=>`<tr><td>${esc(l.name||showPhone(l.phone))}</td><td class="n">${esc(fmtTime(l.handled_at))}</td><td>${l.stage==='seller'?'אצל '+esc(pname(l.seller_id)):esc(STAGE[l.stage]||'')}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">עוד לא טופלו שיחות היום</div>'}</div></div></div>`;
}
const statusTag=s=>{const c={'נסגר':'ok','הצעה נשלחה':'warn','חדש':'hot'}[s]||'';return `<span class="tag ${c}">${esc(s||'חדש')}</span>`};
function dist(){
  const {hot=[],sel=[]}=data;const urgent=hot.filter(l=>l.cb_date===today());const S=sellers().map(p=>[p.id,p.full_name]);
  return `${urgent.map(l=>`<div class="alert"><b>שיחה חוזרת היום${l.cb_time?' ב־'+esc(l.cb_time):''}:</b> ${esc(l.name||showPhone(l.phone))} (מ${esc(pname(l.surveyor_id))}) – צריך לחלק עכשיו.</div>`).join('')}
  <div class="card"><h2>לידים חמים לחלוקה (${hot.length})</h2>${hot.length?`<div class="scroll"><table class="stack"><thead><tr><th>לקוח</th><th>סוקרת</th><th>מה יש לו</th><th>הערות</th><th>למוכרן</th><th></th></tr></thead><tbody>${hot.map(l=>`<tr><td><b>${esc(l.name||'—')}</b><br><span class="mute" dir="ltr">${esc(showPhone(l.phone))}</span></td><td>${esc(pname(l.surveyor_id))}<br><span class="mute">${esc(fmtTime(l.handled_at))}</span></td><td>${esc(l.insurance)}</td><td>${esc(l.notes)}${l.cb_date?`<br><span class="tag warn">לחזור ${esc(l.cb_date===today()?'היום':l.cb_date)} ${esc(l.cb_time||'')}</span>`:''}</td><td><select data-as="${l.id}" aria-label="מוכרן"><option value="">בחירה</option>${opt(S,'')}</select></td><td><button class="b p" data-give="${l.id}">העבר</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">אין לידים שמחכים לחלוקה</div>'}</div>
  <div class="card"><h2>לידים אצל המוכרנים (${sel.length})</h2><p class="mute">אפשר להעביר כל ליד למוכרן אחר.</p>${sel.length?`<div class="scroll"><table class="stack"><thead><tr><th>לקוח</th><th>מוכרן</th><th>סטטוס</th><th>שיחה חוזרת</th><th>העברה</th></tr></thead><tbody>${sel.map(l=>`<tr><td>${esc(l.name||showPhone(l.phone))}<br><span class="mute">מ${esc(pname(l.surveyor_id))}</span></td><td>${esc(pname(l.seller_id))}</td><td>${statusTag(l.status)}</td><td class="n">${esc(l.seller_cb||'')}</td><td><select data-re="${l.id}" aria-label="העברה">${opt(S,l.seller_id)}</select></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">עוד לא חולקו לידים</div>'}</div>`;
}
function seller(){
  const {mine=[]}=data;const open=mine.filter(l=>!['נסגר','לא רלוונטי'].includes(l.status));const due=open.filter(l=>l.seller_cb&&l.seller_cb<=today());
  return `<div class="stats"><div class="card"><div class="mute">לידים פתוחים</div><div class="big">${open.length}</div></div><div class="card"><div class="mute">לחזור היום</div><div class="big">${due.length}</div></div><div class="card"><div class="mute">נסגרו</div><div class="big">${mine.filter(l=>l.status==='נסגר').length}</div></div></div>
  ${mine.length?mine.map(l=>`<div class="card"><b style="font-size:19px">${esc(l.name||'—')}</b> ${statusTag(l.status)}<div class="mute"><span dir="ltr">${esc(showPhone(l.phone))}</span> · מ${esc(pname(l.surveyor_id))} · ${esc(fmtTime(l.assigned_at))}</div>
  <div class="mute" style="margin-top:6px">יש לו היום: ${esc(l.insurance||'—')}${l.notes?' · '+esc(l.notes):''}</div>
  <div class="f2" style="font-size:15px;margin-top:6px">${[['ת.ז.',l.id_num],['תאריך לידה',l.birth],['הנפקת ת.ז.',l.id_issue],['אימייל',l.email]].map(([a,b])=>`<div><span class="mute">${a}:</span> ${esc(b||'—')}</div>`).join('')}</div>
  <div class="f2"><div><label>סטטוס</label><select data-f="status" data-id="${l.id}">${opt(STATUS.map(s=>[s,s]),l.status||'חדש')}</select></div><div><label>שיחה חוזרת</label><input type="date" data-f="seller_cb" data-id="${l.id}" value="${esc(l.seller_cb||'')}"></div><div><label>מחיר הצעה (₪ לחודש)</label><input inputmode="decimal" data-f="price" data-id="${l.id}" value="${esc(l.price??'')}"></div></div>
  <label>הערות מוכרן</label><textarea rows="2" data-f="seller_notes" data-id="${l.id}">${esc(l.seller_notes||'')}</textarea></div>`).join(''):'<div class="card empty">אין לך לידים כרגע</div>'}`;
}
function lists(){
  const {lists=[]}=data;
  return `<div class="card"><h2>טעינת רשימה חדשה</h2><p class="mute">קובץ Excel או CSV. המערכת מזהה לבד את עמודת הטלפון ואת עמודת השם. מספרים כפולים, לא תקינים או שכבר קיימים במערכת מסוננים.</p>
  <div class="row"><div><label for="file">קובץ</label><input id="file" type="file" accept=".csv,.xlsx,.xls,.txt"></div><div><label for="bname">שם הרשימה</label><input id="bname" placeholder="למשל: מאגר דצמבר"></div></div><div id="preview"></div></div>
  <div class="info">כדי שהחייגן יחייג לרשימה: מעלים את אותו קובץ לקמפיין "קמפיין בדיקות" בממשק של ויסנטר (חייגן אוטומטי ← הוסף). כשהשיחה מגיעה לסוקרת, הכרטיס כאן נפתח עם השם מהרשימה.</div>
  <div class="card"><h2>רשימות שנטענו</h2>${lists.length?`<table class="stack"><thead><tr><th>רשימה</th><th>מספרים</th><th>נטענה</th></tr></thead><tbody>${lists.map(b=>`<tr><td><b>${esc(b.name)}</b></td><td class="n">${(b.total||0).toLocaleString('he-IL')}</td><td class="n">${esc(fmtTime(b.created_at))}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">עוד לא נטענו רשימות</div>'}</div>
  <div class="card"><h2>פתיחת כרטיס אוטומטית מהחייגן</h2><p class="mute">בהגדרות הפופ־אפ של ויסנטר מגדירים שתיפתח הכתובת הזו, עם מספר המתקשר במקום XXX:</p><p dir="ltr" style="font-weight:700;overflow-wrap:anywhere">${esc(location.origin+location.pathname)}?phone=XXX</p></div>`;
}
function mgr(){
  const {td=[],sl=[]}=data;
  const sv=people.filter(p=>p.role==='surveyor').map(p=>{const a=td.filter(l=>l.surveyor_id===p.id);return {n:p.full_name,a:a.length,h:a.filter(l=>l.stage==='hot'||l.stage==='seller').length}});
  const se=sellers().map(p=>{const a=sl.filter(l=>l.seller_id===p.id);return {n:p.full_name,a:a.length,c:a.filter(l=>l.status==='נסגר').length,p:a.reduce((s,l)=>s+(parseFloat(l.price)||0),0)}});
  const mx=Math.max(1,...sv.map(x=>x.h));
  return `<div class="stats"><div class="card"><div class="mute">שיחות שטופלו היום</div><div class="big">${td.length}</div></div><div class="card"><div class="mute">לידים חמים היום</div><div class="big">${sv.reduce((a,b)=>a+b.h,0)}</div></div></div>
  <div class="grid"><div class="card"><h2>סוקרות – היום</h2>${sv.length?sv.map(x=>`<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(x.n)}</span><span><b>${x.h}</b> חמים מתוך ${x.a}</span></div><div class="bar"><i style="width:${x.h/mx*100}%"></i></div></div>`).join(''):'<div class="empty">אין סוקרות במערכת</div>'}</div>
  <div class="card"><h2>מוכרנים</h2><table class="stack"><thead><tr><th>מוכרן</th><th>לידים</th><th>נסגרו</th><th>סך הצעות (₪)</th></tr></thead><tbody>${se.map(x=>`<tr><td>${esc(x.n)}</td><td class="n">${x.a}</td><td class="n">${x.c}</td><td class="n">${x.p.toLocaleString('he-IL')}</td></tr>`).join('')}</tbody></table></div></div>`;
}
function users(){
  return `<div class="info">משתמש חדש פותחים ב-Supabase: Authentication ← Users ← Add user (אימייל + סיסמה). הוא יופיע כאן כ"סוקרת", ופה קובעים לו שם ותפקיד.</div>
  <div class="card"><h2>משתמשים (${people.length})</h2><table class="stack"><thead><tr><th>שם</th><th>תפקיד</th><th>פעיל</th></tr></thead><tbody>${people.map(p=>`<tr><td><input data-u="full_name" data-id="${p.id}" value="${esc(p.full_name)}" aria-label="שם"></td><td><select data-u="role" data-id="${p.id}" aria-label="תפקיד" ${p.id===me.id?'disabled':''}>${opt(Object.entries(ROLE),p.role)}</select></td><td><select data-u="active" data-id="${p.id}" aria-label="פעיל" ${p.id===me.id?'disabled':''}>${opt([['true','פעיל'],['false','חסום']],String(p.active))}</select></td></tr>`).join('')}</tbody></table></div>`;
}
function render(){if(!me)return;renderTabs();app.innerHTML=({survey,dist,seller,lists,mgr,users}[view]||survey)();if(view==='survey'&&!cur)$('ph')?.focus()}

// ---------- customer card ----------
async function openCard(raw){
  const p=normPhone(raw);if(!p){toast('מספר לא תקין');return}
  view='survey';renderTabs();
  const {data:l,error}=await sb.from('leads').select(COLS).eq('phone',p).maybeSingle();
  if(error){fail(error);return}
  cur=l||{phone:p,name:'',extra:'',stage:'pool',calls:0};
  if(!data.mine)data=await load('survey');
  render();$('c_name')?.focus();
}
function readCard(){const g=id=>($(id)?.value||'').trim();return {name:g('c_name'),insurance:g('c_ins'),id_num:g('c_id'),birth:g('c_birth')||null,id_issue:g('c_issue')||null,email:g('c_mail'),notes:g('c_notes'),cb_date:g('c_cbd')||null,cb_time:g('c_cbt')}}
async function outcome(o){
  if(o==='close'){cur=null;clearPhoneParam();render();return}
  const f=readCard();
  if(o==='cb'&&!f.cb_date)f.cb_date=dLocal(new Date(Date.now()+864e5));
  const stage=o==='na'?(cur.stage&&!['pool','na'].includes(cur.stage)?cur.stage:'na'):o;
  const row={...f,stage,surveyor_id:me.id,handled_at:new Date().toISOString(),calls:(cur.calls||0)+1};
  const btns=app.querySelectorAll('[data-o]');btns.forEach(b=>b.disabled=true);
  let res;
  if(cur.id)res=await sb.from('leads').update(row).eq('id',cur.id).select('id').single();
  else res=await sb.from('leads').insert({...row,phone:cur.phone,extra:cur.extra||''}).select('id').single();
  if(res.error){btns.forEach(b=>b.disabled=false);fail(res.error,'השמירה נכשלה – נסו שוב');return}
  sb.from('lead_events').insert({lead_id:res.data.id,user_id:me.id,action:o}).then(()=>{});
  toast({hot:'הליד עבר לחלוקה',cb:'נקבעה שיחה חוזרת',no:'סומן לא רלוונטי',na:'נשמר'}[o]);
  cur=null;clearPhoneParam();await refresh();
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
    parsed=null;toast('הרשימה נשמרה');await refresh();
  }catch(e){fail(e,'הטעינה נעצרה באמצע – אפשר לטעון שוב, כפולים יסוננו');$('saveList').disabled=false}
}

// ---------- events ----------
document.addEventListener('submit',async e=>{
  e.preventDefault();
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
  if(e.target.id==='lookup')openCard($('ph').value);
});
document.addEventListener('click',async e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.id==='logout'){if(chan){sb.removeChannel(chan);chan=null}await sb.auth.signOut();me=null;cur=null;loginView();return}
  if(t.id==='chpw'){afterLogin.pwDone=false;setPwView();return}
  if(t.dataset.v){cur=null;go(t.dataset.v);return}
  if(t.dataset.o){outcome(t.dataset.o);return}
  if(t.dataset.open){openCard(t.dataset.open);return}
  if(t.dataset.give){const s=app.querySelector(`[data-as="${t.dataset.give}"]`).value;if(!s){toast('בחרו מוכרן');return}t.disabled=true;
    const {error}=await sb.from('leads').update({stage:'seller',seller_id:s,status:'חדש',assigned_at:new Date().toISOString()}).eq('id',t.dataset.give);
    if(error){t.disabled=false;fail(error);return}toast('הליד חולק ל'+pname(s));refresh();return}
  if(t.id==='saveList'){saveList();return}
  if(t.id==='cancelImp'){parsed=null;$('preview').innerHTML='';$('file').value='';return}
  if('close' in t.dataset){closeModal();return}
});
document.addEventListener('change',async e=>{
  const t=e.target;
  if(t.dataset.re){const {error}=await sb.from('leads').update({seller_id:t.value,assigned_at:new Date().toISOString()}).eq('id',t.dataset.re);error?fail(error):toast('הועבר ל'+pname(t.value));return}
  if(t.dataset.f){let v=t.value.trim();if(t.dataset.f==='price')v=v===''?null:parseFloat(v.replace(/[^\d.]/g,''))||null;if(t.dataset.f==='seller_cb'&&!v)v=null;
    const {error}=await sb.from('leads').update({[t.dataset.f]:v}).eq('id',t.dataset.id);error?fail(error,'השמירה נכשלה'):toast('נשמר');return}
  if(t.dataset.u){let v=t.value;if(t.dataset.u==='active')v=v==='true';const {error}=await sb.from('profiles').update({[t.dataset.u]:v}).eq('id',t.dataset.id);if(error){fail(error);return}const p=people.find(x=>x.id===t.dataset.id);if(p)p[t.dataset.u]=v;toast('נשמר');return}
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
window.addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(me&&h!==view&&tabsFor(me.role).some(t=>t[0]===h)){cur=null;go(h)}});
sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT'){me=null;loginView()}});
afterLogin();
