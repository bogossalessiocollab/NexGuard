import test from 'node:test';
import assert from 'node:assert/strict';
import {commandCatalog} from '../src/catalog.js';
test('catalogue distingue les commandes et sous-commandes',()=>{const a={name:'staffplus',options:[{type:1,name:'tableau'}]},b={name:'extra'};const result=commandCatalog([a,b],[a]);assert.match(result,/PUBLIÉE PRÉVUE.*staffplus/);assert.match(result,/staffplus tableau/);assert.match(result,/NON PUBLIÉE.*extra/);});
