import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const kinds = new Map([['sale',1n],['refund',-1n],['paid-in',1n],['paid-out',-1n],['drop',-1n]]);
const requireIt = (ok, message) => { if (!ok) throw new TypeError(message); };
const nonempty = v => typeof v==='string' && v.trim().length>0;
const positive = v => Number.isSafeInteger(v) && v>0;
function total(count,name,denoms) {
  requireIt(count && typeof count==='object' && !Array.isArray(count),name+' must be a denomination-count object');
  let sum=0n;
  for (const [key,qty] of Object.entries(count)) {
    requireIt(denoms.has(key) && Number.isSafeInteger(qty) && qty>=0,name+' has invalid denomination/count');
    sum+=BigInt(key)*BigInt(qty);
  }
  return sum;
}
export function audit(data) {
  requireIt(data && Array.isArray(data.denominations) && data.denominations.length && data.denominations.every(positive),'invalid denominations');
  const denoms=new Set(data.denominations.map(String));
  requireIt(denoms.size===data.denominations.length,'duplicate denominations');
  requireIt(Array.isArray(data.shifts) && data.shifts.length,'shifts must be nonempty');
  const latest=new Map(), ids=new Set(), transactions=new Set();
  return data.shifts.map(s=>{
    requireIt(s && nonempty(s.id) && nonempty(s.drawer) && positive(s.sequence) && Array.isArray(s.entries),'invalid shift');
    requireIt(!ids.has(s.id),'duplicate shift ID: '+s.id);
    ids.add(s.id);
    const opening=total(s.opening,'opening',denoms), closing=total(s.closing,'closing',denoms);
    const flags=[];
    const previous=latest.get(s.drawer);
    if (previous) {
      if (s.sequence!==previous.sequence+1) flags.push({code:'shift-sequence-gap-or-reversal',previous:previous.id});
      if (s.sequence===previous.sequence+1) {
        const changed=[...denoms].filter(d=>(s.opening[d]??0)!==(previous.count[d]??0));
        if(changed.length) flags.push({code:'handover-count-mismatch',previous:previous.id,denominations:changed});
        if(!nonempty(previous.closedBy) || previous.closedBy!==s.handedFrom)
          flags.push({code:'handover-custody-mismatch',previous:previous.id});
      }
    }
    if (!previous || s.sequence>previous.sequence) latest.set(s.drawer,{sequence:s.sequence,id:s.id,count:s.closing,closedBy:s.closedBy});
    if(!nonempty(s.openedBy) || !nonempty(s.closedBy)) flags.push({code:'missing-count-signer'});
    let expected=opening, priorSeq=0;
    const subtotals=Object.fromEntries([...kinds.keys()].map(k=>[k,0n]));
    for (const e of s.entries) {
      requireIt(e && nonempty(e.id) && kinds.has(e.kind) && positive(e.amount) && positive(e.sequence),'invalid cash entry in '+s.id);
      if (e.sequence<=priorSeq) flags.push({code:'entry-sequence-reversal',entry:e.id});
      priorSeq=Math.max(priorSeq,e.sequence);
      const key=JSON.stringify([s.drawer,e.id]);
      if (transactions.has(key)) {
        flags.push({code:'duplicate-entry-excluded',entry:e.id});
        continue;
      }
      transactions.add(key);
      if (!nonempty(e.reference)) flags.push({code:'missing-entry-evidence',entry:e.id});
      const signed=kinds.get(e.kind)*BigInt(e.amount);
      expected+=signed;
      subtotals[e.kind]+=signed;
    }
    const variance=closing-expected;
    if (variance!==0n) flags.push({code:variance<0n?'short':'over'});
    return {id:s.id,drawer:s.drawer,opening:String(opening),expected:String(expected),closing:String(closing),variance:String(variance),movements:Object.fromEntries(Object.entries(subtotals).map(([k,v])=>[k,String(v)])),flags};
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    requireIt(process.argv.length===3,'usage: node audit.mjs shift-records.json');
    const report=audit(JSON.parse(readFileSync(process.argv[2],'utf8')));
    console.log(JSON.stringify(report,null,2));
    if (report.some(s=>s.flags.length)) process.exitCode=1;
  } catch (err) {
    console.error(err.message);
    process.exitCode=2;
  }
}
