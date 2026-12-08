import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {audit} from './audit.mjs';

const demo=()=>JSON.parse(readFileSync(new URL('./demo.json',import.meta.url)));
test('clean morning includes cash sale and drop',()=>{
  const r=audit(demo())[0];
  assert.deepEqual([r.opening,r.expected,r.closing,r.variance],['3000','3900','3900','0']);
  assert.deepEqual(r.flags,[]);
});
test('equal-value handover still flags denomination changes',()=>{
  const r=audit(demo())[1];
  assert.deepEqual(r.flags[0].denominations,['100','500']);
});
test('missing receipt, out-of-order and duplicates produce separate findings',()=>{
  const r=audit(demo())[1];
  assert.deepEqual(r.flags.map(f=>f.code),['handover-count-mismatch','missing-entry-evidence','entry-sequence-reversal','duplicate-entry-excluded','short']);
  assert.equal(r.expected,'3800');
  assert.equal(r.variance,'-200');
});
test('drawer custody and chronology are independent',()=>{
  const d=demo();
  d.shifts[1].handedFrom='wrong';
  assert(audit(d)[1].flags.some(f=>f.code==='handover-custody-mismatch'));
  d.shifts[1].sequence=4;
  assert(audit(d)[1].flags.some(f=>f.code==='shift-sequence-gap-or-reversal'));
});
test('identical receipt IDs on separate drawers do not deduplicate',()=>{
  const d=demo();
  d.shifts[1].drawer='south';
  d.shifts[1].entries[0].id='t1';
  assert.equal(audit(d)[1].movements.refund,'-200');
});
test('signers are required and totals remain exact beyond safe integers',()=>{
  const d=demo();
  d.shifts[0].closedBy='';
  d.shifts[0].opening={'1000':9007199254740991};
  const r=audit(d)[0];
  assert.equal(r.opening,'9007199254740991000');
  assert(r.flags.some(f=>f.code==='missing-count-signer'));
});
test('rejects unknown denominations, fractional amounts and duplicate shifts',()=>{
  const d=demo();
  d.shifts[0].opening['10']=2;
  assert.throws(()=>audit(d),/denomination/);
  delete d.shifts[0].opening['10'];
  d.shifts[0].entries[0].amount=2.5;
  assert.throws(()=>audit(d),/cash entry/);
  d.shifts[0].entries[0].amount=2;
  d.shifts[1].id=d.shifts[0].id;
  assert.throws(()=>audit(d),/duplicate shift ID/);
});
test('CLI uses distinct exits for findings vs invalid input',()=>{
  const cwd=new URL('.',import.meta.url);
  const report=spawnSync(process.execPath,['audit.mjs','demo.json'],{cwd,encoding:'utf8'});
  assert.equal(report.status,1);
  assert.equal(JSON.parse(report.stdout).length,2);
  assert.equal(spawnSync(process.execPath,['audit.mjs'],{cwd}).status,2);
});
