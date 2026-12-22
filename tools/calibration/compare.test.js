const test=require('node:test');
const assert=require('node:assert/strict');
const {compare}=require('./compare');

test('paired comparisons require the same input and player assignment',()=>{
  const p={slot:0,hero:27,role:4,score:8,contribution:{}};
  const m={hash:'abc',id:1,source:'opendota',players:[p]};
  assert.throws(()=>compare({...m,hash:'xyz'},m),/Different inputs/);
  assert.throws(()=>compare(m,m,{...m,id:2}),/Different inputs/);
  assert.throws(()=>compare(m,m,{...m,players:[{...p,role:5}]}),/Roster changed/);
  const [row]=compare(m,m,{...m,players:[{...p,score:6}]});
  assert.equal(row.withoutAggregate,6);
  assert.equal(row.keyFollowups,undefined);
});

test('unidentified initiators are separate from verified follow-ups',()=>{
  const keyFights=[{opened:true,openerKnown:true},{opened:false,openerKnown:true},
    {opened:false,openerKnown:false}];
  const m={hash:'abc',id:2,source:'replay',players:[{slot:0,hero:27,role:4,contribution:{keyFights}}]};
  const [row]=compare(m,m);
  assert.deepEqual([row.keyOpenings,row.keyFollowups,row.keyUnknown],[1,1,1]);
});
