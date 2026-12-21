import test from 'node:test';
import assert from 'node:assert/strict';
import {getToggle,flipToggle,applyModNumbers,setTicketLimit,render,isCfgId,view,modalFor} from '../src/server-settings.js';
const g=()=>({config:{},protection:{}});
test('V31 : interrupteurs cohérents avec les anciennes commandes',()=>{
 const s=g();
 assert.equal(getToggle(s,'economie'),true);assert.equal(flipToggle(s,'economie'),false);
 assert.equal(s.modules.economie,false);assert.equal(s.features.economy,false);
 assert.equal(flipToggle(s,'jeux'),false);assert.equal(s.features.games,false);
 assert.equal(flipToggle(s,'antinuke'),true);assert.deepEqual(s.protection.antinuke.whitelist,[]);
 assert.equal(flipToggle(s,'raidauto'),true);assert.equal(s.protection.raidAuto.joins,8);
 assert.equal(flipToggle(s,'weekly'),false);assert.equal(s.config.weeklyReportOff,true);
 assert.equal(flipToggle(s,'casino'),false);assert.equal(s.config.casinoOff,true);
 assert.equal(flipToggle(s,'automod'),true);assert.equal(s.config.autoModEnabled,true);
 assert.equal(flipToggle(s,'invites'),true);assert.equal(s.protection.blockInvites,true);
});
test('V31 : seuils bornés et valeurs vides ignorées',()=>{
 const s=g();const out=applyModNumbers(s,{mentions:'999',jours:'',seuil:'1',arrivees:'abc',secondes:'30'});
 assert.equal(s.protection.maxMentions,50);assert.equal(s.protection.minAccountDays,undefined);
 assert.equal(s.protection.antinuke.threshold,2);assert.equal(s.protection.raidAuto.seconds,30);assert.equal(out.length,3);
});
test('V31 : limite de tickets entre 1 et 5',()=>{const s=g();assert.equal(setTicketLimit(s,-1),1);for(let k=0;k<9;k++)setTicketLimit(s,1);assert.equal(s.config.ticketLimit,5);});
test('V31 : rendu du message et identifiants',()=>{assert.equal(render('Salut {user} sur {server}','Test','42'),'Salut <@42> sur Test');assert.ok(isCfgId('ngcfg:page:tickets'));assert.ok(!isCfgId('ng:tools'));});
test('V31 : chaque page respecte 5 rangées et 5 boutons',()=>{
 for(const p of ['accueil','bienvenue','moderation','tickets','economie']){const v=view(null,g(),p);const rows=v.components.map(r=>r.toJSON?r.toJSON():r);assert.ok(rows.length<=5,p);for(const r of rows)assert.ok((r.components||[]).length<=5,p);}
 for(const m of ['welcome','goodbye','mod','casino'])assert.ok(modalFor(m,g()),m);
});
