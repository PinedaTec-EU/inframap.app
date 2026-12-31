import test from 'node:test';
import assert from 'node:assert/strict';
import {accessSync} from 'node:fs';
import {catalog,results} from '../src/imageCatalog.js';

test('previews exist, accented search and category filters combine',()=>{
  for(const item of catalog) accessSync(new URL('../public'+item.src,import.meta.url));
  assert.equal(results(catalog,'portatil','Equipos',0).images[0].id,'portatil');
  assert.equal(results(catalog,'wifi','Red',0).images[0].id,'router');
  assert.equal(results(catalog,'wifi','Equipos',0).total,0);
});
test('a thousand choices remain ten per page',()=>{
  const items=Array.from({length:1000},(_,id)=>({...catalog[0],id}));
  const last=results(items,'','',99);
  assert.equal(last.total,1000);
  assert.deepEqual(last.images,items.slice(990));
});

test('mini PCs and Macs can be found by brand and device family',()=>{
  const ids=query=>results(catalog,query,'Equipos',0).images.map(item=>item.id).sort();
  for(const query of ['GMKtec','minipc','mini pc','minipcs']) {
    assert.deepEqual(ids(query),['gmktec-negro','gmktec-plata']);
  }
  assert.deepEqual(ids('mac'),['mac-mini','mac-studio']);
  assert.equal(results(catalog,'switch','',0).total,0);
});
