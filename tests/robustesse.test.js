import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
test('aucun appel isTextBased() non protégé (fetch sans id renvoie une collection)',()=>{
 for(const f of readdirSync(new URL('../src/',import.meta.url))){const s=readFileSync(new URL('../src/'+f,import.meta.url),'utf8');assert.ok(!/[a-zA-Z_$]\?\.isTextBased\(\)/.test(s),f);}
});
