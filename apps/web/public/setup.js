const $=(q,r=document)=>[...r.querySelectorAll(q)];
const store={get(){try{return JSON.parse(localStorage.getItem('nexus-setup')||'{}')}catch{return{}}},set(v){try{localStorage.setItem('nexus-setup',JSON.stringify(v))}catch{}}};
const done=store.get();
function draw(){let n=0;const all=$('.card').filter(c=>c.querySelector('input'));for(const c of all){const on=!!done[c.dataset.id];c.querySelector('input').checked=on;c.querySelector('.state').textContent=on?'Feito':'';n+=on}document.getElementById('progress').textContent=n+' de '+all.length+' etapas marcadas neste aparelho'}
$('.card input').forEach(i=>i.addEventListener('change',()=>{done[i.closest('.card').dataset.id]=i.checked;store.set(done);draw()}));
async function copy(b,text){const old=b.textContent;try{await navigator.clipboard.writeText(text);b.textContent='Copiado'}catch{b.textContent='Não foi possível copiar'}setTimeout(()=>{b.textContent=old},2000)}
$('[data-copy]').forEach(b=>b.addEventListener('click',()=>copy(b,b.dataset.copy)));
const secret={};
const pick=(abc,n)=>{let s='';while(s.length<n){for(const x of crypto.getRandomValues(new Uint8Array(64)))if(x<256-256%abc.length&&s.length<n)s+=abc[x%abc.length]}return s};
document.getElementById('make').addEventListener('click',()=>{const abc='abcdefghijkmnpqrstuvwxyz23456789';secret.INVITE_CODE=pick(abc,20);secret.ADMIN_TOKEN=pick(abc,48);secret.ADMIN_TOTP_SECRET=pick('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',32);
document.getElementById('own').hidden=false;document.getElementById('otp').href='otpauth://totp/ELONEXT%20NEXUS?secret='+secret.ADMIN_TOTP_SECRET+'&issuer=ELONEXT';document.getElementById('make').textContent='Gerar outros'});
$('[data-secret]').forEach(b=>b.addEventListener('click',()=>copy(b,secret[b.dataset.secret]||'')));
draw();
