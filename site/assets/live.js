// Compteur en direct : chiffres réels fournis par le bot.
fetch('/api/stats').then(r=>r.ok?r.json():null).then(d=>{
 if(!d||!d.servers)return;
 const f=n=>Number(n).toLocaleString('fr-BE');
 document.getElementById('live-servers').textContent=f(d.servers);
 document.getElementById('live-members').textContent=f(d.members);
 document.getElementById('live').hidden=false;
}).catch(()=>{});
