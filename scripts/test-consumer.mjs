// Make a disposable consumer repository. Never read or edit the application's checkout.
import {execFileSync} from 'node:child_process';
import {writeFileSync,mkdtempSync,appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

export function consumer() {
  const cwd=mkdtempSync(join(tmpdir(),'example-inventory-'));
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
  const body=JSON.stringify({schemaVersion:1, revision:1, deployments:[
    {service:'api',host:'north',version:'1.0',requirements:[],connections:[]},
    {service:'site',host:'north',version:'1.0',requirements:[],
      connections:[{target:'example/shop:north:api',protocol:'https'}]}
  ]});
  git('init','--quiet');
  const path=join(cwd,'infra-map.yaml');
  writeFileSync(path,body);
  git('add','infra-map.yaml');
  git('-c','user.name=Sample','-c','user.email=test@example.invalid',
    '-c','commit.gpgsign=false','commit','--quiet','-m','Initial test');
  const sha=git('rev-parse','HEAD');
  writeFileSync(path,'Uncommitted content must be ignored.');
  return {cwd,sha,body};
}

if (import.meta.main) {
  const {cwd,sha,body}=consumer();
  appendFileSync(process.env.GITHUB_OUTPUT,'document='+body+'\nsha='+sha+'\n');
}
