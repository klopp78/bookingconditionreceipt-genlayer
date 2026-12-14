// Read-only: no key, signer, wallet connection or transaction submission.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createClient,abi} from 'genlayer-js';
import {studionet,studioDevnet} from 'genlayer-js/chains';
import {TransactionHashVariant} from 'genlayer-js/types';
const root=new URL('../',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('deployments/manifest.json',root)));
const selected=manifest.chain_id===61997?studioDevnet:studionet;
assert.equal(selected.id,manifest.chain_id);
const client=createClient({chain:{...selected,rpcUrls:{default:{http:[manifest.rpc]}}}});
const normalize=s=>s.replace(/\r\n/g,'\n').trimEnd();
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):typeof v==='bigint'?Number(v):v;
const canon=v=>JSON.stringify(sorted(v)).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const pause=()=>new Promise(r=>setTimeout(r,2500));
async function read(name,id){await pause();return JSON.parse(await client.readContract({address:manifest.address,functionName:name,args:[id],transactionHashVariant:TransactionHashVariant.LATEST_FINAL}));}
const local=normalize(await readFile(new URL('contracts/booking_condition_receipt.py',root),'utf8'));
assert.equal(normalize(await client.getContractCode(manifest.address)),local,'Deployed source mismatch');
const booking=await read('get_booking',manifest.booking_id);
assert.equal(booking.id,'bkg_'+sha(canon(booking.config)));
assert.equal(booking.config_hash,sha(canon(booking.config)));
assert.equal(booking.config.contract,manifest.address.toLowerCase());
assert.equal(booking.config.chain_id,manifest.chain_id);
assert.equal(booking.baseline.sha256,sha(booking.baseline.body));
assert.equal(booking.consent.config_hash,booking.config_hash);
assert.equal(booking.consent.by,booking.config.counterparty);
assert.equal(booking.evidence.length,2);
assert.deepEqual(new Set(booking.evidence.map(e=>e.by)),new Set([booking.config.owner,booking.config.counterparty]));
for(const e of booking.evidence)assert.equal(e.sha256,sha(e.snapshot.body));
const receipts=[];
for(const id of booking.receipt_ids){
  const r=await read('get_receipt',id);
  assert.equal(id,'bcr_'+sha(canon(r)));
  assert.equal(r.context.booking_id,booking.id);
  assert.deepEqual(r.context.config,booking.config);
  assert.deepEqual(r.context.baseline,booking.baseline);
  assert.equal(r.context.round,receipts.length+1);
  assert.equal(r.context.previous_receipt,receipts.length?booking.receipt_ids[receipts.length-1]:'');
  assert.equal(r.assessment.context_hash,sha(canon(r.context)));
  assert.equal(r.assessment.findings.length,booking.config.terms.conditions.length);
  for(let i=0;i<r.assessment.sources.length;i++){
    const s=r.assessment.sources[i];
    assert.equal(s.state,'verified');
    assert.equal(s.sha256,sha(s.body));
    assert.equal(s.sha256,r.context.exhibits[i].sha256);
  }
  for(const [i,f] of r.assessment.findings.entries()){
    assert.equal(f.id,booking.config.terms.conditions[i].id);
    if(f.status==='unverifiable'){assert.equal(f.source,-1);assert.equal(f.quote,'');}
    else assert.ok(r.assessment.sources[f.source].body.includes(f.quote));
  }
  const fs=r.assessment.findings;
  const expected=fs.some((f,i)=>f.status==='violated'&&booking.config.terms.conditions[i].kind==='hard')?'hard_condition_failed':fs.some(f=>f.status==='unverifiable')?'inconclusive':fs.some(f=>f.status==='violated')?'soft_deviations':'meets_conditions';
  assert.equal(r.assessment.outcome,expected);
  receipts.push(r);
}
assert.equal(receipts.length,2);
assert.equal(receipts[0].assessment.outcome,'meets_conditions');
assert.equal(receipts[1].assessment.outcome,'hard_condition_failed');
assert.equal(booking.challenge.receipt_id,booking.receipt_ids[0]);
assert.equal(booking.state,'finalized');
assert.ok(booking.closed_at>=booking.challenge_until);
const transactions=[];
assert.equal(manifest.transactions.length,9,'Expected nine successful deployment/workflow transactions');
assert.equal(new Set(manifest.transactions.map(t=>t.hash)).size,9,'Duplicate workflow transaction');
for(const entry of manifest.transactions){
  await pause();
  const tx=await client.waitForTransactionReceipt({hash:entry.hash,waitUntil:'finalized',fullTransaction:true,retries:4,interval:5000});
  assert.equal(tx.statusName,'FINALIZED');
  assert.equal(tx.lifecycle.state,'finalized');
  assert.equal(tx.lifecycle.outcome,'accepted');
  assert.equal(tx.txExecutionResultName,'FINISHED_WITH_RETURN');
  assert.equal(tx.execution_mode,'NORMAL');
  assert.equal(tx.leader_only,false);
  assert.equal(BigInt(tx.fees.userValue),0n);
  if(entry.method!=='deploy'){
    assert.equal(tx.to_address.toLowerCase(),manifest.address.toLowerCase());
    assert.equal(tx.from_address.toLowerCase(),entry.sender.toLowerCase());
    const calldata=abi.calldata.decode(Uint8Array.from(tx.data.calldata.raw));
    assert.equal(calldata.get(''),entry.method);
    assert.equal(canon(calldata.get('args')),canon(entry.args));
    const leaders=tx.consensus_data.leader_receipt.filter(r=>r.mode==='leader'&&(!tx.last_leader||r.node_config.address.toLowerCase()===tx.last_leader.toLowerCase()));
    assert.equal(leaders.length,1);
    assert.equal(leaders[0].execution_result,'SUCCESS');
    assert.equal(leaders[0].result.status,'return');
    assert.equal(abi.calldata.decode(Uint8Array.from(leaders[0].result.payload.raw)),entry.returned_id);
  }
  transactions.push({hash:entry.hash,method:entry.method,sender:tx.from_address,fees:tx.fees,status:tx.statusName,execution:tx.txExecutionResultName});
}
const spent=[...transactions,...(manifest.rejected_transactions||[])].reduce((n,t)=>n+BigInt(t.fees.consumed.executionConsumed)+BigInt(t.fees.consumed.messageFeesConsumed),0n);
assert.ok(spent<=10000000000000000n,'Actual test fees exceed authorized 0.01 GEN');
const proof={checked_at:new Date().toISOString(),...manifest,workflow_verified:true,source_matched:true,source_sha256:sha(local),source_normalization:'CRLF to LF, trimEnd',actual_test_fee_wei:spent.toString(),booking,receipts,transactions,limitation:'Synthetic consenting test wallets and public fictional fixtures. Not real hotel identity, occupancy, truth, refund, payment or organic usage.'};
await writeFile(new URL('deployments/live-proof.json',root),JSON.stringify(proof,(_,v)=>typeof v==='bigint'?v.toString():v,2)+'\n');
console.log('Verified deployed source, bilateral consent, exact commitments, challenge history and finalized workflow.');
