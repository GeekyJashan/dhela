import { test, expect } from "@playwright/test";
import { db, e2eOrg } from "./helpers";

/**
 * A purchase bill has to reach the supplier it came from.
 *
 * invoices.supplier_id existed from the first migration and nothing ever set
 * it. party_ledger counts a purchase only where supplier_id is not null, so
 * every approved bill was missing from the supplier's statement and from the
 * Payable column, which showed opening balance less payments and called it a
 * balance. A customer who imported suppliers from a CSV saw figures that could
 * not be right, with nothing on screen to say why.
 *
 * And a supplier that came in wrong could not be corrected or removed: the
 * screen only ever inserted. Both halves are driven here through the real
 * screens, because both were reported by someone using them.
 */

const stamp = () => Date.now();

test("approving a purchase puts it on the supplier's ledger", async ({ page }) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const s = stamp();
  page.on("dialog", (d) => d.accept());

  const { data: users } = await sb.auth.admin.listUsers({ perPage: 200 });
  const uid = users.users.find((x) => x.email === process.env.E2E_EMAIL)!.id;

  let supplierId: string | null = null;
  let productId: string | null = null;
  let invoiceId: string | null = null;
  try {
    // A supplier already on the list, identified by GSTIN the way a real one is.
    const gstin = `03LINKT${String(s).slice(-4)}Z1ZQ`;
    const { data: sup } = await sb
      .from("suppliers")
      .insert({
        org_id: org,
        name: `LINKTEST TRADERS ${s}`,
        gstin,
        state_code: "03",
        opening_balance: 0,
      })
      .select("id")
      .single();
    supplierId = sup!.id;

    const { data: prod } = await sb
      .from("products")
      .insert({
        org_id: org,
        name: `LINKTEST WIDGET ${s}`,
        current_stock: 0,
        avg_cost: 0,
        gst_rate: 18,
      })
      .select("id")
      .single();
    productId = prod!.id;

    // A read bill that names that supplier but is attached to nothing, which is
    // exactly what every bill looked like before this.
    const { data: inv } = await sb
      .from("invoices")
      .insert({
        org_id: org,
        uploaded_by: uid,
        storage_path: `${org}/linktest.jpg`,
        mime_type: "image/jpeg",
        status: "review",
        extraction_engine: "ai",
        supplier_name: `LINKTEST TRADERS ${s}`,
        supplier_gstin: gstin,
        invoice_number: `LT-${s}`,
        invoice_date: new Date().toISOString().slice(0, 10),
        subtotal: 10000,
        tax_total: 1800,
        grand_total: 11800,
      })
      .select("id, supplier_id")
      .single();
    invoiceId = inv!.id;
    expect(inv!.supplier_id, "seeded unattached, like every bill before this").toBeNull();

    await sb.from("invoice_lines").insert([
      {
        invoice_id: invoiceId,
        org_id: org,
        line_no: 1,
        raw_description: `LINKTEST WIDGET ${s}`,
        matched_product_id: productId,
        quantity: 10,
        free_quantity: 0,
        rate: 1000,
        discount_pct: 0,
        gst_rate: 18,
        taxable_value: 10000,
      },
    ]);

    // The screen says so before anything is approved.
    await page.goto(`/invoices/${invoiceId}`);
    await expect(page.getByText("Not on your supplier list")).toBeVisible({ timeout: 30_000 });

    await page.getByRole("button", { name: /Approve/i }).click();

    const linked = async () => {
      const { data } = await sb
        .from("invoices")
        .select("supplier_id")
        .eq("id", invoiceId!)
        .single();
      return data!.supplier_id;
    };
    await expect
      .poll(linked, { timeout: 30_000, message: "approval matches the supplier by GSTIN" })
      .toBe(supplierId);

    // The whole point: the bill now reaches the ledger the Payable column reads.
    const payable = async () => {
      const { data } = await sb
        .from("party_balances")
        .select("balance")
        .eq("party_type", "supplier")
        .eq("party_id", supplierId!)
        .single();
      return Number(data!.balance);
    };
    await expect
      .poll(payable, { timeout: 30_000, message: "the purchase is money owed to them" })
      .toBe(11800);

    // And it is on their statement rather than only in the purchase list.
    await page.goto(`/statement?party=supplier&id=${supplierId}`);
    await expect(page.getByText(`LT-${s}`)).toBeVisible({ timeout: 30_000 });
  } finally {
    if (invoiceId) {
      await sb.from("invoice_lines").delete().eq("invoice_id", invoiceId);
      await sb.from("invoices").delete().eq("id", invoiceId);
    }
    if (productId) await sb.from("products").delete().eq("id", productId);
    if (supplierId) await sb.from("suppliers").delete().eq("id", supplierId);
  }
});

test("a bill can create the supplier it came from", async ({ page }) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const s = stamp();
  page.on("dialog", (d) => d.accept());

  const { data: users } = await sb.auth.admin.listUsers({ perPage: 200 });
  const uid = users.users.find((x) => x.email === process.env.E2E_EMAIL)!.id;

  const gstin = `03MAKES${String(s).slice(-4)}Z1ZQ`;
  let invoiceId: string | null = null;
  try {
    const { data: inv } = await sb
      .from("invoices")
      .insert({
        org_id: org,
        uploaded_by: uid,
        storage_path: `${org}/maketest.jpg`,
        mime_type: "image/jpeg",
        status: "review",
        extraction_engine: "ai",
        supplier_name: `MAKETEST AGENCIES ${s}`,
        supplier_gstin: gstin,
        invoice_number: `MK-${s}`,
        invoice_date: new Date().toISOString().slice(0, 10),
        subtotal: 5000,
        tax_total: 900,
        grand_total: 5900,
      })
      .select("id")
      .single();
    invoiceId = inv!.id;

    await page.goto(`/invoices/${invoiceId}`);
    await expect(page.getByText("Not on your supplier list")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Add to suppliers", exact: true }).click();

    const made = async () => {
      const { data } = await sb
        .from("suppliers")
        .select("id, name, gstin, state_code")
        .eq("org_id", org)
        .eq("gstin", gstin)
        .maybeSingle();
      return data;
    };
    await expect
      .poll(async () => (await made())?.name, { timeout: 30_000 })
      .toBe(`MAKETEST AGENCIES ${s}`);
    const row = await made();
    expect(row!.state_code, "the state is the GSTIN's first two digits, not a guess").toBe("03");

    const { data: after } = await sb
      .from("invoices")
      .select("supplier_id")
      .eq("id", invoiceId)
      .single();
    expect(after!.supplier_id).toBe(row!.id);

    // Pressing it again must not make a second supplier.
    await page.goto(`/invoices/${invoiceId}`);
    await expect(page.getByText("On your supplier list as")).toBeVisible({ timeout: 30_000 });
    const { count } = await sb
      .from("suppliers")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org)
      .eq("gstin", gstin);
    expect(count).toBe(1);
  } finally {
    if (invoiceId) await sb.from("invoices").delete().eq("id", invoiceId);
    await sb.from("suppliers").delete().eq("org_id", org).eq("gstin", gstin);
  }
});

test("a supplier imported wrong can be corrected, and removed", async ({ page }) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const s = stamp();
  page.on("dialog", (d) => d.accept());

  // What a bad import leaves behind: a name that is not the supplier's name.
  const gstin = `03FIXME${String(s).slice(-4)}Z1ZQ`;
  const { data: sup } = await sb
    .from("suppliers")
    .insert({
      org_id: org,
      name: `Op. Bal ${s}`,
      gstin,
      state_code: "03",
      city: "Wrongtown",
    })
    .select("id")
    .single();
  const supplierId = sup!.id;

  try {
    await page.goto("/suppliers");
    const row = page.getByRole("row", { name: new RegExp(`Op. Bal ${s}`) });
    await expect(row).toBeVisible({ timeout: 30_000 });

    await row.getByRole("button", { name: "Edit supplier" }).click();
    await expect(page.getByRole("heading", { name: "Edit supplier" })).toBeVisible({
      timeout: 30_000,
    });
    const nameBox = page.getByPlaceholder("Name", { exact: true });
    await expect(nameBox).toHaveValue(`Op. Bal ${s}`, { timeout: 30_000 });
    await nameBox.fill(`FIXED TRADERS ${s}`);
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await expect
      .poll(
        async () => {
          const { data } = await sb
            .from("suppliers")
            .select("name, city")
            .eq("id", supplierId)
            .single();
          return data!.name;
        },
        { timeout: 30_000, message: "the correction is saved" },
      )
      .toBe(`FIXED TRADERS ${s}`);

    // Editing the name must not blank the columns the list does not show.
    const { data: kept } = await sb.from("suppliers").select("city").eq("id", supplierId).single();
    expect(kept!.city, "a field the form loaded is not lost by saving it").toBe("Wrongtown");

    // And now remove it, which was impossible before.
    await page.goto("/suppliers");
    const fixed = page.getByRole("row", { name: new RegExp(`FIXED TRADERS ${s}`) });
    await expect(fixed).toBeVisible({ timeout: 30_000 });
    await fixed.getByRole("button", { name: "Delete supplier" }).click();

    await expect
      .poll(
        async () => {
          const { count } = await sb
            .from("suppliers")
            .select("id", { count: "exact", head: true })
            .eq("id", supplierId);
          return count;
        },
        { timeout: 30_000, message: "the supplier is gone" },
      )
      .toBe(0);
  } finally {
    await sb.from("suppliers").delete().eq("id", supplierId);
  }
});

test("a supplier with bills against it is not deleted, and is told why", async ({ page }) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const s = stamp();
  page.on("dialog", (d) => d.accept());

  const { data: users } = await sb.auth.admin.listUsers({ perPage: 200 });
  const uid = users.users.find((x) => x.email === process.env.E2E_EMAIL)!.id;

  const { data: sup } = await sb
    .from("suppliers")
    .insert({
      org_id: org,
      name: `HELD TRADERS ${s}`,
      gstin: `03HELDT${String(s).slice(-4)}Z1ZQ`,
      state_code: "03",
    })
    .select("id")
    .single();
  const supplierId = sup!.id;
  const { data: inv } = await sb
    .from("invoices")
    .insert({
      org_id: org,
      uploaded_by: uid,
      storage_path: `${org}/held.jpg`,
      mime_type: "image/jpeg",
      status: "approved",
      extraction_engine: "ai",
      supplier_id: supplierId,
      supplier_name: `HELD TRADERS ${s}`,
      invoice_number: `HD-${s}`,
      invoice_date: new Date().toISOString().slice(0, 10),
      grand_total: 2500,
    })
    .select("id")
    .single();
  const invoiceId = inv!.id;

  try {
    await page.goto("/suppliers");
    const row = page.getByRole("row", { name: new RegExp(`HELD TRADERS ${s}`) });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByRole("button", { name: "Delete supplier" }).click();

    // A refusal that names the reason, not a raw foreign-key error.
    await expect(page.getByText(/still has 1 purchase bill/)).toBeVisible({ timeout: 30_000 });
    const { count } = await sb
      .from("suppliers")
      .select("id", { count: "exact", head: true })
      .eq("id", supplierId);
    expect(count, "and the supplier is still there").toBe(1);
  } finally {
    await sb.from("invoices").delete().eq("id", invoiceId);
    await sb.from("suppliers").delete().eq("id", supplierId);
  }
});

test("a batch of junk suppliers goes in one go, and the ones with history stay", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const s = stamp();
  page.on("dialog", (d) => d.accept());

  const { data: users } = await sb.auth.admin.listUsers({ perPage: 200 });
  const uid = users.users.find((x) => x.email === process.env.E2E_EMAIL)!.id;

  // What a bad import leaves: a pile of rows, one of which has since been
  // billed against and must survive.
  const junk = ["Calcutta", "Dominic", "Eshwari", "Madhu"].map((n) => ({
    org_id: org,
    name: `BULK ${n} ${s}`,
    gstin: null,
    state_code: "03",
  }));
  const { data: made } = await sb.from("suppliers").insert(junk).select("id, name");
  const keepId = made!.find((r: { name: string }) => r.name.includes("Madhu"))!.id;
  const { data: inv } = await sb
    .from("invoices")
    .insert({
      org_id: org,
      uploaded_by: uid,
      storage_path: `${org}/bulk.jpg`,
      mime_type: "image/jpeg",
      status: "approved",
      extraction_engine: "ai",
      supplier_id: keepId,
      supplier_name: `BULK Madhu ${s}`,
      invoice_number: `BK-${s}`,
      invoice_date: new Date().toISOString().slice(0, 10),
      grand_total: 1500,
    })
    .select("id")
    .single();

  try {
    await page.goto("/suppliers");
    for (const n of ["Calcutta", "Dominic", "Eshwari", "Madhu"]) {
      const row = page.getByRole("row", { name: new RegExp(`BULK ${n} ${s}`) });
      await expect(row).toBeVisible({ timeout: 30_000 });
      await row.getByRole("checkbox").check();
    }
    await expect(page.getByText("4 selected")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Delete selected" }).click();

    // Three go. The one carrying a bill is kept and said so, rather than the
    // whole batch failing for its sake.
    await expect(page.getByText(/3 deleted\. 1 kept/)).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(
        async () => {
          const { count } = await sb
            .from("suppliers")
            .select("id", { count: "exact", head: true })
            .eq("org_id", org)
            .like("name", `BULK %${s}`);
          return count;
        },
        { timeout: 30_000 },
      )
      .toBe(1);
    const { data: left } = await sb
      .from("suppliers")
      .select("name")
      .eq("org_id", org)
      .like("name", `BULK %${s}`);
    expect(left![0].name, "the one that was billed against").toContain("Madhu");
  } finally {
    await sb.from("invoices").delete().eq("id", inv!.id);
    await sb.from("suppliers").delete().eq("org_id", org).like("name", `BULK %${s}`);
  }
});
