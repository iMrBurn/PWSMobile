const KEY = "pwsmobile_save_v1";
const defaults = {promotion:{name:"Pro Wrestling Society",abbr:"PWS",owner:"Player",balance:10000000,reputation:50},wrestlers:[],shows:[],matches:[]};
let state = load();
function load(){try{return {...structuredClone(defaults),...JSON.parse(localStorage.getItem(KEY)||"{}")}}catch{return structuredClone(defaults)}}
function save(){localStorage.setItem(KEY,JSON.stringify(state));render();document.getElementById("saveState").textContent="ACTIVE"}
function euro(cents){return (cents/100).toLocaleString("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:0})}
function go(tab){document.querySelectorAll(".screen").forEach(s=>s.classList.toggle("active",s.id===tab));document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));}
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.tab)));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.go)));
document.getElementById("settingsBtn").onclick=()=>document.getElementById("settingsDialog").showModal();

function render(){
 document.getElementById("promotionTitle").textContent=state.promotion.name;
 document.getElementById("wrestlerCount").textContent=state.wrestlers.length;
 document.getElementById("showCount").textContent=state.shows.length;
 document.getElementById("balance").textContent=euro(state.promotion.balance);
 document.getElementById("reputation").textContent=state.promotion.reputation;
 renderRoster();renderShows();renderFighterSelects();renderFederation();
 const upcoming=state.shows.filter(s=>new Date(s.date)>=new Date()).sort((a,b)=>new Date(a.date)-new Date(b.date))[0];
 document.getElementById("nextShow").textContent=upcoming?`${upcoming.name} · ${new Date(upcoming.date).toLocaleString("fr-FR")} · ${upcoming.venue||"Lieu à définir"}`:"Aucun show programmé. Prépare ton premier événement.";
}
function renderRoster(){
 const q=(document.getElementById("rosterSearch").value||"").toLowerCase();
 const list=document.getElementById("rosterList");list.innerHTML="";
 const rows=state.wrestlers.filter(w=>w.ringName.toLowerCase().includes(q)||w.realName.toLowerCase().includes(q));
 if(!rows.length){list.innerHTML='<div class="empty-card">Aucun catcheur ici. Ajoute ton premier talent pour commencer ton roster.</div>';return}
 rows.forEach(w=>{const overall=Math.round((w.inRing+w.psychology+w.charisma+w.mic+w.stamina)/5);
 const el=document.createElement("article");el.className="wrestler-card";
 el.innerHTML=`<div class="avatar">${escapeHTML(w.ringName.slice(0,1).toUpperCase())}</div><div class="card-main"><strong>${escapeHTML(w.ringName)}</strong><small>${escapeHTML(w.alignment)} · ${escapeHTML(w.style)} · ${w.age} ans</small></div><div class="rating">${overall}<small>OVR</small></div><button class="icon-btn delete-w" aria-label="Supprimer">×</button>`;
 el.querySelector(".delete-w").onclick=()=>{if(confirm(`Supprimer ${w.ringName} du roster ?`)){state.wrestlers=state.wrestlers.filter(x=>x.id!==w.id);save()}};
 list.appendChild(el);
 });
}
function renderShows(){
 const list=document.getElementById("showList");list.innerHTML="";
 if(!state.shows.length){list.innerHTML='<div class="empty-card">Aucun show programmé. Crée un événement pour commencer à construire ton calendrier.</div>';return}
 [...state.shows].sort((a,b)=>new Date(a.date)-new Date(b.date)).forEach(s=>{
 const el=document.createElement("article");el.className="show-card";
 el.innerHTML=`<div class="avatar">▣</div><div class="card-main"><strong>${escapeHTML(s.name)}</strong><small>${new Date(s.date).toLocaleString("fr-FR")} · ${escapeHTML(s.venue||"Lieu à définir")}</small></div><button class="icon-btn delete-s" aria-label="Supprimer">×</button>`;
 el.querySelector(".delete-s").onclick=()=>{state.shows=state.shows.filter(x=>x.id!==s.id);save()};list.appendChild(el);
 });
}
function renderFighterSelects(){
 ["fighterA","fighterB"].forEach(id=>{const sel=document.getElementById(id);const old=sel.value;sel.innerHTML="";
 state.wrestlers.forEach(w=>{const o=document.createElement("option");o.value=w.id;o.textContent=w.ringName;sel.appendChild(o)});if([...sel.options].some(o=>o.value===old))sel.value=old;});
}
function renderFederation(){
 fedName.value=state.promotion.name;fedAbbr.value=state.promotion.abbr;fedOwner.value=state.promotion.owner;fedBalance.value=(state.promotion.balance/100).toFixed(2);
}
document.getElementById("rosterSearch").addEventListener("input",renderRoster);
document.getElementById("addWrestlerBtn").onclick=()=>document.getElementById("wrestlerDialog").showModal();
document.querySelectorAll('input[type="range"]').forEach(r=>r.addEventListener("input",()=>document.querySelector(`[data-out="${r.name}"]`).textContent=r.value));
document.getElementById("wrestlerForm").addEventListener("submit",e=>{
 e.preventDefault();const f=new FormData(e.target);const ringName=(f.get("ringName")||"").trim();if(!ringName)return;
 state.wrestlers.push({id:crypto.randomUUID(),ringName,realName:(f.get("realName")||"").trim(),age:+f.get("age"),alignment:f.get("alignment"),style:f.get("style"),inRing:+f.get("inRing"),psychology:+f.get("psychology"),charisma:+f.get("charisma"),mic:+f.get("mic"),stamina:+f.get("stamina"),popularity:20,morale:75});
 e.target.reset();e.target.querySelectorAll('input[type="range"]').forEach(r=>{r.value=50;document.querySelector(`[data-out="${r.name}"]`).textContent="50"});document.getElementById("wrestlerDialog").close();save();
});
document.getElementById("addShowBtn").onclick=()=>{const d=new Date(Date.now()+86400000);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());document.querySelector('#showForm [name="date"]').value=d.toISOString().slice(0,16);document.getElementById("showDialog").showModal()};
document.getElementById("showForm").addEventListener("submit",e=>{
 e.preventDefault();const f=new FormData(e.target);state.shows.push({id:crypto.randomUUID(),name:f.get("name").trim(),venue:f.get("venue").trim(),date:f.get("date"),status:"Programmé"});document.getElementById("showDialog").close();save();
});
document.getElementById("saveFedBtn").onclick=()=>{
 state.promotion.name=fedName.value.trim()||"Ma fédération";state.promotion.abbr=fedAbbr.value.trim()||"PWS";state.promotion.owner=fedOwner.value.trim()||"Player";state.promotion.balance=Math.max(0,Math.round(Number(fedBalance.value||0)*100));save();alert("Fédération enregistrée.");
};
document.getElementById("simulateBtn").onclick=()=>{
 const a=state.wrestlers.find(w=>w.id===fighterA.value),b=state.wrestlers.find(w=>w.id===fighterB.value),out=document.getElementById("matchResult");
 if(state.wrestlers.length<2||!a||!b||a.id===b.id){out.classList.remove("hidden");out.innerHTML="<h3>Deux catcheurs différents sont nécessaires</h3><p>Ajoute au moins deux talents à ton roster et sélectionne-les.</p>";return}
 const duration=+matchDuration.value;
 const score=w=>w.inRing*.28+w.psychology*.22+w.stamina*.14+w.charisma*.14+w.mic*.08+w.popularity*.14+(Math.random()*24-12);
 const sa=score(a),sb=score(b),winner=sa>=sb?a:b,loser=winner.id===a.id?b:a;
 const margin=Math.abs(sa-sb);const rating=Math.min(5,Math.max(1,2.4+(a.psychology+b.psychology+a.inRing+b.inRing)/200+Math.random()*.7));
 const moments=margin<5?"Un combat très disputé, avec plusieurs retournements de situation.":`${winner.ringName} prend progressivement l'avantage et contrôle la fin du combat.`;
 const finish=["une prise de finition","un tombé après une contre-attaque","une soumission","un enchaînement spectaculaire"][Math.floor(Math.random()*4)];
 out.classList.remove("hidden");out.innerHTML=`<div class="eyebrow">RÉSULTAT DU MATCH · ${duration} MIN</div><h3>Vainqueur : ${escapeHTML(winner.ringName)}</h3><p>${escapeHTML(moments)} ${escapeHTML(winner.ringName)} l'emporte grâce à ${finish} sur ${escapeHTML(loser.ringName)}.</p><p><strong>Note simulée :</strong> ${rating.toFixed(1)}/5</p><p class="muted">Résultat de démonstration : le moteur complet de match n'est pas encore implémenté.</p>`;
 state.matches.unshift({id:crypto.randomUUID(),winner:winner.id,loser:loser.id,date:new Date().toISOString(),rating});save();
};
document.getElementById("exportBtn").onclick=()=>{
 const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="PWSMobile-sauvegarde.json";a.click();URL.revokeObjectURL(url);
};
document.getElementById("importFile").onchange=async e=>{
 const file=e.target.files[0];if(!file)return;try{const incoming=JSON.parse(await file.text());if(!incoming.promotion||!Array.isArray(incoming.wrestlers)||!Array.isArray(incoming.shows))throw Error("Format invalide");state={...structuredClone(defaults),...incoming};save();alert("Sauvegarde importée.");}catch{alert("Impossible de lire cette sauvegarde.");}e.target.value="";
};
document.getElementById("resetBtn").onclick=()=>{if(confirm("Effacer toutes les données locales de PWS Mobile ? Cette action est irréversible.")){state=structuredClone(defaults);save();}};
function escapeHTML(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
render();
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./sw.js").catch(()=>{});
