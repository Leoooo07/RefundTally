# RefundTally

[**Try the live example**](https://hemantlabs.github.io/RefundTally/RefundTally.html) · [Test results](https://github.com/hemantlabs/RefundTally/actions/workflows/check.yml)

Compare two ₹640 credits against one claim. Check the reference before linking either.

![Sample view of RefundTally](./preview.jpg)

**Did a promised refund actually reach your account?** Compare expected refunds with linked credits, track partial returns and reversals, and prepare a follow-up note for the amount still missing.

[**Download RefundTally.html**](https://github.com/hemantlabs/RefundTally/releases/latest/download/RefundTally.html) · [Release notes](https://github.com/hemantlabs/RefundTally/releases/latest) · [Source ZIP](https://github.com/hemantlabs/RefundTally/archive/refs/heads/main.zip) · [Give feedback](https://github.com/hemantlabs/RefundTally/issues/new?template=feedback.yml)

## Two ways to refund ₹850

[Open the split-credit investigation](https://hemantlabs.github.io/RefundTally/RefundTally.html#split-demo). Clay Studio has four unlinked credits. Both ₹250.25 + ₹599.75 and ₹400 + ₹450 cover the same ₹850 claim. Which references belong together?

Open any outstanding claim to check pairs from the same merchant on or after the claim date. The tool counts all two-credit combinations in integer paise and displays up to five. Pairs can overlap. Nothing is linked automatically, and three-way splits require manual review.

## Try the example

1. Open the downloaded HTML file in a desktop browser. The July example has **₹3,690** outstanding, including **₹2,200** past due. The ₹3,480 of unlinked credits is separate.
2. Under **Unlinked credits**, two ₹640 entries compete for the same Sage Books claim. Neither reduces the amount owed.
3. For the fictional Orbit Air example, assume you have checked that credit C-6 belongs to R-101. Choose **Verify link** and confirm. The remaining amount falls to **₹1,490**, and nothing is overdue.
4. Open **View** for an unpaid claim to inspect the linked movements or save a follow-up draft. Nothing is sent automatically.

Before matching a credit, use [StatementCheck](https://github.com/hemantlabs/StatementCheck) to check the bank file for balance gaps or repeated references. A repeated reference alone does not prove a duplicate refund. [Explore all six tools](https://hemantlabs.github.io/hemantlabs/) · [GitHub profile](https://github.com/hemantlabs).

## Track a return

Choose **Start fresh**, set **Review through** and add a claim. Add each credit as a separate movement. Link it to a claim only after checking the original reference. To correct an association, open the claim and edit the linked credit. A reversed credit should be recorded as a positive `reversal` tied to the same claim.

```csv
type,id,merchant,date,amount,due,claim_id
claim,R-101,Orbit Air,2026-07-02,5200,2026-07-12,
credit,C-1,Orbit Air,2026-07-05,3000,,R-101
reversal,V-1,Orbit Air,2026-07-06,100,,R-101
credit,C-2,Orbit Air,2026-07-19,2300,,
```

- IDs are unique across all rows, ignoring case. Use a consistent merchant. A claim needs a promised date in `due`. A credit can remain unlinked. A reversal requires a claim ID. Dates after the review cutoff are rejected, except future due dates.
- A suggestion requires matching merchant, a date on or after the claim, and the exact open amount. Only a mutually unique suggestion gets the quick link action. Use **Review** to link smaller split credits manually. An explicit `claim_id` in your file counts as your confirmation.
- Net credits equal linked credits less reversals. A reversal cannot exceed linked credits to date. Credits precede same-day reversals. Excess stays on its own claim. A claim becomes overdue the day after the promised date. Partial and overdue filters can overlap.
- **Export review CSV** includes all claims and unlinked credits regardless of the filter. It lists up to 20 candidate IDs per row. The JSON plan keeps every movement. Use separate entries with unique IDs if a verified bank credit must be allocated across multiple claims. Never import both the original and its allocations.

## Record a reversed refund

When a bank takes back all or part of a linked credit, keep the original entry. Open **View → Add reversal** on the claim. The action is available while the claim has positive net credits, even if it is fully covered. Check the merchant and claim, enter a new ID, the actual reversal date and the positive amount taken back, then choose **Save entry**.

Try it on a fresh copy of the example. Open **Meadow Store** (`R-102`), choose **Add reversal** and enter `V-1` for ₹100.25 on 20 July 2026. The two original credits total ₹1,249.50. Net credits fall to ₹1,149.25 and **₹100.25 becomes overdue**. The follow-up draft and review CSV show the reopened balance.

## Bring bank credits from StatementCheck

Select the relevant records in [StatementCheck](https://github.com/hemantlabs/StatementCheck), review its flags and export the view. In RefundTally start a plan with a cutoff covering the entries. Choose **Import → StatementCheck · append credits**.

Only positive credits enter the review queue. A credit could be unrelated to a refund. The description becomes the merchant name, which you can edit after verification. The generated ID uses date and source record number. Reimporting identical IDs fails.

**Check overlapping statements.** The same ₹410 credit might be record 7 in a monthly file and record 2 in a weekly file. Before appending, RefundTally separates two kinds of evidence.

| Warning | What matched | Example |
| --- | --- | --- |
| Possible duplicate | Date, amount and merchant, against your plan or earlier in the file | `Refund` twice on 6 June for ₹410 |
| Same date and amount, different name | Date and amount only, against credits already in your plan | `UPI REV MAPLE STORE`, earlier `Refund` |

Cancel to compare the bank references, or continue if the credits are distinct. Nothing is removed or linked automatically. Different names inside one file are treated as separate bank rows. References are not stored in the plan, and a bank that changes the date between exports can still hide an overlap.

## Files and privacy

The app works offline without an account, installation or bank connection. Choose **Save plan** for a local JSON copy. Use **Import** to restore it. A standard RefundTally CSV replaces entries and keeps the current settings. Close or reload the tab to discard unsaved changes. Local files are unencrypted. Keep exports and financial data private.

Use a UTF-8 comma-separated file with headers, up to 5 MB and 2,000 total entries. Use YYYY-MM-DD or DD/MM/YYYY dates and positive INR amounts up to ₹100 crore with at most two decimals. Quote amounts with commas. Use single-line names up to 120 characters. Calculations use integer paise. Check results against your source records.

## Development

Run `node --test test.cjs` with Node.js 24 or newer in the extracted folder. There are no packages to install. [Contribution guide](./CONTRIBUTING.md) · [MIT license](./LICENSE)

The CSV, INR and calendar helpers are adapted from [StatementCheck](https://github.com/hemantlabs/StatementCheck). Development and testing included AI assistance. All examples are fictional.
