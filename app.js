const $ = s => document.querySelector(s);
let authMode = "login", currentServers = [], currentServerId = null, config = null;
const show = id => { ["auth-view","app-view","create-view","detail-view"].forEach(x => $("#"+x).classList.toggle("hidden",x!==id)); };
async function api(url, options={}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2800)}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function bytes(n){if(!n)return "0 MB";return n>=1024**3?(n/1024**3).toFixed(2)+" GB":(n/1024**2).toFixed(1)+" MB"}
function setAuthMode(mode){
  authMode=mode;document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===mode));
  $("#auth-title").textContent=mode==="login"?"Welcome back":"Create your account";
  $("#auth-sub").textContent=mode==="login"?"Login to manage your servers.":"One account for your Minecraft servers.";
  $("#auth-submit").textContent=mode==="login"?"Login to panel":"Create account";
  $("#auth-message").textContent="";
}
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>setAuthMode(b.dataset.tab));
$("#auth-form").onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.target);$("#auth-message").textContent="Please wait…";
  try{const d=await api("/api/"+authMode,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(f))});$("#welcome-user").textContent=d.username;await enterApp()}
  catch(err){$("#auth-message").textContent=err.message}
};
async function enterApp(){show("app-view");$("#logout").classList.remove("hidden");await loadServers()}
$("#logout").onclick=async()=>{await api("/api/logout",{method:"POST"});$("#logout").classList.add("hidden");$("#welcome-user").textContent="Guest";show("auth-view")};
async function loadServers(){
  currentServers=await api("/api/servers");$("#stat-total").textContent=currentServers.length;$("#stat-online").textContent=currentServers.filter(s=>s.status==="online").length;
  $("#empty-state").classList.toggle("hidden",currentServers.length!==0);
  $("#server-list").innerHTML=currentServers.map(s=>`<article class="server-card"><div class="server-top"><h3>${esc(s.name)}</h3><span class="tag">${esc(s.edition)}</span></div><div class="server-meta"><span class="status ${s.status==="online"?"":"offline"}">● ${esc(s.status)}</span><br>${esc(s.software)} · ${esc(s.version)}<br>${esc(s.hostname)}:${s.port}<br>Storage: ${bytes(s.usedBytes)} / 20 GB</div><div class="server-actions"><button data-action="start" data-id="${s.id}">▶ Start</button><button data-action="stop" data-id="${s.id}">■ Stop</button><button data-open="${s.id}">Manage →</button></div></article>`).join("");
  $("#server-list").querySelectorAll("[data-action]").forEach(b=>b.onclick=()=>serverAction(b.dataset.id,b.dataset.action));
  $("#server-list").querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>openServer(b.dataset.open));
}
async function serverAction(id,action){try{const d=await api(`/api/servers/${id}/action`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action})});toast(d.message);await loadServers()}catch(e){toast(e.message)}}
function openCreate(){show("create-view");$("#create-message").textContent=""}
$("#new-server").onclick=openCreate;$("#empty-create").onclick=openCreate;$("#back-home").onclick=()=>show("app-view");
$("#nav-home").onclick=()=>{show("app-view");loadServers()};$("#nav-servers").onclick=()=>{show("app-view");loadServers()};
$("#create-form").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const body=Object.fromEntries(f);try{const s=await api("/api/servers",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});e.target.reset();toast("Server created.");await loadServers();await openServer(s.id)}catch(err){$("#create-message").textContent=err.message}};
async function openServer(id){
  currentServerId=id;const s=await api(`/api/servers/${id}`);const files=await api(`/api/servers/${id}/files`);show("detail-view");
  $("#detail-content").innerHTML=`<div class="eyebrow">SERVER MANAGEMENT</div><h2>${esc(s.name)}</h2><p class="muted">${esc(s.software)} · ${esc(s.version)} · <span class="status ${s.status==="online"?"":"offline"}">${esc(s.status)}</span></p>
  <div class="detail-card"><div class="detail-grid">
  <div class="detail-item"><small>SERVER ADDRESS</small><b>${esc(s.hostname)}</b></div><div class="detail-item"><small>PORT</small><b>${s.port}</b></div>
  <div class="detail-item"><small>EDITION</small><b>${esc(s.edition)}</b></div><div class="detail-item"><small>STORAGE USED</small><b>${bytes(s.usedBytes)} / 20 GB</b></div></div>
  <div class="detail-actions"><button class="primary" id="d-start">▶ Start</button><button class="ghost" id="d-stop">■ Stop</button><button class="ghost" id="d-restart">↻ Restart</button><button class="ghost" id="edit-address">Edit address</button></div>
  <p class="muted">The displayed address is a reserved panel label until DNS and a game server node are configured.</p></div>
  <div class="detail-card"><h3>File manager · Import file</h3><p class="muted">Upload supported server files. Files are stored privately in this panel's upload area.</p><form id="upload-form"><input type="file" name="file" accept=".jar,.zip,.mcpack,.mcaddon,.json,.yml,.yaml,.properties,.txt" required><button class="primary">Upload file</button></form><div id="file-list">${files.map(fileRow).join("")||'<p class="muted">No files uploaded.</p>'}</div></div>
  <div class="detail-actions"><button class="ghost" id="delete-server">Delete server</button></div>`;
  ["start","stop","restart"].forEach(a=>$("#d-"+a).onclick=async()=>{try{const d=await api(`/api/servers/${id}/action`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:a})});toast(d.message);openServer(id)}catch(e){toast(e.message)}});
  $("#edit-address").onclick=()=>toast("Custom DNS editing requires a domain/DNS provider connection.");
  $("#upload-form").onsubmit=async ev=>{ev.preventDefault();try{const fd=new FormData(ev.target);const d=await api(`/api/servers/${id}/files`,{method:"POST",body:fd});toast(d.message);openServer(id)}catch(e){toast(e.message)}};
  $("#file-list").querySelectorAll("[data-delete-file]").forEach(b=>b.onclick=async()=>{try{await api(`/api/servers/${id}/files/${b.dataset.deleteFile}`,{method:"DELETE"});openServer(id)}catch(e){toast(e.message)}});
  $("#delete-server").onclick=async()=>{if(confirm("Delete this server and its uploaded files?")){await api(`/api/servers/${id}`,{method:"DELETE"});toast("Server deleted.");show("app-view");loadServers()}};
}
function fileRow(f){return `<div class="file-row"><span>▧ ${esc(f.original_name)} · ${bytes(f.size_bytes)}</span><button data-delete-file="${f.id}">Delete</button></div>`}
$("#detail-back").onclick=()=>{show("app-view");loadServers()};
(async()=>{
  try{config=await api("/api/config");$("#version-select").innerHTML=config.versions.map(v=>`<option>${esc(v)}</option>`).join("");const me=await api("/api/me");if(me.loggedIn){$("#welcome-user").textContent=me.username;await enterApp()}}
  catch(e){$("#auth-message").textContent="Could not connect to the backend. Start the server and refresh."}
})();