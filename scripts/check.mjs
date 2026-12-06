import {readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
for(const dir of ['src','scripts','tests']) for(const f of readdirSync(dir)) if(/\.(js|mjs)$/.test(f)) execFileSync(process.execPath,['--check',`${dir}/${f}`],{stdio:'inherit'});
console.log('Syntaxe OK');
