const test=require('node:test');
const assert=require('node:assert/strict');
const {snapshot,report}=require('./benchmark');
const baseline=require('./baselines.json')['1.70.0'];

test('reference matches keep established comparisons across both input formats',()=>{
  const {checks,scores}=report(snapshot());
  assert.equal(scores.length,40);
  assert.equal(checks.length,15);
  assert.deepEqual(checks.filter(c=>!c.current),[]);
});

test('distinguish current gaps, improvements and new regressions',()=>{
  const copy=structuredClone(baseline);
  const match=copy['9157081621-od'];
  const check=label=>report(copy).checks.find(c=>c.label===label).status;
  assert.equal(check('Viper above Alchemist'),'open');
  match.rows.find(r=>r[0]==='viper')[3]=85;
  assert.equal(check('Viper above Alchemist'),'improved');
  match.rows.find(r=>r[0]==='dazzle')[3]=96;
  assert.equal(check('Dazzle below Viper'),'regression');
});

test('reject changed evidence and keep missing phases distinct from zero',()=>{
  const copy=structuredClone(baseline);
  const sample=copy['9158433684'];
  const luna=sample.rows.find(r=>r[0]==='luna');
  luna[4]=0;
  assert.doesNotThrow(()=>report(copy));
  luna[4]=null;
  assert.throws(()=>report(copy),/Missing evidence/);
  sample.hash='changed';
  assert.throws(()=>report(copy),/drift/);
});
