---
title: The system says 40, the rack has 31. Nine reasons why
description: Every distributor has a stock figure that does not match the godown. These are the nine causes, in the order they actually occur, with the fix for each and how to tell which one you have.
published: 2026-12-02
tags: inventory, stock, troubleshooting
---

Nobody's stock figure is exactly right. The useful question is not whether yours is out, it is *why*, because the causes are few, they repeat, and almost all of them are fixable in an afternoon.

What follows is in rough order of how often we see it. Work down the list and stop when you recognise yourself.

## 1. The purchase bill was never approved

Easily the most common, and the most annoying, because the work was done.

Somebody photographed the bill, the software read it, the lines came out correctly, and then the screen was closed. Uploading a bill does not put anything into stock. Approving it does. The goods are on the rack and the count never went up.

**How to tell:** your count is short by exactly the quantity on one bill. Look at your purchase list for anything still sitting unapproved.

**The fix:** open it, check the lines, approve it. Approving is the event that puts goods in, and it is worth knowing [exactly which four things move a count](/blog/inventory-management-without-accounting). Then make approving part of the same sitting as uploading, not a separate job for later. Later never comes on a Friday.

## 2. A line was not linked to a product

A bill can be approved with one line that was never matched to an item in your catalogue. That line posts nothing. Everything else on the bill goes in, so the totals look right and one item is quietly short.

**How to tell:** one SKU is out, and it happens to be the one with the odd description on the supplier's bill. "SUNFLWR RFND 1L PET" does not look like "Refined Sunflower Oil 1 Litre" to anybody, software included.

**The fix:** most systems warn you about unlinked lines at approval. Read the warning. On Dhela, that warning is shown before posting, and the review screen has an option on each row to create a product from that line if it genuinely is new.

## 3. The sales bill is still a draft

The mirror image of number one. The goods went out on the van, the bill was saved as a draft so it could be checked, and nobody ever issued it. Stock still says you have it.

**How to tell:** the count is too high, and the difference matches a delivery you remember making.

**The fix:** issue the bill. Then audit your drafts weekly. A draft older than three days is either a mistake or goods that have left without a bill, and both deserve a look.

## 4. Free scheme units nobody wrote down

You bought 10 and got 1 free. The bill shows 10. Eleven cartons came off the truck.

Over a quarter, a distributor running two or three scheme lines can be out by dozens of units purely from this, and the error is always in the same direction: the rack has more than the system.

**How to tell:** the difference is a neat fraction of your purchase quantity, and it is on exactly the lines your supplier runs offers on.

**The fix:** record the free quantity, both on purchases and when you pass a scheme on to a retailer. It is also the only way the cost per unit is right, which we went into separately in [how to cost 10+1](/blog/free-goods-schemes-costing-gst).

## 5. Returns taken back on a phone call

A retailer says four cases are damaged. Your salesman agrees, picks them up on the next trip, and tells you on WhatsApp. No credit note is raised for three weeks.

For those three weeks your stock is wrong twice over: the four cases are physically back and not counted, and the retailer's balance still shows money he is not going to pay.

**How to tell:** stock is high on fast-moving lines, and your [receivables ageing](/blog/receivables-ageing-how-to-read-it) has small stale balances nobody can explain.

**The fix:** no goods come back through the gate without a [credit note](/blog/credit-notes-sales-returns-gst) raised the same day. The reason you pick matters too, because damaged and expired goods should not go back into sellable stock, and wrong deliveries should.

## 6. Two products for the same item

The catalogue has "Pillar Cock Chrome" and "PILLAR COCK CHROME 650001". Purchases land on one, sales come off the other. Each count is wrong and the pair of them adds up to right.

This happens most often in the first month on new software, when the item master is being built out of supplier bills and the same item arrives spelled differently on two suppliers' invoices.

**How to tell:** search your catalogue for the item and find more than one row. Or: one product has stock that never moves while another with a similar name keeps going negative.

**The fix:** merge them, keep the one with the correct code, and from then on search before you create. Ten seconds of searching costs less than a quarter of split history.

## 7. Bought in boxes, sold in pieces

The supplier bills you 20 boxes. You sell 240 pieces. The count says 20.

Most software, Dhela included, holds one unit per product and does not convert a box into pieces for you. If your purchase bills and your sales bills disagree about what a unit is, your stock figure is meaningless rather than merely wrong.

**How to tell:** the count is out by a factor, not a quantity. Twelve times, twenty-four times, a hundred times.

**The fix:** decide once, per product, which unit you keep it in, and make every bill agree. If you sell loose, keep the product in pieces and enter purchases as pieces, writing the conversion into the product name so nobody forgets: `Soap 75g (box of 144)`.

## 8. Opening stock was typed in wrong

If you started on new software by typing or importing an opening count, and that count was taken from the last system rather than from the rack, then every error that system had came across with it and has been sitting in your figures ever since.

**How to tell:** the difference is old, stable and does not match any recent transaction. It has just always been eleven.

**The fix:** count the item once and set it right. An opening figure is worth exactly as much as the count it came from, which is why it is better to count a godown once at switchover than to carry a number across.

## 9. Breakage, leakage and the honest shrinkage

What is left after the eight causes above is real. Cartons dropped, bottles cracked, a case that walked, samples given to a retailer and never recorded.

This is the only category you should adjust away, and it should be a small number. If "shrinkage" is explaining more than about one percent of your movement, it is not shrinkage, it is one of the eight above wearing a disguise.

## How to tell which one you have

The size and shape of the difference names the cause faster than any report:

| What the difference looks like | Most likely cause |
|---|---|
| Exactly one bill's quantity | Purchase not approved, or sale not issued |
| A neat fraction of purchases | Free scheme units (4) |
| Out by a factor of 12, 24, 144 | Unit mismatch (7) |
| One SKU with a strange supplier description | Unlinked line (2) |
| Two similar products, one frozen | Duplicate product (6) |
| Old, stable, unexplained | Opening stock (8) |
| Small, spread across everything | Genuine shrinkage (9) |

## The habit that prevents most of it

Approve purchases the same day they arrive. Issue sales bills the same day the van leaves. Raise the credit note before the goods come through the gate.

None of that is a software feature. It is a sequence, and every system in the market will keep an accurate count if you follow it and drift if you do not.

What software can do is make the drift visible early. A screen that shows you what is at zero, what is running low and what has gone negative, checked once a week against the rack, catches cause number one before it becomes a quarter of wrong numbers. [Dhela](https://dhela.in) has that on the free plan, and so do most of the alternatives. Use whichever you already have, this week rather than at the year end.
