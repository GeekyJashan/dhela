import type { QueryClient } from "@tanstack/react-query";

/**
 * Drop everything a sales bill touches out of the cache, in one place.
 *
 * Issuing or correcting a bill writes well beyond the bill itself: it moves
 * each product's stock, redraws the order it was raised against, and can move
 * the grand total under money already received. Every one of those is on
 * screen somewhere, and a screen still holding its cached rows shows a figure
 * the database no longer agrees with.
 *
 * That is not hypothetical. Saving a bill invalidated nothing but the retailer
 * list, so a distributor who corrected a quantity and then opened Stock was
 * shown the count from before the correction, and reasonably concluded the
 * correction had not worked.
 *
 * Listed here rather than at each call site so the next thing a bill learns to
 * touch is added once, not in however many screens happened to remember.
 */
export function invalidateAfterBill(qc: QueryClient) {
  const keys = [
    // current_stock, read by Stock, the catalogue and the product picker —
    // all of them keyed under "products", which react-query matches by prefix.
    ["products"],
    ["sales_invoices"],
    ["orders"],
    ["party_balances"],
    ["receivables_ageing"],
  ];
  for (const queryKey of keys) qc.invalidateQueries({ queryKey });
}
