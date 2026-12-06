export function commandCatalog(all,published){
 const active=new Set(published.map(c=>c.name));
 return all.map(c=>`${active.has(c.name)?'[PUBLIÉE PRÉVUE]':'[NON PUBLIÉE]'} /${c.name} — ${c.description||''}\n${(c.options||[]).filter(o=>o.type===1||o.type===2).map(o=>`  /${c.name} ${o.name}${o.type===2?' '+(o.options||[]).map(x=>x.name).join(' | '):''}`).join('\n')}`).join('\n');
}
