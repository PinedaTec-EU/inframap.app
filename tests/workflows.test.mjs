import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {parse} from 'yaml';

const directory=new URL('../.github/workflows/',import.meta.url);
const workflow=name=>parse(readFileSync(new URL(name,directory),'utf8'));
const checks=workflow('checks.yml');
const image=workflow('image.yml');
const readOnly={contents:'read'};

test('only upstream maintainer pushes and manual main releases reach the runners',()=>{
  assert.deepEqual(readdirSync(directory).filter(name=>/\.ya?ml$/i.test(name)).sort(),
    ['checks.yml','image.yml']);
  assert.deepEqual(checks.on,{push:{branches:['**']}});
  assert.equal(image.on,'workflow_dispatch');
  for(const [file,name,conditions] of [
    [checks,'verify',["github.event_name == 'push'",'!github.event.deleted']],
    [image,'release',["github.event_name == 'workflow_dispatch'","github.ref == 'refs/heads/main'"]]
  ]){
    assert.deepEqual(Object.keys(file.jobs),[name]);
    const job=file.jobs[name];
    assert.deepEqual(job['runs-on'],['self-hosted','pinedatec','Linux','X64']);
    // Require every guard as a conjunction, including the identity that requests a rerun.
    assert.deepEqual(job.if.split(/\s*&&\s*/),[
      "github.repository_id == '1519425826'",
      "github.actor_id == '8026507'",
      'github.triggering_actor == github.actor',
      ...conditions
    ]);
  }
});

test('verification stays read-only and actions run from pinned sources',()=>{
  for(const file of [checks,image]){
    assert.deepEqual(file.permissions,readOnly);
    for(const job of Object.values(file.jobs)){
      const [checkout]=job.steps;
      assert.match(checkout.uses,/^actions\/checkout@[a-f0-9]{40}$/);
      assert.deepEqual(checkout.with,{'persist-credentials':false});
      for(const {uses} of job.steps){
        if(uses && uses!=='./')assert.match(uses,/^actions\/[\w-]+@[a-f0-9]{40}$/);
      }
    }
  }
  assert.deepEqual(checks.jobs.verify.permissions??checks.permissions,readOnly);
  assert.deepEqual(image.jobs.release.permissions,{...readOnly,packages:'write'});
  const consumer=checks.jobs.verify.steps.find(step=>step.uses==='./');
  assert.equal(consumer.with['validate-only'],'true');
  assert.ok(!('token' in consumer.with));
  const browser=checks.jobs.verify.steps.find(step=>step.id==='browser');
  const {devDependencies}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url)));
  assert.ok(browser.run.includes('mcr.microsoft.com/playwright:v'+devDependencies.playwright+'-noble@sha256:'));
  assert.match(browser.run,/@sha256:[a-f0-9]{64}\s/);
});
