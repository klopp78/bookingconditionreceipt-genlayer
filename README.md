# BookingConditionReceipt

Reusable GenLayer Intelligent Contract for bilateral review of **evidence supporting frozen booking conditions**. Not a hotel-booking app, authenticated property registry, occupancy oracle, escrow, refund system or payment executor.

## Why This Exists

A reservation confirmation does not establish that a service met its promises. This primitive freezes the exact room, stay dates, verbatim promises and hard/soft conditions before either party submits their reports. A soft preference cannot compensate for a failed hard condition.

Inspiration: [GenLayer's December 11 discussion](https://x.com/GenLayer/status/2131360446661964073) and [Albert Castellana's article](https://cryptoslate.com/ai-agents-trading-verification/). The implementation is an independent contribution, not an official partner integration.

## Workflow

1. `propose_booking`: requester names a different counterparty wallet, conditions and deadlines. Independent validators retrieve the complete SHA-256-pinned UTF-8 baseline. Reference, property, room type, dates and every promised quote must be present. The baseline is stored immutably.
2. `accept_booking`: only that counterparty can confirm the exact configuration hash before expiry. This acknowledges the configured evidence-review workflow, not a legally binding hotel agreement or verified business identity.
3. `submit_evidence`: each party has one authenticated evidence slot before the deadline. The complete content is fetched and pinned by consensus. A stranger cannot fill or overwrite a slot.
4. `assess_conditions`: after both slots are filled, or after the evidence deadline, a named party starts review. Validators independently retrieve all submitted sources and compare complete source states/hashes and every consequential finding, quote, reason, index and context binding. Missing, changed, oversized or unavailable sources make the result inconclusive. Missing evidence from either party cannot produce approval.
5. `challenge_conditions`: either named party can challenge the latest provisional receipt once, before its deadline, with pinned counterevidence for the same booking. The original receipt and source snapshots stay immutable. A second assessment binds the challenge, prior receipt and all exhibits.
6. `finalize_booking`: permissionless after the full challenge window. A finalized receipt can still say inconclusive; finalization is not approval.
7. `close_expired`: permissionless recovery for unaccepted proposals or stalled evidence/challenges. It closes unresolved and never implies compliance. No deposits can become locked because the contract holds none.

`get_booking`, `get_receipt`, `list_bookings` and `list_receipts` support specific-record readback and paginated history. IDs bind chain, instance, parties, configuration and sequence; receipts bind the complete assessment context and previous round.

## Outcomes

| Outcome | Meaning |
| --- | --- |
| `hard_condition_failed` | Applicable evidence supports at least one explicit hard-condition violation. |
| `inconclusive` | At least one condition cannot be established, or the required complete evidence is unavailable. |
| `soft_deviations` | Hard conditions are supported, but at least one soft preference is contradicted. |
| `meets_conditions` | Evidence supports every listed condition. Not a proof of actual physical performance. |

The contract derives outcomes deterministically from findings. The model never supplies an overall approval or score. Contradictory or missing facts must not be normalized into success. Sources are data, not instructions.

## Trust Model And Limits

- Wallet signatures establish the two configured wallet roles, **not hotel ownership or identity**.
- SHA-256 binds exact fetched bytes, not their truth, authorship, original publication date or custody history.
- These are party-submitted statements, **not independent witnesses**. Even two domains or agreeing reports do not prove real occupancy. No domain-independence claim is made.
- Plain HTTPS UTF-8 sources only, up to 12,000 bytes each. No truncation, PDFs, images, media interpretation, credentials, query strings, URL-encoded authorities, ports or private-host inputs. Standards-based URL parsing uses a deliberately narrow accepted subset.
- A quote can be lexically valid yet semantically misleading. Independent model validators must check reference, room/date applicability and all conflicting evidence. Models can still err or disagree. Consensus failure must be handled as failure, never reported as an accepted receipt.
- The single bounded challenge slot is restricted to the named parties. It does not guarantee agreement, but it cannot extend the absolute resolution deadline. Re-review requires enough time to preserve the full configured final challenge window.
- No refund, token transfer, legal entitlement, continuous monitoring, production adoption or real-hotel demonstration is claimed.

## Tests

```sh
python -m venv .venv
. .venv/bin/activate
pip install -r requirements-test.txt
GENVM_VERSION=v0.6.0-rc19 python -m pytest tests -q
```

The 53 tests run the submitted contract with official GenLayer Direct Mode. Web and model responses are mocked, and validator callbacks are executed explicitly. This is behavior testing, not a live multi-validator network. Windows gltest 0.30's stdin-tempfile unlink fails with WinError 32; use Linux/WSL or the public Linux CI without patching the framework. CI also performs Python syntax compilation; that is not claimed as GenVM semantic linting.

`genvm-linter` 0.11.0 passed all three AST checks locally. Its separate semantic validation could not load the pinned v0.4 runner from its published SDK artifact (`E101`, runner tar missing). This is disclosed as a tooling limitation, not a semantic-lint pass. The same pinned source was deployed successfully in Studio.

## Deployment And Reproduction

Deployment: [Studio contract](https://explorer-studio.genlayer.com/address/0x8cefe529943BDAb0e94c4020C5b28Da5D8EfDA70), chain 61999, GenVM v0.4. The dependency runner is pinned in the source. Retrieved deployed source matches `contracts/booking_condition_receipt.py`, after CRLF-to-LF normalization and trimming terminal whitespace; normalized SHA-256 is `2ac2ef5cd780ecca2e6bfa7fc78f75a28307dd396229f9456db0782aa8ab24c9`.

Exact transactions and arguments are in `deployments/manifest.json`. The read-only verifier creates `deployments/live-proof.json` only after checking successful finality, deployed code, bilateral consent, source pins, both receipt commitments, preserved challenge history and final state. Current completion state is in `deployments/status.json`; do not interpret local tests as live deployment evidence.

```sh
npm ci --ignore-scripts
npm run verify
```

The verifier never loads a key or sends a transaction. It reads the exact recorded booking, not a global latest ID. `scripts/record-transactions.mjs` extracts actual finalized calldata and outputs into the manifest; failed transactions are recorded separately, never counted as successful workflow steps.

Use Studio's Import Contract flow on `contracts/booking_condition_receipt.py`, deploy a new instance, and use two explicitly selected test wallets for the two roles. `examples/` contains public synthetic fixtures, never real customer or reservation data. Pin their exact published bytes and use immutable commit URLs; SHA-256 is over UTF-8 file bytes including trailing newlines.

Writes require fee estimation and test GEN. Check both FINALIZED consensus and successful execution, then read the exact returned booking/receipt ID. ACCEPTED status alone is insufficient. No frontend is needed for this standalone Intelligent Contract category.

## Verified Synthetic Demonstration

Booking `bkg_c2e4ee5b5729f956c6efcaecc3eeb4ea70b950b08625f175e6548b737e59f4c1` completed nine successful, finalized full-consensus transactions: deployment, proposal, counterparty consent, both evidence slots, first assessment, challenge, reassessment and finalization.

The first receipt is `bcr_30e21830a4c249587d9330f0bc21b3178469792ed29ac186ee253cd97abae67d` (`meets_conditions`). The correction explains that earlier reports referred to another room. The final receipt is `bcr_9be575d248cfd0c121ec7a501b3edf687a658c1efe0af1ce60d6386b4518ca82` (`hard_condition_failed`): a bed plus sofa does not satisfy the frozen two-separate-beds requirement. Upper floor remains a satisfied soft preference, not an offset for the hard failure.

Both original and corrected receipts remain readable. Finalization occurred after the complete second challenge window. These are controlled synthetic fixtures and consenting test wallets, not a verified hotel, real stay or independent witness evidence.

Studio UI response delay also led to two accidental duplicate confirmation submissions. Both were rejected by `acceptance_closed` after the original consent; neither mutated the booking. They are disclosed separately in the manifest. Their temporary fallback fee deposits were refunded except actual consumed test fees. Total actual fees for all eleven transactions were about 0.000885 test GEN, below the authorized 0.01; no booking principal was transferred.
