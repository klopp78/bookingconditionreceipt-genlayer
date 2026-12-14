// Read-only network calls; regenerate the public manifest from actual calldata.
import {readFile, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createClient, abi} from 'genlayer-js';
import {studionet} from 'genlayer-js/chains';
const file = new URL('../deployments/manifest.json', import.meta.url);
const manifest = JSON.parse(await readFile(file, 'utf8'));
const client = createClient({chain: studionet});
const hashes = [...new Set([...manifest.transactions.map(t => t.hash), ...(manifest.rejected_transactions || []).map(t => t.hash), ...process.argv.slice(2)])];
const transactions = [];
const rejected = [];
const plain = v => Array.isArray(v) ? v.map(plain) : v instanceof Map ? Object.fromEntries([...v].map(([k,x])=>[k,plain(x)])) : typeof v === 'bigint' ? Number(v) : v;
for (const hash of hashes) {
  const tx = await client.waitForTransactionReceipt({hash, waitUntil:'finalized', fullTransaction:true, retries:3, interval:5000});
  assert.equal(tx.statusName, 'FINALIZED');
  assert.equal(BigInt(tx.fees.userValue), 0n);
  let entry;
  if (hash === manifest.transactions[0].hash) entry = {method:'deploy',hash};
  else {
    assert.equal(tx.to_address.toLowerCase(), manifest.address.toLowerCase());
    const data = abi.calldata.decode(Uint8Array.from(tx.data.calldata.raw));
    entry = {method:data.get(''), hash, sender:tx.from_address, args:plain(data.get('args'))};
    const leaders = tx.consensus_data.leader_receipt.filter(r=>r.mode==='leader'&&(!tx.last_leader||r.node_config.address.toLowerCase()===tx.last_leader.toLowerCase()));
    assert.equal(leaders.length,1);
    if(leaders[0].execution_result !== 'SUCCESS') {
      rejected.push({...entry, execution:leaders[0].execution_result, result:plain(leaders[0].result), fees:tx.fees});
      console.log('Rejected as expected or diagnostic:', hash, entry.method);
      continue;
    }
    entry.returned_id = abi.calldata.decode(Uint8Array.from(leaders[0].result.payload.raw));
  }
  transactions.push(entry);
  console.log('Recorded finalized success:',hash,entry.method);
}
manifest.transactions = transactions;
manifest.rejected_transactions = rejected;
delete manifest.rejected_repeats;
await writeFile(file, JSON.stringify(manifest, (_,v)=>typeof v==='bigint'?v.toString():v, 2)+'\n');
