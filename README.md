# Cash Drawer Shift Proof

Audit a register shift before signing off a close. Compare physical denomination counts against cash-only sales, refunds, floats, payouts and safe drops. Then check whether the next custodian received exactly the same denominations, even when a different mix adds up to the same total.

## Run

```sh
node audit.mjs demo.json  # exits 1 because the evening shift has findings
node --test              # Node.js 20+, no dependencies
```

The synthetic morning shift reconciles at 3900 minor units. The evening shift opens with the same total but a different denomination mix, includes one refund with no reference and a replayed float slip, and closes 200 minor units short. The JSON report separates count, custody, evidence and amount findings so a reviewer can request the right evidence.

## Input and interpretation

- Provide positive denominations once (in minor units, such as cents) and shifts in the recorded handover order. Each shift has a unique `id`, a drawer ID, and a positive `sequence` that increments by one for that drawer. Different drawers may interleave.
- `opening` and `closing` map denomination strings to nonnegative integer piece counts. Missing denominations count as zero. Use `openedBy` and `closedBy` for the count signers, and `handedFrom` for the previous closer on a consecutive shift. Any cash change at handover must be recorded as a movement, not silently absorbed into the next opening count.
- Each entry has an ID unique within its drawer, increasing event sequence within the shift, positive integer minor-unit amount, and a receipt/slip `reference`. Use cash portions only, not card transactions. `sale` and `paid-in` add cash; `refund`, `paid-out` and `drop` remove it. Duplicates are flagged and excluded after the first occurrence. Missing references flag the movement for review but do not erase the recorded amount.
- Variance is counted closing cash minus expected closing cash. Money totals are returned as decimal strings so even large sums remain exact. Exit 0 means no findings, 1 means review needed, and 2 means invalid input or another execution error.

The tool runs offline, changes no inputs, and cannot authenticate signatures or references. A flagged discrepancy is a prompt to review the shift, not proof of misconduct. Use a separate file per currency; no currency conversions are made.
