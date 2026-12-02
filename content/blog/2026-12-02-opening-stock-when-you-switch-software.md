---
title: Opening stock: how to start on new software in the middle of a year
description: You do not need 1 April and you do not need to import three years of transactions. How to set an opening count that is actually true, what to do about goods in transit, and why your CA's closing stock will not match.
published: 2026-12-02
tags: inventory, stock, migration, how-to
---

Two beliefs keep distributors on software they have outgrown.

The first is that you have to switch on 1 April. The second is that switching means bringing years of history across, and that if the history does not come, the new system is somehow incomplete.

Both are wrong, and the second one is actively harmful. Here is what a mid-year start actually involves.

## Why you should not import transactions

Every migration guide offers to bring your old invoices across. Resist it.

**It restates stock that has already moved.** Importing two years of purchases and sales means replaying every movement to arrive back at today's count. Any gap in the export, any bill that was adjusted outside the system, any return handled on paper, and the replay lands somewhere other than the rack.

**It double counts GST you have already filed.** Those returns are filed. Loading the same invoices into a second system that also prepares returns creates a set of working papers nobody should ever submit, sitting next to the ones you did.

**It imports every error the old system had.** Including the eleven pieces that have been [wrong since 2024](/blog/why-your-stock-figure-is-wrong) and that nobody has ever been able to explain.

Your old software stays the record of what it recorded. That is its job now, and it is a perfectly good one. Keep it readable, keep the backups, and stop writing to it.

What comes across is masters and balances: the item list, who you buy from, who you sell to, what is owed in each direction, and what is on the shelf. Nothing else.

## Pick a date and make it a real one

Choose the date you stop billing on the old system and start billing on the new one. Not a date in the past, not a date you intend to reach.

The practical choice for most distributors is **the first of next month**. GST is monthly, so a month boundary means one system produced the whole of one return period and the other produces the next. Your accountant gets two clean months instead of one confusing one.

A mid-month switch works, it just means that month's GSTR-1 comes out of two places and has to be stitched. If you have a reason to move on the 14th, move on the 14th. Do not wait for April.

Then hold the line. The single thing that wrecks a migration is billing on both systems "for a few weeks, just to be safe". You end up with two sets of stock, both wrong, and no way to decide which is the truth.

## Count, do not carry

Here is the part most people skip, and it is the one that decides whether the new figures are worth anything.

Do not take the closing stock figure from the old system and load it in as your opening stock. Count the godown.

The old figure is a number that has been accumulating errors for however many years the system has been running. If you carry it across, you have spent a weekend migrating to inherit the exact problem you were hoping to leave behind, and you have now certified it as your opening position.

A count also gives you something you will never get as cheaply again: **a known starting point**. Every difference you find from that day on happened after the switch, which means it has a cause you can still find. That is worth a Sunday.

If the godown is genuinely too large to count in one go, count your top lines by value and movement, carry the rest from the old system, and mark which is which. Count the remainder over the following six weeks by [rotation](/blog/stock-count-without-shutting-the-godown). Partial truth, honestly labelled, beats a single number nobody trusts.

## Getting the numbers in

For the item list, export from the old software as CSV or copy straight out of Excel, keeping the header row. Names of columns do not matter. `Item Description`, `Bal. Qty`, `Closing Qty`, `Std. Rate`, `Op. Bal` are all read for what they are, and anything that cannot be worked out is offered to you as a dropdown so you can say which column is which, or mark it **Do not import**.

Three things worth knowing before you press anything:

- **You see what will happen before it happens.** How many rows are new, how many update something already there, which ones need a look. Nothing is written at that stage.
- **An import can be undone.** Wrong export, one button, back where you were, except anything already billed against, which is left alone deliberately.
- **Columns you have no field for are not thrown away.** A rack code, a bin number, an old party code: they are kept on the record and are searchable, so "where does this sit in the godown" still has an answer after you move.

Run it three times, once each for products, suppliers and retailers. One kind at a time is slower to read about and much easier to fix.

## Three things to decide about cost

An opening count needs a cost per unit, and this is where opening stock quietly becomes a margin problem.

**Use landed cost, not the printed rate.** What you actually paid after trade discount and scheme units, which for a line running 10+1 is noticeably below the rate on the bill. If you load the printed rate as your opening cost, every sale out of opening stock reports a [margin that is too good](/blog/weighted-average-cost-for-distributors) until that stock runs out.

**Expect your average to be approximate on day one.** A weighted average cost is only as good as the purchases behind it, and on day one there are none. It becomes accurate as real bills are approved, usually within a month for fast lines and a quarter for slow ones.

**Do not try to reconstruct old cost.** Pricing a slow-moving line at what you paid for it in 2023 is a research project with no payoff. Use the most recent purchase rate you can find and let it correct itself.

## Goods in transit on switchover day

On the day you count, some stock is in neither place. Decide each case before you start, not during the argument afterwards.

| Situation | Where it belongs |
|---|---|
| Purchase arrived, not yet checked in | Count it, and enter the bill on the new system |
| Purchase billed by the supplier, not arrived | Do not count it. Enter the bill when it lands |
| Loaded on a van, not yet billed | Count it. The bill goes out on the new system |
| Billed and delivered, payment pending | Not stock. It is a receivable, and it comes across as a balance |
| Returned by a retailer, no credit note | Count it, and raise the credit note on the old system before you close it |

The last row is the one that bites. Goods back in the godown with no document behind them belong to nobody, and the longer the gap, the less chance anybody remembers whose they were.

## Your CA's closing stock will not match, and that is fine

At the year end your accountant will produce a closing stock figure for the balance sheet. It will not equal the number on your stock screen, and both of you will be correct.

The valuation is done on different bases and at different moments. Your software is valuing what is on the rack today at a moving average cost. The books are valuing at a cut-off date, possibly at cost or net realisable value whichever is lower, possibly with provisions for dead and expired stock that your stock screen knows nothing about.

What matters is not that they agree to the rupee. It is that the **quantities** reconcile, and that the differences in value are explainable in a sentence each. If your accountant has to make a ₹4 lakh adjustment he cannot describe, the problem is not the software.

## The honest shape of a switchover

For a distributor with three to six hundred SKUs, one godown, and no appetite for a project:

1. Pick the first of next month.
2. Export masters from the old system this week. Import, check the dry run, write it.
3. Count the godown on the Sunday before. Set the counts from the sheet.
4. Bill on the new system from the 1st. Do not bill on both.
5. Approve every purchase the day it arrives for the first month, so the count never gets a chance to drift while you are still learning where the buttons are.
6. Spot check thirty lines after two weeks. If they match, you are migrated.

From then on it is the ordinary [bill in, bill out, count follows](/blog/inventory-management-without-accounting) loop, and the only discipline that matters is step 5.

That is a weekend and a fortnight of discipline, not a quarter of consultancy.

The import, the dry run and the undo are all on the free plan at [dhela.in](https://dhela.in), and so is everything stock related, so you can do step 2 and step 3 before deciding whether you want to do step 4 at all.
