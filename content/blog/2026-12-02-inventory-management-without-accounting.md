---
title: Inventory management without the accounting: running stock on Dhela alone
description: One distributor uses Dhela for nothing but stock. The supplier bill goes in, the sales bill goes out, the count follows on its own. Here is the whole flow, what moves a count, and the four things this will not do for you.
published: 2026-12-02
tags: inventory, stock, distribution, how-to
---

Most software sold to Indian distributors is an accounting package with stock bolted on. You buy a ledger, a CA module, TDS, a balance sheet, and somewhere inside it there is an item master.

One of our customers ignores all of that. He does not raise a single voucher in Dhela. He photographs supplier bills, raises sales bills, and reads one screen to know what is on the rack. His books stay in Tally, where his CA wants them.

That turns out to be a perfectly good way to use it, and nobody had written down how.

## Only four things move a count

This is the whole model, and it is worth knowing before anything else, because every "my stock is wrong" question comes back to one of these four.

| What you do | What happens to stock |
|---|---|
| Approve a purchase bill | Goes up by the quantity on the bill |
| Issue a sales bill | Goes down by what you billed, free units included |
| Correct a bill you already issued | Moves by the difference, up or down |
| Raise a credit note on a return | Goes back up, if the reason says the goods are sellable |

Nothing else touches it. Uploading a bill changes nothing. A sales bill sitting in draft changes nothing. The approval and the issue are the two events, and they are deliberate button presses, not side effects.

That is the point. A count you cannot explain is worse than no count at all.

## The supplier bill becomes your catalogue

Start with nothing. No item master, no opening stock, no import. If you are moving off something else and want to carry counts across instead, read [opening stock when you switch software](/blog/opening-stock-when-you-switch-software) first, because the day-one count is the one decision that is awkward to undo.

Take a photograph of the first supplier bill and drop it on **Upload bill**. Phone photo, scan or PDF, up to 20MB each and 100 in one go. If the bill runs to more than one page, choose **One bill, several pages** before you upload, up to six pages, so they are read together as one document instead of six separate bills.

Two engines. **AI** reads the whole bill: supplier, invoice number, date, every line, HSN, batch, expiry. **OCR (free)** is a heuristic reader, unlimited on every plan, and good on clean digital prints. On a phone photo of a handwritten bill, use AI.

What comes back is a review screen with the bill's own lines on it. None of them are products yet. There is a button that says **Add N to catalog**, and pressing it creates a product for every line that is not already linked to one, carrying across the name, HSN, GST rate, MRP and the rate on the bill. Lines that match something you already have are linked rather than duplicated. One line you want to handle differently has its own **Create new product from this line** on the row.

So the item master builds itself out of the first few weeks of bills. For a distributor with four hundred SKUs, that is the difference between a fortnight of typing and a fortnight of ordinary work.

New products are created with a count of zero on purpose. Nothing is in stock until the bill is approved.

## Approving is what puts it in

The review screen is where you check the reading before it becomes a fact. Header, lines, quantities, rates. Anything the reader was unsure of is listed as **What the reader noticed**, and a figure that does not add up is in bold.

Then **Approve & post**. Three things happen:

- Each line's quantity is added to its product's stock.
- Each product's weighted average cost is recalculated from [what you actually paid after discount](/blog/weighted-average-cost-for-distributors), not the printed rate.
- The bill's lines are locked.

A line that is not linked to a product is warned about at this point and does not move anything. That warning is worth reading rather than clicking past, because an unlinked line is the most common reason a count ends up short.

If you approved the wrong bill, delete it. The stock it added is reversed.

## The sales bill takes it out

**New sales bill**, pick the retailer, pick the product. The picker shows the current count beside each name, so the person raising the bill can see there are twenty-eight before promising thirty.

**Save draft** holds it with no stock impact. **Issue bill** is what deducts. Billed quantity plus any [free scheme units](/blog/free-goods-schemes-costing-gst) come out together, because both physically leave the godown.

## Correcting a bill you already issued

This is the part that was broken until recently, and it is worth being specific about because a customer found it.

Open an issued bill, press **Edit**, change the quantity, press **Save changes**. Stock moves by the difference:

- 10 corrected down to 4 puts six units back on the rack.
- 4 corrected up to 12 takes eight more out.
- A line deleted off the bill puts all of it back.

The bill number, the date and the issued status stay exactly as they were, and a product already on the bill keeps the cost it was locked at, so correcting a quantity never quietly restates the profit on a line nobody touched. The order it was billed against is re-fulfilled to match, and if money had already come in against it, the bill stops reading as paid once the total climbs past what was received.

One thing to be clear about: an edit is for fixing a mistake on the bill. Goods physically coming back from a retailer are a return, not an edit. That is a [credit note](/blog/credit-notes-sales-returns-gst), it is the document GST wants, and the reason you give decides whether the goods go back into stock. "Wrong item delivered" restocks. "Damaged goods" and "Expired stock" do not, because that stock is not sellable.

## The screen you actually live on

The product catalogue carries HSN, GST rate, MRP, cost and group discounts. All of it matters when you are setting a product up, and none of it matters when the only question is how many are left. A customer told us the page was too cluttered to check stock on, and he was right.

So **Catalog, then Stock** is that question on its own screen: product name, its code, the unit, the count. Nothing else.

- Three counts across the top, **All products**, **Running low** and **Out of stock**, which are also the filter. Press one and the list narrows to it.
- **Low below** sets what reads as low. It starts at 10 and lives on your device, so the person in the godown can move it around while they look without changing anything in the catalogue.
- Search takes a product name, a code, or a rack code you carried over from your old software.
- The order flips between **A to Z** and **Least stock first**.
- **Print count sheet** prints whatever is on screen, filter and search included, with an empty **Counted** column to write into while you walk the racks.

Nothing is edited on this screen, which is intentional. It is a screen for reading. What the counts on it are worth in rupees, and how many days you could trade on them, is a separate question we went into in [how much of your money is parked in the godown](/blog/money-parked-in-your-godown).

## What this will not do

Four things, said now rather than discovered in month three.

**It is not an accounting package.** No ledgers, no balance sheet, no TDS. It prepares GST working papers for GSTR-1 and GSTR-3B and hands them over as CSV. It does not file anything. Keep your books where they are.

**It will not bill offline.** In a godown with a dead signal you cannot raise a bill. If that describes your warehouse, this is a genuine reason to stay on desktop software, and we would rather you knew now.

**Stock can go negative.** Nothing stops you issuing a bill for thirty when the rack says twenty-eight, because sometimes the rack is wrong and the goods are there. A negative count shows in red, and it means the bill went out before the purchase did. It is a flag, not a block.

**There is no reorder level per product.** "Low below" is one number for the whole screen, on your device. If you need a different threshold for every SKU, we do not have it yet, and you should hear that from us rather than go looking for the setting.

## What it costs to run stock this way

All of it is on the free plan. Unlimited products, unlimited bills, unlimited stock movements, the Stock screen, the count sheet, returns, the GST working papers. Fifteen AI bill reads a month, and the OCR engine unlimited on top of that.

Fifteen a month is roughly a bill every other working day. If you are reading more supplier bills than that, Standard is ₹899 a year including GST, which is 200 AI reads a month and about ₹75 a month.

Start at [dhela.in](https://dhela.in), photograph one bill, and see whether the count that comes out the other end matches your rack. That is the only test that settles it.
