/* Sevinç Kebap Salonu – istemci kodu
   Veri tasarrufu:
   - Sepet sadece tarayıcıda tutulur (veritabanına yazılmaz) ve 1 saat işlem görmezse silinir.
   - Menü/ayarlar tarayıcıda 10 dk önbelleğe alınır; her sayfa yenilemede sunucuya gitmez.
   - Canlı bağlantı (realtime) yok; yönetici paneli 60 sn'de bir çok küçük bir "ping" atar. */
const CART_TTL=60*60*1000, PUB_TTL=10*60*1000, SIZES=['Bekliyor','Onaylandı','Yolda','Teslim edildi'];
const $=s=>document.querySelector(s);
const ss={g:k=>{try{return sessionStorage.getItem(k)}catch(e){return null}},s:(k,v)=>{try{sessionStorage.setItem(k,v)}catch(e){}},r:k=>{try{sessionStorage.removeItem(k)}catch(e){}}};
const lg=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const ld=k=>{try{localStorage.removeItem(k)}catch(e){}};
const L=(k,d)=>{try{const v=lg(k);return v?JSON.parse(v):d}catch(e){return d}};
const S=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const M=n=>'₺'+Number(n).toLocaleString('tr-TR');
const fmt=p=>String(p).replace(/^(\d{4})(\d{3})(\d{2})(\d{2})$/,'$1 $2 $3 $4');
const FL=SIZES,sc=s=>s.replace(/\s/g,''),NX={Bekliyor:'Onaylandı',Onaylandı:'Yolda',Yolda:'Teslim edildi'};

/* ---------- Sunucu çağrısı (Supabase RPC, kütüphanesiz) ---------- */
async function API(fn,args){
  if(!window.SB_URL||/BURAYA/.test(window.SB_URL))throw new Error('config.js içindeki SB_URL ayarlanmamış');
  let r;
  try{r=await fetch(window.SB_URL.replace(/\/$/,'')+'/rest/v1/rpc/'+fn,{method:'POST',headers:{'Content-Type':'application/json',apikey:window.SB_KEY},body:JSON.stringify(args||{})})}
  catch(e){throw new Error('Sunucuya ulaşılamadı. İnternetini kontrol et.')}
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok){const m=(j&&j.message)||'Sunucu hatası ('+r.status+')';const e=new Error(m);e.status=r.status;throw e}
  return j}

/* ---------- Durum ---------- */
let P=[],CFG={phone:'05449751403',addr:'',hours:'',min:0},C=[],F=L('sk_f',[]),CK=L('sk_ck',null),me=null,CP=null;
let cat='Tümü',q='',so='0',AT='ozet',AF='Hepsi',AD=null,ATOK=ss.g('atok'),AVIEW=false,loaded=false;
function loadMe(){try{me=JSON.parse(lg('sk_s')||ss.g('sk_s')||'null')}catch(e){me=null}}
loadMe();
{const t=lg('sk_th');if(t)document.documentElement.dataset.theme=JSON.parse(t)}
function theme(){const d=document.documentElement,c=d.dataset.theme||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'),n=c=='dark'?'light':'dark';d.dataset.theme=n;S('sk_th',n)}

/* ---------- Sepet: 1 saat sonra otomatik sıfırlanır ---------- */
function loadCart(){const c=L('sk_cart',null);if(!c||!c.i||Date.now()-c.t>CART_TTL){if(c)ld('sk_cart');C=[];return false}C=c.i;return true}
function saveCart(){if(C.length)S('sk_cart',{t:Date.now(),i:C});else ld('sk_cart')}
function cartLeft(){const c=L('sk_cart',null);return c?Math.max(1,Math.ceil((CART_TTL-(Date.now()-c.t))/60000)):0}
function expireCheck(){const c=L('sk_cart',null);if(c&&Date.now()-c.t>CART_TTL){ld('sk_cart');C=[];CP=null;hdr();if($('#dg').classList.contains('on')&&$('#df')&&/Sepetim/.test($('#df').innerHTML))cl();toast('Sepetin 1 saat işlem görmediği için temizlendi')}}
loadCart();
setInterval(expireCheck,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)expireCheck()});

/* ---------- Menü verisi (önbellekli) ---------- */
const pr=p=>p.disc&&p.disc<p.price?p.disc:p.price;
const ph=p=>p.disc&&p.disc<p.price?`<s>${M(p.price)}</s> – <b>${M(p.disc)}</b>`:`<b>${M(p.price)}</b>`;
const img=p=>p.img||'';
async function loadPublic(force){
  const c=L('sk_pub',null);
  if(c&&c.d&&!force){P=c.d.products;CFG=Object.assign(CFG,c.d.cfg);return}
  try{const d=await API('get_public');P=d.products||[];CFG=Object.assign(CFG,d.cfg||{});S('sk_pub',{t:Date.now(),d})}
  catch(e){if(!(c&&c.d))throw e}}
function purge(){CP=C.length?CP:null;const ok=new Set(P.map(p=>p.id));const n=C.filter(x=>ok.has(x.id));if(n.length!=C.length){C=n;saveCart()}}

/* ---------- Arayüz yardımcıları ---------- */
function toast(m){const t=$('#ts');t.textContent=m;t.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('on'),3200)}
function dlg(t,b,ok,txt){$('#dg').innerHTML=`<form class="box" id="df"><button type="button" class="x" aria-label="Kapat" onclick="cl()">×</button><h3>${t}</h3>${b}${ok?`<button class="btn w">${txt||'Kaydet'}</button>`:''}</form>`;$('#dg').classList.add('on');
  $('#df').onsubmit=async e=>{e.preventDefault();if(!ok)return;const f=e.target,b=f.querySelector('button.btn.w');if(b)b.disabled=true;let r;
    try{r=await ok(Object.fromEntries(new FormData(f)))}catch(x){r=false;fail(x)}
    if(r!==false)cl();else if(b&&b.isConnected)b.disabled=false}}
const cl=()=>$('#dg').classList.remove('on');
$('#dg').onclick=e=>{if(e.target.id=='dg')cl()};
function fail(e){if(e&&e.message==='OTURUM'){if(AVIEW){ATOK=null;ss.r('atok');AD=null;adm()}else{out(true);auth('login')}toast('Oturum süresi doldu, tekrar giriş yap');return}toast(e&&e.message||'Bir hata oluştu')}
function hdr(){const n=C.reduce((a,c)=>a+c.q,0);['cc','cc2'].forEach(i=>{const e=$('#'+i);if(e.textContent!=n){e.textContent=n;e.classList.remove('bump');void e.offsetWidth;e.classList.add('bump')}});document.querySelectorAll('.tn').forEach(e=>e.textContent=fmt(CFG.phone));document.querySelectorAll('.tl').forEach(e=>e.href='tel:'+CFG.phone);$('#ub').textContent=me?me.ad:'Giriş yap'}
function go(id){const s=()=>{const e=id=='top'?document.body:$('#'+id);e&&e.scrollIntoView({behavior:'smooth'})};if($('#gr'))s();else{shop();setTimeout(s,60)}}
function reveal(){const e=document.querySelectorAll('.rv:not(.in)');if(!('IntersectionObserver' in window)){e.forEach(x=>x.classList.add('in'));return}const o=new IntersectionObserver(a=>a.forEach(i=>{if(i.isIntersecting){i.target.classList.add('in');o.unobserve(i.target)}}),{threshold:.08});e.forEach(x=>o.observe(x))}
const dl=i=>`style="transition-delay:${i%4*70}ms"`;

/* ---------- Vitrin ---------- */
function card(p,i=0){return `<article class="card rv ${p.stock?'':'out'} ${p.cat=='İçecek'?'dr':''}" ${dl(i)}><div class="im" onclick="det('${p.id}')"><img src="${esc(img(p))}" alt="${esc(p.name)}" loading="lazy">${p.disc&&p.disc<p.price?`<em>%${Math.round(100-p.disc/p.price*100)} indirim</em>`:''}${p.stock?'':'<em class="so">Stok tükendi</em>'}<button class="fv ${F.includes(p.id)?'on':''}" aria-label="Favorilere ekle" onclick="fav('${p.id}',this,event)">♥</button></div><div class="cb"><h3>${esc(p.name)}</h3><p>${esc(p.desc)}</p><div class="pr">${ph(p)}</div><div class="ac"><button class="btn" ${p.stock?'':'disabled'} onclick="add('${p.id}')">Sepete ekle</button><a class="btn ghost tl">Ara</a></div></div></article>`}
function mini(p,i=0){return `<article class="card mini rv ${p.stock?'':'out'}" ${dl(i)}><img src="${esc(img(p))}" alt="${esc(p.name)}" onclick="det('${p.id}')"><div class="mb2"><h3>${esc(p.name)}</h3><div class="pr">${ph(p)}${p.stock?'':' <small>Stok tükendi</small>'}</div></div><button class="btn sm" ${p.stock?'':'disabled'} aria-label="${esc(p.name)} sepete ekle" onclick="add('${p.id}')">Ekle</button></article>`}
function shop(){
  AVIEW=false;document.body.classList.remove('isadm');
  const cats=['Tümü','★ Favorilerim',...new Set(P.map(p=>p.cat))],deals=P.filter(p=>p.stock&&p.disc&&p.disc<p.price),hero=P.find(p=>p.id=='dd')||P[0];
  $('#app').innerHTML=`<section class="hero"><div class="hc"><h1>Taze ciğer, sıcak döner.</h1><p>Menüden seç, kapıda öde ya da telefonla hemen sipariş ver.</p><div class="ac"><button class="btn lg" onclick="go('menu')">Sipariş ver</button><a class="btn ghost lg tl">Ara <span class="tn"></span></a></div></div><div class="hi">${hero?`<img src="${esc(img(hero))}" alt="${esc(hero.name)}">`:''}</div></section>
 <section class="feat"><div><b>Online sipariş</b><span>Sepete ekle, birkaç dokunuşta gönder</span></div><div><b>Telefonla sipariş</b><span class="tn"></span></div><div><b>Kapıda ödeme</b><span>Nakit veya kart</span></div></section>
 ${deals.length?`<h2 class="sh" id="dl">Fırsatlar</h2><div class="hs">${deals.map(card).join('')}</div>`:''}
 <h2 class="sh" id="menu">Menü</h2><div class="bar"><input placeholder="Menüde ara" value="${esc(q)}" oninput="q=this.value;grid()" aria-label="Menüde ara"><select aria-label="Sırala" onchange="so=this.value;grid()"><option value="0">Önerilen</option><option value="1" ${so=='1'?'selected':''}>Fiyat: düşükten yükseğe</option><option value="2" ${so=='2'?'selected':''}>Fiyat: yüksekten düşüğe</option></select><div class="chips">${cats.map(c=>`<button class="chip ${c==cat?'on':''}" data-c="${esc(c)}" onclick="cat=this.dataset.c;shop();go('menu')">${esc(c)}</button>`).join('')}</div></div><div id="gr"></div>
 <section class="ab"><div id="ab"><h2>Hakkımızda</h2><p>Sevinç Kebap Salonu; tavuk ciğer, tavuk döner, dürüm ve pilav üstü çeşitlerini taze malzemeyle hazırlar.</p></div><div id="ct"><h2>İletişim</h2><p>Sipariş hattı: <b class="tn"></b></p>${CFG.addr?`<p>${esc(CFG.addr)}</p>`:''}${CFG.hours?`<p>Çalışma saatleri: ${esc(CFG.hours)}</p>`:''}<a class="btn tl">Hemen ara</a></div></section>`;grid();hdr()}
function grid(){
  let l=P.filter(p=>(cat=='Tümü'||(cat[0]=='★'?F.includes(p.id):p.cat==cat))&&p.name.toLowerCase().includes(q.toLowerCase()));
  if(so=='1')l.sort((a,b)=>pr(a)-pr(b));if(so=='2')l.sort((a,b)=>pr(b)-pr(a));
  const f=l.filter(p=>p.cat!='İçecek'),d=l.filter(p=>p.cat=='İçecek');
  $('#gr').innerHTML=(f.length?`<div class="grid">${f.map(card).join('')}</div>`:'')+(d.length?`<h3 class="sh2">İçecekler</h3><div class="grid g2">${d.map(mini).join('')}</div>`:'')||'<p>Bu seçime uygun ürün yok.</p>';
  hdr();reveal()}
function fav(id,b,e){e.stopPropagation();F=F.includes(id)?F.filter(x=>x!=id):[...F,id];S('sk_f',F);b.classList.toggle('on')}
function det(id){const p=P.find(x=>x.id==id);if(!p)return;dlg(esc(p.name),`<img class="dimg" src="${esc(img(p))}" alt="${esc(p.name)}"><p>${esc(p.desc)}</p><div class="pr">${ph(p)}</div><div class="ac" style="margin-top:.7rem"><button type="button" class="btn" ${p.stock?'':'disabled'} onclick="add('${id}');cl()">Sepete ekle</button><a class="btn ghost tl" href="tel:${esc(CFG.phone)}">Ara</a></div>`)}

/* ---------- Sepet ---------- */
function add(id){const p=P.find(x=>x.id==id);if(!p||!p.stock)return;const c=C.find(x=>x.id==id);if(c){if(c.q>=20){toast('Bir üründen en fazla 20 adet');return}c.q++}else C.push({id,q:1});saveCart();hdr();toast(p.name+' sepete eklendi')}
function qty(id,d){const c=C.find(x=>x.id==id);if(!c)return;c.q+=d;if(c.q<1)C=C.filter(x=>x!==c);if(c.q>20)c.q=20;saveCart();hdr();cart()}
const rows=()=>C.map(c=>({c,p:P.find(p=>p.id==c.id)})).filter(r=>r.p),sub=r=>r.reduce((a,x)=>a+pr(x.p)*x.c.q,0),dsc=s=>CP?Math.round(s*CP.p/100):0;
function cart(){const r=rows(),s=sub(r),d=dsc(s);
  dlg('Sepetim',r.length?r.map(x=>`<div class="ln"><span>${esc(x.p.name)}${x.p.stock?'':' (stok tükendi)'}<br><small>${M(pr(x.p))}</small></span><span><button type="button" class="q" onclick="qty('${x.p.id}',-1)">−</button> ${x.c.q} <button type="button" class="q" onclick="qty('${x.p.id}',1)">+</button></span></div>`).join('')+`<div class="cpn"><input id="cpi" placeholder="Kupon kodu" autocapitalize="characters" value="${CP?esc(CP.c):''}"><button type="button" class="btn ghost" onclick="cpn()">Uygula</button></div><div class="ln"><span>Ara toplam</span><span>${M(s)}</span></div>${d?`<div class="ln"><span>Kupon indirimi (%${CP.p})</span><span>−${M(d)}</span></div>`:''}<p class="tt">Toplam: ${M(s-d)}</p>${CFG.min>s?`<p class="rs">En az ${M(CFG.min)} tutarında sipariş verilebilir.</p>`:''}<a class="btn ghost w tl">Telefonla sipariş: Ara</a><p class="cn">Sepet, son değişiklikten ${cartLeft()} dk sonra (1 saat işlem yapılmazsa) otomatik temizlenir.</p>`:'<p>Sepetin boş. Menüden ürün ekle.</p>',r.length?()=>{co();return false}:null,'Sipariş ver');hdr()}
async function cpn(){const v=$('#cpi').value.trim().toUpperCase();if(!v){CP=null;cart();return}
  try{const p=await API('coupon',{p_code:v});if(!p){toast('Geçersiz kupon kodu');return}CP={c:v,p};toast('Kupon uygulandı');cart()}catch(e){fail(e)}}
function co(){if(!me){auth('login');return}
  dlg('Siparişi tamamla','<label>Teslimat adresi</label><textarea name="a" rows="3" minlength="5" maxlength="300" required></textarea><label>Sipariş notu</label><input name="no" maxlength="200"><label>Ödeme</label><select name="pay"><option>Kapıda nakit</option><option>Kapıda kart</option></select>',async f=>{
    const r=rows().filter(x=>x.p.stock);if(!r.length){toast('Sepetteki ürünler stokta yok');return false}
    const s=sub(r);if(CFG.min>s){toast('En az '+M(CFG.min)+' sipariş verilebilir');return false}
    const res=await API('place_order',{p_tel:me.tel,p_tok:me.tok,p_items:r.map(x=>({id:x.p.id,q:x.c.q})),p_coupon:CP?CP.c:'',p_addr:f.a,p_note:f.no||'',p_pay:f.pay});
    C=[];CP=null;saveCart();hdr();toast('Siparişin alındı: #'+res.id+' · '+M(res.tot));loadPublic(true).catch(()=>{})},'Siparişi gönder')}

/* ---------- Üyelik ---------- */
function auth(m){
  if(CK===null)return dlg('Çerez tercihi',`<p>Girişini bu cihazda hatırlamak için çerez ve yerel depolama kullanırız. Kabul edersen oturumun açık kalır. Reddedersen sekmeyi kapatınca çıkış yaparsın.</p><div class="ac"><button type="button" class="btn ghost" onclick="ck(0,'${m}')">Reddet</button><button type="button" class="btn" onclick="ck(1,'${m}')">Kabul et</button></div>`);
  const g=m=='reg';
  dlg(g?'Kayıt ol':'Giriş yap',`<div class="tabs"><button type="button" class="chip ${g?'':'on'}" onclick="auth('login')">Giriş</button><button type="button" class="chip ${g?'on':''}" onclick="auth('reg')">Kayıt ol</button></div>`+(g?'<label>Ad</label><input name="ad" maxlength="40" required><label>Soyad</label><input name="soyad" maxlength="40" required><label>Doğum tarihi</label><input type="date" name="dt" required>':'')+'<label>Telefon numarası</label><input name="tel" type="tel" inputmode="tel" placeholder="05xxxxxxxxx" required><label>Şifre</label><input name="pw" type="password" minlength="4" maxlength="100" autocapitalize="off" required>',async f=>{
    let d=f.tel.replace(/\D/g,'').slice(-10);d='0'+d;if(!/^05\d{9}$/.test(d)){toast('Telefon numarası 05xxxxxxxxx biçiminde olmalı');return false}
    let u;
    if(g)u=await API('register',{p_ad:f.ad,p_soyad:f.soyad,p_dt:f.dt,p_tel:d,p_pw:f.pw});
    else{u=await API('login',{p_tel:d,p_pw:f.pw});if(u.error){toast(u.error);return false}}
    me={tel:u.tel,tok:u.tok,ad:u.ad,soyad:u.soyad};
    if(CK){S('sk_s',me)}else ss.s('sk_s',JSON.stringify(me));
    hdr();toast('Hoş geldin '+u.ad)},g?'Kayıt ol':'Giriş yap')}
function ck(v,m){CK=v;S('sk_ck',CK);auth(m)}
function acct(){dlg(esc(me.ad+' '+me.soyad),`<p>${esc(me.tel)}</p><div class="ac"><button type="button" class="btn" onclick="myo()">Siparişlerim</button><button type="button" class="btn ghost" onclick="out()">Çıkış yap</button></div>`)}
function out(quiet){ld('sk_s');ss.r('sk_s');me=null;hdr();if(!quiet)cl()}
async function myo(){
  try{const l=await API('my_orders',{p_tel:me.tel,p_tok:me.tok});
    dlg('Siparişlerim',(l.length?l.map(o=>`<div class="oc"><b>#${esc(o.id)}</b><span class="tag ${sc(o.s)}">${esc(o.s)}</span><ul>${o.it.map(i=>`<li>${i.q}× ${esc(i.n)}</li>`).join('')}</ul><b>${M(o.tot)}</b>${o.s=='Reddedildi'?`<p class="rs">Sebep: ${esc(o.r)}</p>`:`<div class="stp">${FL.map((s,i)=>`<i class="${i<=FL.indexOf(o.s)?'on':''}">${s}</i>`).join('')}</div>`}</div>`).join(''):'<p>Henüz siparişin yok.</p>')+'<p class="cn">Tamamlanan siparişler 30 gün sonra otomatik silinir.</p>')}
  catch(e){fail(e)}}
function page(k){dlg(k=='h'?'Hakkımızda':'Gizlilik politikası',k=='h'?`<p>Sevinç Kebap Salonu; tavuk ciğer, tavuk döner, dürüm ve pilav üstü çeşitlerini taze malzemeyle hazırlar. Siparişini bu siteden verebilir ya da ${fmt(CFG.phone)} numarasını arayabilirsin.</p>`:`<p>Üye olurken ad, soyad, telefon numarası ve doğum tarihini; sipariş verirken adres ve notunu; siteyi kullanırken IP adresini kaydederiz. Şifren sunucuda şifrelenerek saklanır. Bu bilgiler yalnızca üyeliğini ve siparişlerini yönetmek ile güvenliği sağlamak için kullanılır ve üçüncü kişilerle paylaşılmaz.</p><p>Tamamlanan siparişler 30 gün, tüm siparişler en geç 60 gün sonra, uzun süre kullanılmayan üyelikler ise otomatik silinir. Sepetin yalnızca tarayıcında tutulur ve 1 saat işlem yapılmazsa temizlenir. Çerez ve yerel depolama, girişini hatırlamak içindir; tercihini sayfa altındaki “Çerez tercihi” bağlantısından değiştirebilirsin. Bilgilerinin hemen silinmesi için ${fmt(CFG.phone)} numarasını ara.</p>`)}

/* ---------- Yönetici paneli ---------- */
function admLogin(){dlg('Yönetici girişi','<label>Telefon numarası</label><input name="t" type="tel" inputmode="tel" autocomplete="username" required><label>Şifre</label><input name="p" type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" required><p class="rs" id="er"></p>',async f=>{
  const r=await API('admin_login',{p_tel:f.t,p_pass:f.p});
  if(r.error){$('#er').textContent=r.error;return false}
  ATOK=r.tok;ss.s('atok',ATOK);AD=null;setTimeout(adm,0)},'Giriş yap')}
async function admLoad(){AD=await API('admin_get',{p_tok:ATOK})}
async function adm(t){
  if(!ATOK)return admLogin();
  AVIEW=true;AT=t||AT;
  if(!AD){try{await admLoad()}catch(e){if(e.message==='OTURUM'){ATOK=null;ss.r('atok');return admLogin()}return fail(e)}}
  document.body.classList.add('isadm');const bek=AD.st.pending;
  $('#app').innerHTML=`<div class="ad"><nav>${[['ozet','Özet'],['sip','Siparişler'],['urun','Ürünler'],['uye','Üyeler'],['ayar','Ayarlar']].map(([k,n])=>`<button class="chip ${AT==k?'on':''}" onclick="adm('${k}')">${n}${k=='sip'&&bek?` (${bek})`:''}</button>`).join('')}<button class="chip" onclick="shop()">Siteye dön</button><button class="chip" onclick="admOut()">Çıkış</button></nav><main>${({ozet:aoz,sip:aord,urun:aurun,uye:auye,ayar:aay})[AT]()}</main></div>`;scrollTo(0,0)}
function admOut(){ATOK=null;AD=null;ss.r('atok');shop()}
async function refresh(tab){try{await admLoad();await adm(tab||AT)}catch(e){fail(e)}}
async function adminDo(fn,args,msg,tab,reloadPub){
  try{await API(fn,Object.assign({p_tok:ATOK},args));if(reloadPub)await loadPublic(true);await refresh(tab);if(msg)toast(msg)}catch(e){fail(e);return false}}
function aoz(){const s=AD.st,days=s.days,mx=Math.max(1,...days.map(d=>d[1]));
  const k=[['Görüntülenme (son 60 gün)',s.views],['Bugünkü görüntülenme',s.today],['Toplam sipariş',s.orders],['Bekleyen',s.pending],['Onaylı sipariş',s.ok],['Reddedilen',s.rej],['Onaylı ciro',M(s.rev)],['Üye sayısı',s.users],['Stokta olmayan',s.out]];
  return `<div class="kp">${k.map(c=>`<div class="k"><small>${c[0]}</small><b>${c[1]}</b></div>`).join('')}</div><h3>Son 7 gün site görüntülenme</h3><div class="bars">${days.map(d=>`<div><span>${d[1]}</span><i style="height:${d[1]/mx*100}%"></i><small>${d[0]}</small></div>`).join('')}</div><h3>En çok sipariş edilenler</h3>${s.top.map(p=>`<p>${esc(p.n)}: ${p.o} sipariş</p>`).join('')}<p class="cn">Eski siparişler otomatik silinir (tamamlananlar 30 gün, hepsi en geç 60 gün). Ciro yalnızca saklanan siparişleri kapsar.</p>`}
function aord(){const l=AD.orders.filter(o=>AF=='Hepsi'||o.s==AF);
  return `<div class="row"><h3>Gelen siparişler</h3><select style="width:auto" aria-label="Durum filtresi" onchange="AF=this.value;adm()">${['Hepsi',...FL,'Reddedildi'].map(s=>`<option ${s==AF?'selected':''}>${s}</option>`).join('')}</select></div>`+(l.length?l.map(o=>`<div class="oc"><b>#${esc(o.id)}</b><span class="tag ${sc(o.s)}">${esc(o.s)}</span><small>${new Date(o.t).toLocaleString('tr-TR')}</small><p><b>${esc(o.n)}</b> · <a href="tel:${esc(o.tel)}">${esc(o.tel)}</a> · IP: ${esc(o.ip||'-')}</p><ul>${o.it.map(i=>`<li>${i.q}× ${esc(i.n)}: ${M(i.p*i.q)}</li>`).join('')}</ul><p>${esc(o.a)}${o.no?' · Not: '+esc(o.no):''} · ${esc(o.pay)}</p><p><b>Toplam ${M(o.tot)}</b>${o.cp?` (kupon ${esc(o.cp)}: −${M(o.ds)})`:''}</p>${o.s=='Reddedildi'?`<p class="rs">Red sebebi: ${esc(o.r)}</p>`:''}${NX[o.s]?`<div class="ac"><button class="btn" onclick="setO('${o.id}','${NX[o.s]}')">${o.s=='Bekliyor'?'Onayla':NX[o.s]+' olarak işaretle'}</button>${o.s=='Bekliyor'?`<button class="btn dng" onclick="rej('${o.id}')">Reddet</button>`:''}</div>`:''}</div>`).join(''):'<p>Bu filtrede sipariş yok.</p>')}
const setO=(id,s)=>adminDo('admin_set_status',{p_id:id,p_status:s,p_reason:''},'Durum: '+s);
function rej(id){dlg('Siparişi reddet','<label>Red sebebi (müşteri görür)</label><textarea name="r" rows="3" maxlength="200" required></textarea>',async f=>adminDo('admin_set_status',{p_id:id,p_status:'Reddedildi',p_reason:f.r}),'Reddet')}
function aurun(){return `<div class="row"><h3>Ürünler</h3><button class="btn" onclick="pf()">Ürün ekle</button></div><div class="tw"><table><tr><th></th><th>Ürün</th><th>Fiyat</th><th>Stok</th><th></th></tr>${P.map(p=>`<tr><td><img src="${esc(img(p))}" width="52" height="52" alt="" style="object-fit:contain;background:#fff;border-radius:8px"></td><td>${esc(p.name)}<br><small>${esc(p.cat)}</small></td><td>${ph(p)}</td><td><button class="chip ${p.stock?'on':''}" onclick="stk('${p.id}',${!p.stock})">${p.stock?'Var':'Bitti'}</button></td><td><div class="ac"><button class="chip" onclick="pf('${p.id}')">Düzenle</button><button class="chip" onclick="dc('${p.id}')">İndirim</button><button class="chip" onclick="del('${p.id}')">Sil</button></div></td></tr>`).join('')}</table></div>`}
function shrink(file){return new Promise((res,rej)=>{const r=new FileReader();r.onerror=rej;r.onload=()=>{const im=new Image();im.onerror=rej;im.onload=()=>{let w=480,qa=.7,out='';for(let i=0;i<6;i++){const s=Math.min(1,w/im.width),c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);out=c.toDataURL('image/jpeg',qa);if(out.length<90000)break;w*=.8;qa-=.07}res(out)};im.src=r.result};r.readAsDataURL(file)})}
function pf(id){const p=P.find(x=>x.id==id)||{name:'',desc:'',cat:'',price:''};
  dlg(id?'Ürünü düzenle':'Ürün ekle',`<label>Başlık</label><input name="name" maxlength="80" value="${esc(p.name)}" required><label>Açıklama</label><textarea name="desc" rows="2" maxlength="300">${esc(p.desc)}</textarea><label>Kategori</label><input name="cat" list="cl" maxlength="40" value="${esc(p.cat)}" required><datalist id="cl">${[...new Set(P.map(x=>x.cat))].map(c=>`<option value="${esc(c)}">`).join('')}</datalist><label>Fiyat (₺)</label><input name="price" type="number" min="0" step="0.5" value="${p.price}" required><label>Görsel (isteğe bağlı, otomatik küçültülür)</label><input name="img" type="file" accept="image/*">`,async f=>{
    const body={id:id||'',name:f.name,desc:f.desc,cat:f.cat,price:+f.price};
    if(f.img&&f.img.size){try{body.img=await shrink(f.img)}catch(e){toast('Görsel okunamadı');return false}}
    return (await adminDo('admin_product',{p:body},id?'Ürün güncellendi':'Ürün eklendi','urun',true))===false?false:undefined})}
function dc(id){const p=P.find(x=>x.id==id);dlg('İndirim: '+esc(p.name),`<p>Mevcut fiyat: ${M(p.price)}</p><label>İndirimli fiyat (₺)</label><input name="d" type="number" min="1" step="0.5" value="${p.disc||''}" required><button type="button" class="btn ghost w" onclick="p0('${id}')">İndirimi kaldır</button>`,async f=>{if(!(+f.d>0&&+f.d<p.price)){toast('İndirimli fiyat mevcut fiyattan düşük olmalı');return false}return (await adminDo('admin_product',{p:{id,disc:+f.d}},'İndirim uygulandı','urun',true))===false?false:undefined},'İndirimi uygula')}
async function p0(id){cl();await adminDo('admin_product',{p:{id,disc:null}},'İndirim kaldırıldı','urun',true)}
const stk=(id,v)=>adminDo('admin_product',{p:{id,stock:v}},null,'urun',true);
function del(id){const p=P.find(x=>x.id==id);dlg('Ürünü sil',`<p>${esc(p.name)} menüden kalıcı olarak silinsin mi?</p>`,async()=>(await adminDo('admin_product_delete',{p_id:id},'Ürün silindi','urun',true))===false?false:undefined,'Evet, sil')}
function auye(){return `<h3>Üyeler (${AD.st.users})</h3><div class="tw"><table><tr><th>Ad soyad</th><th>Telefon</th><th>Doğum</th><th>Kayıt</th><th>Son IP</th><th>Sipariş</th></tr>${AD.users.map(u=>`<tr><td>${esc(u.ad+' '+u.soyad)}</td><td>${esc(u.tel)}</td><td>${esc(u.dt||'')}</td><td>${new Date(u.kt).toLocaleDateString('tr-TR')}</td><td>${esc(u.ip||'-')}</td><td>${u.n}</td></tr>`).join('')||'<tr><td colspan="6">Henüz üye yok.</td></tr>'}</table></div><p class="cn">En yeni 200 üye gösterilir.</p>`}
function aay(){const c=AD.cfg;return `<h3>Ayarlar</h3><form onsubmit="svc(event)"><label>Sipariş telefon numarası</label><input name="ph" value="${esc(c.phone)}" required><label>Yönetici giriş numarası</label><input name="at" value="${esc(c.at||'')}" required><label>Yeni yönetici şifresi (en az 8 karakter; boş bırakırsan değişmez)</label><input name="pw" type="password" autocapitalize="off" minlength="8"><label>Adres (sitede görünür)</label><input name="ad" maxlength="200" value="${esc(c.addr)}"><label>Çalışma saatleri</label><input name="hr" maxlength="60" value="${esc(c.hours)}" placeholder="Örn. 10:00 – 23:00"><label>Minimum sipariş tutarı (₺)</label><input name="mn" type="number" min="0" value="${c.min}"><button class="btn">Kaydet</button></form><h3>Kuponlar</h3>${c.cps.map(x=>`<div class="ln"><span><b>${esc(x.c)}</b> · %${x.p}</span><button class="chip" data-c="${esc(x.c)}" onclick="dcp(this.dataset.c)">Sil</button></div>`).join('')||'<p>Kupon yok.</p>'}<form onsubmit="addc(event)" class="cpn"><input name="c" placeholder="Kod" maxlength="20" required><input name="p" type="number" min="1" max="90" placeholder="% indirim" required><button class="btn">Ekle</button></form>`}
async function svc(e){e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),s={phone:f.ph,at:f.at,addr:f.ad,hours:f.hr,min:+f.mn||0};if(f.pw)s.pw=f.pw.trim();
  if(await adminDo('admin_settings',{s},'Ayarlar kaydedildi','ayar',false)!==false){await loadPublic(true).catch(()=>{});hdr()}}
function addc(e){e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),c=f.c.trim().toUpperCase(),p=+f.p;if(!c||!(p>0&&p<=90)){toast('Kod ve %1-90 arası oran gir');return}
  adminDo('admin_settings',{s:{cps:[...AD.cfg.cps.filter(x=>x.c!=c),{c,p}]}},'Kupon eklendi','ayar')}
const dcp=c=>adminDo('admin_settings',{s:{cps:AD.cfg.cps.filter(x=>x.c!=c)}},'Kupon silindi','ayar');
function beep(){try{const a=new AudioContext(),o=a.createOscillator();o.connect(a.destination);o.frequency.value=880;o.start();o.stop(a.currentTime+.25)}catch(e){}toast('Yeni sipariş geldi')}
/* Yönetici açıkken 60 sn'de bir çok küçük kontrol; değişiklik varsa tam veriyi çeker. */
setInterval(async()=>{if(!ATOK||!AVIEW||document.hidden||!AD)return;
  try{const p=await API('admin_ping',{p_tok:ATOK});if(p.n!==AD.st.orders||p.p!==AD.st.pending){const old=AD.st.orders;await admLoad();if(AD.st.orders>old)beep();if(AVIEW)adm()}}catch(e){if(e.message==='OTURUM')fail(e)}},60000);

addEventListener('storage',ev=>{if(ev.key=='sk_cart'){loadCart();hdr()}if(ev.key=='sk_s'){loadMe();hdr()}});

/* ---------- Başlat ---------- */
(async()=>{
  hdr();
  const first=!L('sk_pub',null);
  if(first)$('#app').innerHTML='<p style="padding:2rem;text-align:center">Menü yükleniyor…</p>';
  try{await loadPublic()}
  catch(e){$('#app').innerHTML=`<div style="padding:2rem;text-align:center"><h2>Menü şu an yüklenemedi</h2><p>${esc(e.message)}</p><p>Sipariş için arayabilirsin: <a class="tl" href="tel:${esc(CFG.phone)}"><b>${fmt(CFG.phone)}</b></a></p><button class="btn" onclick="location.reload()">Tekrar dene</button></div>`;hdr();return}
  purge();shop();
  if(!ss.g('v')){ss.s('v',1);API('hit').catch(()=>{})}
  /* Önbellek eskiyse arka planda tazele (ekran bozulmadan) */
  const c=L('sk_pub',null);if(c&&Date.now()-c.t>=PUB_TTL){loadPublic(true).then(()=>{if(!AVIEW&&!$('#dg').classList.contains('on')){purge();shop()}}).catch(()=>{})}
})();
