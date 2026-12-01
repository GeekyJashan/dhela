import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { createLogger } from "./logger";
import { normaliseLayout, cleanExtra, cleanBillFields } from "./bill-columns";

const log = createLogger("sales.functions");

/*
 * A bill in one of these states is holding stock: the units written on it have
 * left the godown. Issuing is what moves stock, so a draft holds nothing and a
 * cancelled bill has already given it back.
 */
function holdsStock(status: string | null | undefined): boolean {
  return status === "issued" || status === "paid";
}

type ShippedLine = {
  product_id: string | null;
  quantity: number | string | null;
  free_quantity?: number | string | null;
};

/** Units that physically leave per product on a bill: billed plus free. */
function unitsByProduct(lines: ShippedLine[]): Map<string, number> {
  const units = new Map<string, number>();
  for (const l of lines) {
    if (!l.product_id) continue;
    const out = Number(l.quantity ?? 0) + Number(l.free_quantity ?? 0);
    units.set(l.product_id, (units.get(l.product_id) ?? 0) + out);
  }
  return units;
}

// The middleware hands back a fully generic Supabase client; naming its type
// in these helpers would pin the file to the generated Database type for no
// benefit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/**
 * Move stock by the difference between what a bill used to ship and what it
 * ships now.
 *
 * Stated as a difference rather than "deduct on issue" because a bill does get
 * edited after it is issued. Correcting a quantity from 10 to 4 puts 6 back in
 * the godown, and deleting a line off an issued bill puts all of it back.
 * Deducting only on the first issue left the stock figure frozen at whatever
 * the bill said the first time — which is what a customer reported: the
 * quantity on the bill changed and inventory did not move.
 *
 * Rounded to three places, which is what products.current_stock holds; without
 * it a float remainder accumulates on every edit.
 */
async function applyStockDelta(supabase: Db, before: Map<string, number>, after: Map<string, number>) {
  for (const productId of new Set([...before.keys(), ...after.keys()])) {
    const shipped = (after.get(productId) ?? 0) - (before.get(productId) ?? 0);
    if (!shipped) continue;
    const { data: p } = await supabase.from("products")
      .select("current_stock").eq("id", productId).single();
    const next = +(Number(p?.current_stock ?? 0) - shipped).toFixed(3);
    const { error } = await supabase.from("products")
      .update({ current_stock: next }).eq("id", productId);
    if (error) log.error("stock:move_failed", { productId, err: error.message });
    else log.info("stock:moved", { productId, shipped, current_stock: next });
  }
}

/**
 * Recompute an order's fulfilled quantities from the bills raised against it.
 *
 * Derived, not accumulated. Adding to fulfilled_quantity on each issue cannot
 * survive an edit: a bill issued for 10 and later corrected to 4 would leave
 * the order still claiming 10 shipped, and nothing recorded which bill
 * contributed what, so there was nothing to take back off. Summing the bills
 * that are actually shipping answers it from the documents themselves, and
 * gives the same answer however many times it runs.
 */
async function recomputeOrderFulfilment(supabase: Db, orderId: string) {
  const { data: bills } = await supabase.from("sales_invoices")
    .select("id, status").eq("order_id", orderId);
  const shipping = (bills ?? [])
    .filter((b: { status: string }) => holdsStock(b.status))
    .map((b: { id: string }) => b.id);

  // Fulfilment counts billed quantity only: a free scheme unit is not what the
  // retailer ordered, even though it does leave the godown.
  const shipped = new Map<string, number>();
  if (shipping.length) {
    const { data: billLines } = await supabase.from("sales_invoice_lines")
      .select("product_id, quantity").in("sales_invoice_id", shipping);
    for (const l of billLines ?? []) {
      if (!l.product_id) continue;
      shipped.set(l.product_id, (shipped.get(l.product_id) ?? 0) + Number(l.quantity ?? 0));
    }
  }

  const { data: orderLines } = await supabase.from("order_lines")
    .select("id, product_id, quantity, fulfilled_quantity")
    .eq("order_id", orderId).order("created_at");
  if (!orderLines?.length) return;

  // One product can sit on two order lines; the pool is drawn down line by
  // line so the second line is not credited with units the first consumed.
  const applied: number[] = [];
  for (const ol of orderLines) {
    const pool = shipped.get(ol.product_id) ?? 0;
    const take = +Math.min(pool, Number(ol.quantity ?? 0)).toFixed(3);
    shipped.set(ol.product_id, pool - take);
    applied.push(take);
    if (take === Number(ol.fulfilled_quantity ?? 0)) continue;
    const { error } = await supabase.from("order_lines")
      .update({ fulfilled_quantity: take }).eq("id", ol.id);
    if (error) log.error("order:fulfil_failed", { line: ol.id, err: error.message });
  }

  const allDone = orderLines.every((ol: { quantity: number }, i: number) => applied[i] >= Number(ol.quantity ?? 0));
  const anyDone = applied.some(q => q > 0);
  const status = allDone ? "fulfilled" : anyDone ? "partial" : "pending";
  const { error } = await supabase.from("orders").update({ status }).eq("id", orderId);
  if (error) log.error("order:status_failed", { orderId, err: error.message });
  else log.info("order:recomputed", { orderId, status });
}

/**
 * Re-settle what a bill is owed against its new total.
 *
 * An edit can move the grand total under money that has already come in. A
 * bill of 10,000 paid in full and corrected down to 8,000 is still paid;
 * corrected up to 12,000 it is not, and the old flag hides that balance from
 * receivables and from the ageing report. The receipt itself is untouched —
 * only the flag that says whether it covers the bill.
 */
async function resettlePayment(supabase: Db, invoiceId: string, grandTotal: number, amountPaid: number) {
  const payment_status = amountPaid <= 0 ? "unpaid" : amountPaid >= grandTotal ? "paid" : "partial";
  const { error } = await supabase.from("sales_invoices")
    .update({ payment_status }).eq("id", invoiceId);
  if (error) log.error("payment:resettle_failed", { invoiceId, err: error.message });
  else log.info("payment:resettled", { invoiceId, payment_status });
}

const LineInput = z.object({
  product_id: z.string().uuid().nullable(),
  line_no: z.number().int().optional(),
  description: z.string().min(1),
  hsn: z.string().nullable(),
  batch: z.string().nullable(),
  expiry_date: z.string().nullable(),
  quantity: z.number(),
  free_quantity: z.number().default(0),
  unit: z.string().nullable(),
  mrp: z.number().nullable(),
  rate: z.number(),
  discount_pct: z.number().default(0),
  discount_amount: z.number().default(0),
  taxable_value: z.number().default(0),
  gst_rate: z.number().default(0),
  cgst_amount: z.number().default(0),
  sgst_amount: z.number().default(0),
  igst_amount: z.number().default(0),
  tax_amount: z.number().default(0),
  line_total: z.number().default(0),
  cost_price: z.number().nullable(),
  profit: z.number().default(0),
  // Values for the bill's custom columns, keyed by custom column id. Free text
  // a person reads; nothing below computes with it.
  extra: z.record(z.string(), z.string()).default({}),
});

const InvoiceInput = z.object({
  id: z.string().uuid().optional(),
  order_id: z.string().uuid().nullable().optional(),
  retailer_id: z.string().uuid(),
  invoice_date: z.string(),
  due_date: z.string().nullable().optional(),
  place_of_supply: z.string().nullable().optional(),
  is_interstate: z.boolean(),
  notes: z.string().nullable().optional(),
  status: z.enum(["draft", "issued"]).default("draft"),
  subtotal: z.number(),
  discount_total: z.number(),
  cgst_total: z.number(),
  sgst_total: z.number(),
  igst_total: z.number(),
  tax_total: z.number(),
  round_off: z.number(),
  grand_total: z.number(),
  total_cost: z.number(),
  total_profit: z.number(),
  // The column layout this bill prints with, copied onto the invoice so a
  // reprint matches the copy the retailer is holding. Validated server-side
  // rather than trusted: normaliseLayout drops anything unrecognised and puts
  // the GST-mandatory columns back whatever the client sent.
  bill_columns: z.unknown().optional(),
  // Bill-level custom fields (transport, LR number), keyed by their own label.
  extra: z.record(z.string(), z.string()).default({}),
  lines: z.array(LineInput).min(1),
});

export const saveSalesInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InvoiceInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    log.info("save:start", { id: data.id, lines: data.lines.length, status: data.status });

    const { data: mem, error: memErr } = await supabase.from("memberships")
      .select("org_id").eq("user_id", userId).limit(1).maybeSingle();
    if (memErr || !mem) throw new Error("No organization");
    const orgId = mem.org_id;

    const { lines, id, bill_columns, extra, ...rest } = data;

    // Decided here, not in the browser. A layout posted by a stale tab could
    // name a column that no longer exists, or drop HSN; normalising puts the
    // mandatory columns back and discards the rest, so what lands on the
    // invoice is always printable and always compliant.
    const layout = normaliseLayout(bill_columns);
    const allowedCustom = new Set(layout.custom.map(c => c.id));
    const header = {
      ...rest,
      bill_columns: layout,
      extra: cleanBillFields(extra),
    };

    let invoiceId = id;
    let invoiceNumber: string | null = null;

    /*
     * What this bill looked like before this save, read in full before
     * anything is written. The lines are replaced wholesale further down, so
     * once that delete has run there is nothing left to compare the new
     * quantities against — and the comparison is the whole point: it is what
     * tells inventory, the order and the receivable what actually changed.
     */
    let prevStatus: string | null = null;
    let prevOrderId: string | null = null;
    let prevAmountPaid = 0;
    let prevLines: { product_id: string | null; quantity: number; free_quantity: number | null; cost_price: number | null }[] = [];
    if (invoiceId) {
      const [{ data: prev }, { data: prevRows }] = await Promise.all([
        supabase.from("sales_invoices")
          .select("status, order_id, amount_paid").eq("id", invoiceId).single(),
        supabase.from("sales_invoice_lines")
          .select("product_id, quantity, free_quantity, cost_price")
          .eq("sales_invoice_id", invoiceId),
      ]);
      prevStatus = prev?.status ?? null;
      prevOrderId = prev?.order_id ?? null;
      prevAmountPaid = Number(prev?.amount_paid ?? 0);
      prevLines = prevRows ?? [];
    }

    /*
     * An edit never un-issues a bill. The edit screen offers "Save changes" on
     * a bill that has already gone out, but a stale tab can still post
     * status:"draft" — and honouring that would put the stock back while the
     * goods are on the van and quietly drop the bill out of GSTR-1.
     */
    const prevFixed = holdsStock(prevStatus) || prevStatus === "cancelled";
    const status = prevFixed ? (prevStatus as "issued" | "paid" | "cancelled") : data.status;
    const wasShipping = holdsStock(prevStatus);
    const nowShipping = holdsStock(status);

    /*
     * Keep the order link on an edit. Nothing in the edit screen unlinks a
     * bill from its order, so an order_id the client left out means "not sent"
     * rather than "detach" — and detaching would leave the order showing those
     * units as never shipped.
     */
    const orderIdOut = data.order_id ?? prevOrderId;

    /*
     * Cost and profit are authoritative once a bill ships: cost is the
     * product's weighted-average cost applied to every unit that leaves
     * (billed + free), so reported profit reconciles with inventory. Drafts
     * keep the client's estimate.
     *
     * On an edit of a bill that was already shipping, a product that was
     * already on it keeps the cost locked then. Re-reading avg_cost would
     * restate the profit on a line nobody touched every time a purchase landed
     * in between; a product newly added to the bill locks at today's cost.
     */
    let priced = lines;
    const headerOut = { ...header, status, order_id: orderIdOut };
    if (nowShipping) {
      const lockedCost = new Map<string, number>();
      if (wasShipping) {
        for (const l of prevLines) {
          if (l.product_id && l.cost_price != null) lockedCost.set(l.product_id, Number(l.cost_price));
        }
      }
      const ids = [...new Set(lines.map(l => l.product_id).filter(Boolean))] as string[];
      const costMap = new Map<string, number>();
      if (ids.length) {
        const { data: prods } = await supabase.from("products").select("id, avg_cost").in("id", ids);
        for (const p of prods ?? []) costMap.set(p.id, Number(p.avg_cost ?? 0));
      }
      priced = lines.map(l => {
        if (!l.product_id) return l;
        const avg = lockedCost.get(l.product_id)
          ?? costMap.get(l.product_id)
          ?? Number(l.cost_price ?? 0);
        const units = l.quantity + (l.free_quantity ?? 0);
        return { ...l, cost_price: avg, profit: +(l.taxable_value - avg * units).toFixed(2) };
      });
      headerOut.total_cost = +priced.reduce((s, l) => s + Number(l.cost_price ?? 0) * (l.quantity + (l.free_quantity ?? 0)), 0).toFixed(2);
      headerOut.total_profit = +priced.reduce((s, l) => s + Number(l.profit ?? 0), 0).toFixed(2);
    }

    if (!invoiceId) {
      // generate invoice number
      const { data: numData, error: numErr } = await supabase
        .rpc("next_sales_invoice_number", { _org: orgId });
      if (numErr) throw new Error(numErr.message);
      invoiceNumber = numData as unknown as string;
      log.info("save:generated_number", { invoiceNumber });

      const { data: inv, error: insErr } = await supabase.from("sales_invoices")
        .insert({
          ...headerOut,
          org_id: orgId,
          created_by: userId,
          invoice_number: invoiceNumber,
        })
        .select("id, invoice_number")
        .single();
      if (insErr) throw new Error(insErr.message);
      invoiceId = inv.id;
      invoiceNumber = inv.invoice_number;
    } else {
      const { error: updErr } = await supabase.from("sales_invoices")
        .update(headerOut).eq("id", invoiceId);
      if (updErr) throw new Error(updErr.message);
      const { data: existing } = await supabase.from("sales_invoices")
        .select("invoice_number").eq("id", invoiceId).single();
      invoiceNumber = existing?.invoice_number ?? null;

      // wipe old lines; we replace on save
      const { error: delErr } = await supabase.from("sales_invoice_lines")
        .delete().eq("sales_invoice_id", invoiceId);
      if (delErr) throw new Error(delErr.message);
    }

    const linePayload = priced.map((l, i) => ({
      ...l,
      // A value whose column was removed from the layout is dropped rather
      // than carried invisibly — otherwise deleting a custom column and adding
      // another with the same id would resurrect the old values on a reprint.
      extra: cleanExtra(l.extra, allowedCustom),
      org_id: orgId,
      sales_invoice_id: invoiceId,
      line_no: l.line_no ?? i + 1,
    }));
    const { error: linesErr } = await supabase.from("sales_invoice_lines").insert(linePayload);
    if (linesErr) throw new Error(linesErr.message);

    /*
     * Everything downstream of the document, reconciled against what the bill
     * used to say rather than applied once at issue. A first issue is the case
     * where "before" is empty, so one path covers issuing and editing both.
     */
    await applyStockDelta(
      supabase,
      wasShipping ? unitsByProduct(prevLines) : new Map(),
      nowShipping ? unitsByProduct(priced) : new Map(),
    );

    // The order it is against now, and the one it was against before, in case
    // an edit moved it.
    for (const ord of new Set([orderIdOut, prevOrderId].filter(Boolean) as string[])) {
      await recomputeOrderFulfilment(supabase, ord);
    }

    // On an edit the total can have moved under money already received.
    if (id) await resettlePayment(supabase, invoiceId!, data.grand_total, prevAmountPaid);

    log.info("save:done", { invoiceId, invoiceNumber, status, shipping: nowShipping });
    return { id: invoiceId, invoice_number: invoiceNumber };
  });

/** Promote a draft sales invoice to 'issued': deduct stock and fulfil orders. */
export const issueSalesInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: inv } = await supabase.from("sales_invoices")
      // One string literal: concatenation widens it to `string` and the
      // generated row types collapse to an error union.
      .select("status, order_id, org_id, retailer_id, is_interstate, cgst_total, sgst_total, igst_total")
      .eq("id", data.id).single();
    if (!inv) throw new Error("Invoice not found");
    if (inv.status !== "draft") return { ok: true };  // already issued/paid/cancelled — nothing to do

    /*
     * Issuing freezes the tax heads. If we cannot tell an intra-state supply
     * from an inter-state one, the invoice must not go out carrying tax: the
     * old behaviour was to assume intra-state and charge CGST plus SGST, which
     * put the wrong head on real invoices and cannot be corrected afterwards
     * without a credit note.
     *
     * Checked on the server, not only in the screen, because this is the last
     * point at which it is still cheap to be wrong. A zero-tax invoice is left
     * alone — an unregistered dealer issuing a bill of supply is legitimate.
     */
    const taxOnInvoice =
      Number(inv.cgst_total ?? 0) + Number(inv.sgst_total ?? 0) + Number(inv.igst_total ?? 0);
    if (taxOnInvoice > 0) {
      const [{ data: org }, { data: buyer }] = await Promise.all([
        supabase.from("organizations").select("gstin, state_code").eq("id", inv.org_id).single(),
        inv.retailer_id
          ? supabase.from("retailers").select("name, state_code").eq("id", inv.retailer_id).single()
          : Promise.resolve({ data: null }),
      ]);
      const missing: string[] = [];
      if (!org?.gstin?.trim()) {
        missing.push("your own GSTIN is not set (Account → Business details)");
      }
      if (!org?.state_code?.trim()) {
        missing.push("your own state code is not set (Account → Business details)");
      }
      if (!buyer?.state_code?.trim()) {
        missing.push(`no state code on ${buyer?.name ?? "this retailer"} (Retailers → edit)`);
      }
      if (missing.length) {
        throw new Error(
          `This invoice charges ₹${taxOnInvoice.toFixed(2)} of GST, but ${missing.join(", and ")}. `
          + "Without both state codes there is no way to tell IGST from CGST/SGST, and issuing "
          + "would lock in a guess. Fill these in and issue again — the draft is untouched.",
        );
      }
    }

    const { data: lines } = await supabase.from("sales_invoice_lines")
      .select("id, product_id, quantity, free_quantity, taxable_value").eq("sales_invoice_id", data.id);

    // Deduct stock and lock cost/profit from the current weighted-average cost,
    // so this invoice's profit is authoritative and reconciles with inventory.
    let totalCost = 0, totalProfit = 0;
    for (const l of lines ?? []) {
      if (!l.product_id) continue;
      const { data: p } = await supabase.from("products")
        .select("current_stock, avg_cost").eq("id", l.product_id).single();
      const units = Number(l.quantity) + Number(l.free_quantity ?? 0);
      await supabase.from("products")
        .update({ current_stock: Number(p?.current_stock ?? 0) - units }).eq("id", l.product_id);
      const avg = Number(p?.avg_cost ?? 0);
      const cost = +(avg * units).toFixed(2);
      const profit = +(Number(l.taxable_value ?? 0) - cost).toFixed(2);
      totalCost += cost;
      totalProfit += profit;
      await supabase.from("sales_invoice_lines")
        .update({ cost_price: avg, profit }).eq("id", l.id);
    }

    const { error } = await supabase.from("sales_invoices")
      .update({ status: "issued", total_cost: +totalCost.toFixed(2), total_profit: +totalProfit.toFixed(2) })
      .eq("id", data.id);
    if (error) throw new Error(error.message);

    // Fulfil the linked order, after the status is written: the recompute reads
    // which bills are shipping out of the database, and this one has to count.
    if (inv.order_id) await recomputeOrderFulfilment(supabase, inv.order_id);

    log.info("issue:done", { invoiceId: data.id, totalProfit });
    return { ok: true };
  });

/**
 * Change the columns one already-saved bill prints with.
 *
 * Separate from saveSalesInvoice because this is the common case: the bill is
 * right, the print is not, and someone noticed at the printer. Re-saving the
 * whole invoice to move a column would re-run pricing and stock, which is a
 * lot of machinery to re-point a heading.
 *
 * Deliberately allowed on an issued bill. The layout is presentation, not
 * figures — nothing here touches a quantity, a rate or a tax head.
 */
export const updateSalesBillColumns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), layout: z.unknown() }).parse(d))
  .handler(async ({ data, context }) => {
    const layout = normaliseLayout(data.layout);
    const { error } = await context.supabase.from("sales_invoices")
      .update({ bill_columns: layout }).eq("id", data.id);
    if (error) throw new Error(error.message);

    // Values whose column has gone are cleared, so re-adding a column later
    // cannot resurrect figures from a layout nobody is looking at any more.
    const allowed = new Set(layout.custom.map(c => c.id));
    const { data: lines } = await context.supabase.from("sales_invoice_lines")
      .select("id, extra").eq("sales_invoice_id", data.id);
    for (const l of lines ?? []) {
      const kept = cleanExtra(l.extra as Record<string, unknown> | null, allowed);
      if (JSON.stringify(kept) === JSON.stringify(l.extra ?? {})) continue;
      await context.supabase.from("sales_invoice_lines")
        .update({ extra: kept }).eq("id", l.id);
    }
    log.info("bill_columns:updated", { id: data.id, columns: layout.columns.length });
    return { ok: true, layout };
  });

/**
 * Delete a sales bill, and undo what it did.
 *
 * A deleted bill ships nothing, so units it took out of the godown go back and
 * the order it was against stops counting them as shipped. The lines are read
 * first because they cascade away with the invoice row.
 */
export const deleteSalesInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const [{ data: inv }, { data: lines }] = await Promise.all([
      supabase.from("sales_invoices").select("status, order_id").eq("id", data.id).single(),
      supabase.from("sales_invoice_lines")
        .select("product_id, quantity, free_quantity").eq("sales_invoice_id", data.id),
    ]);

    const { error } = await supabase.from("sales_invoices").delete().eq("id", data.id);
    if (error) throw new Error(error.message);

    if (holdsStock(inv?.status)) {
      await applyStockDelta(supabase, unitsByProduct(lines ?? []), new Map());
      log.info("delete:stock_returned", { invoiceId: data.id });
    }
    if (inv?.order_id) await recomputeOrderFulfilment(supabase, inv.order_id);
    return { ok: true };
  });
