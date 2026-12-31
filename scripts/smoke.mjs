import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {makeVerifier} from '../server/session.mjs';
import assert from 'node:assert/strict';

const out=process.env.EVIDENCE_DIR;
const dir=mkdtempSync(join(tmpdir(),'map-preview-'));
const password=randomBytes(32).toString('hex');
const browser=await chromium.launch();
const viewport={width:1440,height:960};
const failures=[];
try {
  writeFileSync(join(dir,'hash'),await makeVerifier(password));
  writeFileSync(join(dir,'demo'),execFileSync(process.execPath,['scripts/demo-inventory.mjs']));
  for(const sample of [false,true]){
    const port=sample?'4187':'4186';
    const origin='http://127.0.0.1:'+port;
    mkdirSync(join(dir,port),{recursive:true});
    const server=spawn(process.execPath,['server/drafts.mjs'],{stdio:['ignore','ignore','inherit'],env:{
      PORTAL_DRAFT_HOST:'127.0.0.1',PORTAL_DRAFT_PORT:port,PORTAL_ORIGIN:origin,
      PORTAL_SUPERADMIN_USERNAME:'operator',PORTAL_PASSWORD_HASH_FILE:join(dir,'hash'),
      PORTAL_STATIC_ROOT:resolve('dist/client'),PORTAL_DRAFT_FILE:join(dir,port,'drafts'),
      ...(sample?{PORTAL_INVENTORY_FILE:join(dir,'demo')}:{})
    }});
    const page=await browser.newPage({viewport});
    page.setDefaultTimeout(10000);
    page.on('pageerror',error=>failures.push(error.message));
    page.on('response',res=>{if(res.status()>=400 && res.status()!==401) failures.push(res.url());});
    async function capture(screen,state){
      if(!out) return;
      mkdirSync(out,{recursive:true});
      await page.evaluate(()=>document.fonts.ready);
      const captured_at=new Date().toISOString();
      await page.screenshot({path:join(out,screen+'.png'),animations:'disabled'});
      writeFileSync(join(out,screen+'.json'),JSON.stringify({
        captured_at,route:page.url().split('#')[0],screen,browser_name:'Chromium',browser_version:browser.version(),
        viewport_css:page.viewportSize(),capture_mode:'viewport',state,data_provenance:'synthetic'
      },null,2));
    }
    try {
      for(let i=0;i<80;i++){
        if((await fetch(origin+'/healthz').catch(()=>null))?.ok)break;
        await delay(100);
      }
      assert.equal(server.exitCode,null);
      await page.goto(origin);
      await page.getByLabel('Usuario').fill('operator');
      await page.getByLabel('Contraseña').fill(password);
      await page.getByRole('button',{name:'Iniciar sesión'}).click();
      await page.getByText('Mapa de servicios',{exact:true}).waitFor();
      await page.getByText(sample?'5 hosts':'0 hosts',{exact:true}).waitFor();
      await capture(sample?'board':'empty',sample?'Sample services grouped by host':'Empty installation');
      if(sample){
        await page.getByRole('link',{name:'Grafo'}).click();
        await page.locator('.tree-title strong').filter({hasText:'Catálogo'}).first().click();
        await page.locator('.react-flow__node').first().waitFor();
        await page.waitForFunction(()=>document.querySelectorAll('.react-flow__edge').length>0);
        await page.waitForTimeout(500);
        await capture('graph','Sample application and dependencies');
      }
    } finally {
      await page.close();
      if(server.exitCode===null){server.kill();await once(server,'exit');}
    }
  }
  assert.deepEqual(failures,[]);
  console.log('Verified empty installation, demo board and linked graph.');
} finally {
  await browser.close();
  rmSync(dir,{recursive:true,force:true});
}
