---
title: How to count a godown without shutting it for a day
description: Annual stock counts fail for the same reasons every year. Here is the cycle-count method distributors actually sustain, how to write the count sheet, and what to do with the differences you find.
published: 2026-12-02
tags: inventory, stock, godown, how-to
---

Ask a distributor when he last counted his stock properly and you get one of two answers. Either "at the year end, for the CA" or "we are due one."

Both answers mean the same thing: the number in the software has not been checked against the rack in months, and nobody knows by how much it is out.

The usual plan is to fix this with one big count. Shut the godown on a Sunday, put six people on it, finish by evening. It almost never works, and it fails in a predictable way.

## Why the one-day count fails

**It is too big to finish, so it gets rushed.** By four in the afternoon somebody is writing down "approx 200" for a pallet nobody wants to break open.

**Goods keep moving.** Unless you genuinely stop everything, a van loads out at eleven and those cartons get counted in the morning and billed in the afternoon. Now your count is wrong and you cannot tell where.

**One mistake poisons the whole thing.** You find a difference of 140 pieces across 400 SKUs. You cannot explain any single one of them, so you adjust everything to match and learn nothing about why.

**And it only happens once a year.** Eleven months later you are back where you started.

The alternative is not more effort. It is less effort, spread out.

## Count a rack a day instead

Cycle counting means counting a small slice of the godown often enough that the count is never badly out, and small enough that one person can do it before the first van arrives.

A workable shape for a distributor with three to six hundred SKUs:

| What | How often | How long |
|---|---|---|
| Your fastest 20 or 30 lines | Every week | 20 minutes |
| One rack or one aisle in rotation | Daily | 15 minutes |
| Anything the system says is zero or negative | Weekly | 10 minutes |
| Everything else | Once a quarter, by rotation | Nothing extra |

The last row is the trick. If you count one aisle a day, five days a week, a godown of twelve aisles is fully counted every two and a half weeks without a single Sunday given up.

Count your fast movers more often than your slow ones. A line that goes out forty times a month has forty chances to go wrong. A line that moves twice a year has two.

## Count the zeroes

This is the cheapest ten minutes in the week and almost nobody does it.

Filter your stock list to what the software says is zero or below, and go and look at those racks. Two things come out of it:

- **Stock you have and did not know you had.** Usually a purchase bill that was uploaded and never approved, so the goods arrived and the count never went up. You have been telling retailers you are out of something that is sitting there.
- **Stock you have already oversold.** A negative count means a sales bill went out before the purchase behind it was entered. Find the purchase bill, approve it, and the number corrects itself.

On Dhela this is the **Out of stock** tile on the [Stock screen](/blog/inventory-management-without-accounting). Press it and the list narrows to exactly those lines. The **Running low** tile does the same job for whatever threshold you set in **Low below**.

## Write the count sheet properly

A count sheet with the system quantity printed next to the item is not a count sheet. It is a form for confirming what the software already thinks, and that is what people do with it, especially at five in the evening.

Two rules:

**Count blind where you can.** The sheet should carry the item name, the code, the unit and an empty box. The person counting writes what is on the rack, not what reconciles. Fill in the system figure afterwards, away from the rack.

**Do not let the person who bills be the person who counts.** Not because anyone is dishonest, but because the same person makes the same mistake twice. A second pair of eyes finds the SKU that was entered against the wrong product.

On Dhela, **Print count sheet** on the Stock screen prints whatever list is on the screen, with an empty **Counted** column. It respects the filter and the search, so "print just this rack" means searching the rack code first and then printing. The current count does print next to the item, which is honest about the trade: it makes the sheet faster to walk and slightly easier to fudge. If you want it genuinely blind, fold the column over or print the sheet with a search that gives you names only.

## What to do with a difference

You will find differences. The question is what you do with them, and there are only three honest answers.

**Explain it.** A difference of exactly one case, or exactly the quantity on a recent bill, usually has a cause you can name: a bill not approved, a line not linked to a product, a sample given away, a scheme unit nobody wrote down. Fix the cause and the count fixes itself. These are worth chasing because they repeat.

**Write it off.** Breakage, leakage, pilferage, a damaged carton nobody reported. Adjust the count to the rack and move on. The number is the number.

**Leave it and recount.** If the difference is large and you cannot explain it, do not adjust. Count it again tomorrow, with someone else. Half the big differences are counting errors, and an adjustment made in a hurry destroys the evidence you needed.

What you must not do is adjust everything to match without looking. A stock figure you have overwritten twice is no longer telling you anything.

## The part people get wrong: goods in transit

At the moment you count, some of your stock is neither on the rack nor sold.

- Cartons loaded on a van but not yet billed.
- A purchase that has arrived in the yard but not been checked in.
- Goods returned by a retailer, sitting by the door, with no credit note raised.
- Material out with a transporter on a stock transfer.

Each one shows up as a difference and none of them is a real difference. Before you count, decide where the line is, mark it on the sheet, and keep the three piles separate physically. Half an hour of taping a sign to a pallet saves an argument the next morning.

## How often is enough

The test is not how often you count. It is whether you can answer this question without hesitating: **when did someone last physically look at this item, and what did they find?**

If the answer for your top fifty lines is "within the last fortnight", your count is trustworthy enough to promise stock to a retailer on. If it is "March", you are quoting from memory and your software is agreeing with you politely.

Counting is also the only way the rest of the numbers mean anything. [Dead stock](/blog/dead-stock-how-to-find-it) reports, [weighted average cost](/blog/weighted-average-cost-for-distributors), the value sitting in your godown: all of them are built on the count. An uncounted stock figure makes every report downstream of it confident and wrong.

If you want a screen that gives you the zeroes, the low lines and a printable count sheet without building a spreadsheet for it, [Dhela](https://dhela.in) does that on the free plan. If you have that already, use it. The method matters more than the tool.
