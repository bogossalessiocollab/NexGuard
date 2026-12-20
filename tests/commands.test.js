import test from 'node:test';
import assert from 'node:assert/strict';
const mods={commands:'commandJSON',v21:'v21JSON','security-v30':'securityJSON','staff-plus':'staffPlusJSON','staff-suite':'staffJSON','tickets-v3':'ticketV3JSON',v4:'v4JSON',release:'releaseJSON','update-announcements':'updateAnnouncementJSON',automod:'automodJSON',administration:'administrationJSON',v9:'v9JSON','server-generator':'serverGeneratorJSON','reaction-roles':'reactionRolesJSON',v10:'v10JSON',bump:'bumpJSON',health:'healthJSON','control-center':'controlJSON',onboarding:'onboardingJSON',extra:'extraJSON'};
async function all(){const out=[];for(const [f,e] of Object.entries(mods)){const m=await import(`../src/${f}.js`);out.push(...m[e]);}return out;}
test('au plus 100 commandes principales, toutes publiées',async()=>{assert.ok((await all()).length<=100);});
test('aucun nom de commande dupliqué',async()=>{const n=(await all()).map(c=>c.name);assert.deepEqual(n.filter((x,i)=>n.indexOf(x)!==i),[]);});
test('limites Discord : 25 options/sous-commandes, noms et descriptions',async()=>{
 const walk=(o,path)=>{assert.ok((o.options||[]).length<=25,path+' : plus de 25 options');assert.ok(o.name.length<=32&&/^[-_\p{L}\p{N}]+$/u.test(o.name),path+' : nom invalide');if(o.description!==undefined)assert.ok(o.description.length>=1&&o.description.length<=100,path+' : description invalide');for(const x of o.options||[])walk(x,path+' '+x.name);};
 for(const c of await all())walk(c,'/'+c.name);});
test('/outils regroupe les 12 anciennes commandes non publiées',async()=>{const {extraJSON,OUTILS_SUBCOMMANDS}=await import('../src/extra.js');const o=extraJSON.find(c=>c.name==='outils');assert.deepEqual(o.options.map(x=>x.name),OUTILS_SUBCOMMANDS);for(const n of OUTILS_SUBCOMMANDS)assert.ok(!extraJSON.some(c=>c.name===n));});
