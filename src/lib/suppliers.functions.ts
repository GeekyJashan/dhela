import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { createLogger } from "./logger";

const log = createLogger("suppliers.functions");

/**
 * Suppliers had no way to correct one and no way to remove one.
 *
 * The screen could only ever insert, so a row that arrived wrong, from a CSV
 * import whose columns were mapped badly, was permanent: not editable, not
 * deletable, and sitting in the list for ever. A customer reported exactly
 * that, and they were right that there was nothing they could do about it.
 * Retailers have had both since the beginning; this is the same pair.
 */
const SupplierInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1),
  gstin: z.string().nullish(),
  contact: z.string().nullish(),
  address: z.string().nullish(),
  city: z.string().nullish(),
  state_code: z.string().nullish(),
  pincode: z.string().nullish(),
  gst_status: z.string().nullish(),
  gst_filer_rating: z.string().nullish(),
  gst_legal_name: z.string().nullish(),
  gst_constitution: z.string().nullish(),
  gst_taxpayer_type: z.string().nullish(),
  gst_registration_date: z.string().nullish(),
});

export const upsertSupplier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SupplierInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: mem } = await supabase.from("memberships")
      .select("org_id").eq("user_id", userId).limit(1).maybeSingle();
    if (!mem) throw new Error("No organization");

    // Same guard as retailers: GSTIN identifies a supplier beyond doubt, a
    // name is what is left when there is none. The row being edited is
    // excluded, or saving it unchanged would collide with itself.
    const gstin = data.gstin?.trim() || null;
    let dupQ = supabase.from("suppliers").select("id").eq("org_id", mem.org_id).limit(1);
    dupQ = gstin ? dupQ.eq("gstin", gstin) : dupQ.ilike("name", data.name.trim());
    if (data.id) dupQ = dupQ.neq("id", data.id);
    const { data: dup } = await dupQ;
    if (dup && dup.length > 0) {
      throw new Error(gstin
        ? "A supplier with this GSTIN already exists"
        : "A supplier with this name already exists");
    }

    const payload = { ...data, gstin, org_id: mem.org_id };
    const { data: row, error } = data.id
      ? await supabase.from("suppliers").update(payload).eq("id", data.id).select().single()
      : await supabase.from("suppliers").insert(payload).select().single();
    if (error) {
      log.error("upsert:failed", { err: error.message });
      if (error.code === "23505") {
        throw new Error(gstin
          ? "A supplier with this GSTIN already exists"
          : "A supplier with this name already exists");
      }
      throw new Error(error.message);
    }
    log.info("upsert:done", { id: row.id, edit: !!data.id });
    return row;
  });

/**
 * Remove a supplier, but only one that is not carrying any history.
 *
 * Deliberately a refusal rather than a cascade. The payments table deletes its
 * rows along with the supplier, so a blunt delete would take a distributor's
 * record of money actually paid out with it, quietly, on a button press meant
 * to tidy up a list. Purchases are the other way round: the database refuses,
 * and the raw foreign-key error that came back told the operator nothing.
 *
 * So the counts are read first and said out loud. The case this has to serve
 * is a list of junk suppliers from a bad import, and those are attached to
 * nothing, so they delete cleanly.
 */
export const deleteSupplier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const [{ count: purchases }, { count: payments }] = await Promise.all([
      supabase.from("invoices").select("id", { count: "exact", head: true })
        .eq("supplier_id", data.id),
      supabase.from("payments").select("id", { count: "exact", head: true })
        .eq("supplier_id", data.id),
    ]);

    const held: string[] = [];
    if (purchases) held.push(`${purchases} purchase bill(s)`);
    if (payments) held.push(`${payments} payment(s)`);
    if (held.length) {
      throw new Error(
        `This supplier still has ${held.join(" and ")} against it. `
        + "Delete those first, or edit the supplier instead of removing it.",
      );
    }

    const { error } = await supabase.from("suppliers").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    log.info("delete:done", { id: data.id });
    return { ok: true };
  });

/**
 * Remove several suppliers at once, keeping the ones that are carrying history.
 *
 * A bad import does not leave one wrong row, it leaves eighteen, and clearing
 * those one confirm at a time is the kind of chore that gets abandoned
 * half-way. Refusing the whole batch because one of them has a bill against it
 * would be worse, so this deletes what it can and says what it kept and why.
 */
export const deleteSuppliers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ ids: z.array(z.string().uuid()).min(1).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const ids = [...new Set(data.ids)];

    // Two queries rather than two per supplier: on a list of several hundred
    // that is the difference between a click and a visible wait.
    const [{ data: billed }, { data: paid }, { data: named }] = await Promise.all([
      supabase.from("invoices").select("supplier_id").in("supplier_id", ids),
      supabase.from("payments").select("supplier_id").in("supplier_id", ids),
      supabase.from("suppliers").select("id, name").in("id", ids),
    ]);

    const counts = new Map<string, { purchases: number; payments: number }>();
    const bump = (id: string | null, key: "purchases" | "payments") => {
      if (!id) return;
      const c = counts.get(id) ?? { purchases: 0, payments: 0 };
      c[key] += 1;
      counts.set(id, c);
    };
    for (const r of billed ?? []) bump(r.supplier_id, "purchases");
    for (const r of paid ?? []) bump(r.supplier_id, "payments");

    const nameOf = new Map((named ?? []).map((r: { id: string; name: string }) => [r.id, r.name]));
    const removable = ids.filter(id => !counts.has(id));
    const kept = ids
      .filter(id => counts.has(id))
      .map(id => ({ name: nameOf.get(id) ?? "", ...counts.get(id)! }));

    if (removable.length) {
      const { error } = await supabase.from("suppliers").delete().in("id", removable);
      if (error) throw new Error(error.message);
    }
    log.info("deleteMany:done", { asked: ids.length, deleted: removable.length, kept: kept.length });
    return { deleted: removable.length, kept };
  });

/** Case and space insensitive, so "Anand  Enterprises " is one supplier. */
const nameKey = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Attach a purchase bill to a supplier in the catalogue, the way a bill's
 * lines are attached to products.
 *
 * `invoices.supplier_id` has existed since the first migration and nothing
 * ever filled it in. The supplier ledger reads approved purchases as
 * `WHERE supplier_id IS NOT NULL`, so every purchase a distributor had ever
 * approved was missing from the supplier's statement and from the Payable
 * column, which showed opening balance less payments and called it a balance.
 * A customer importing suppliers by CSV saw figures that could not be right
 * and had no way to see why.
 *
 * Matching is GSTIN first, because that is identity. A name is the fallback
 * and only when exactly one supplier answers to it: two suppliers with the
 * same name is a question for a person, not a guess to make silently.
 *
 * `create` is what separates the button from the approval. Pressed on the
 * review screen it may create the supplier, because the operator is looking at
 * the bill the name came off. Approval only ever matches: a bill whose
 * supplier name was misread is better left unlinked and flagged than turned
 * into a new supplier nobody asked for.
 */
// The auth middleware hands back a generic Supabase client, and naming its
// type here would pin this helper to the generated Database type for no gain.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (t: string) => any };

export type SupplierLink = { supplier_id: string | null; created: boolean; already: boolean };

/**
 * Shared by the button and by approval, so the two can never disagree about
 * what counts as the same supplier.
 */
export async function attachSupplier(
  supabase: Db, invoiceId: string, create: boolean,
): Promise<SupplierLink> {
    const { data: inv, error: invErr } = await supabase.from("invoices")
      .select("id, org_id, supplier_id, supplier_name, supplier_gstin")
      .eq("id", invoiceId).single();
    if (invErr || !inv) throw new Error(invErr?.message ?? "Bill not found");
    if (inv.supplier_id) return { supplier_id: inv.supplier_id, created: false, already: true };

    const gstin = (inv.supplier_gstin ?? "").trim().toUpperCase() || null;
    const name = (inv.supplier_name ?? "").trim();

    let matchId: string | null = null;
    if (gstin) {
      const { data: hit } = await supabase.from("suppliers")
        .select("id").eq("org_id", inv.org_id).eq("gstin", gstin).limit(1).maybeSingle();
      matchId = hit?.id ?? null;
    }
    if (!matchId && name) {
      // Compared in memory rather than with ilike: the stored names carry the
      // spacing their old software used, and only an exact single answer counts.
      const { data: rows } = await supabase.from("suppliers")
        .select("id, name").eq("org_id", inv.org_id);
      const hits = (rows ?? []).filter((r: { name: string }) => nameKey(r.name) === nameKey(name));
      if (hits.length === 1) matchId = hits[0].id;
    }

    let created = false;
    if (!matchId) {
      if (!create) return { supplier_id: null, created: false, already: false };
      if (!name) throw new Error("This bill has no supplier name to create a supplier from");
      const { data: made, error: makeErr } = await supabase.from("suppliers").insert({
        org_id: inv.org_id,
        name,
        gstin,
        // The first two digits of a GSTIN are the state, by definition. Without
        // it the supplier arrives with no state and the first bill raised
        // against them cannot work out the tax head.
        state_code: gstin && /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : null,
      }).select("id").single();
      if (makeErr) throw new Error(makeErr.message);
      matchId = made.id;
      created = true;
    }

    const { error: linkErr } = await supabase.from("invoices")
      .update({ supplier_id: matchId }).eq("id", invoiceId);
    if (linkErr) throw new Error(linkErr.message);
    log.info("link:done", { invoiceId, supplierId: matchId, created });
    return { supplier_id: matchId, created, already: false };
}

export const linkPurchaseSupplier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ invoiceId: z.string().uuid(), create: z.boolean().default(false) }).parse(d))
  .handler(({ data, context }) => attachSupplier(context.supabase, data.invoiceId, data.create));
