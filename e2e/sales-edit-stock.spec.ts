import { test, expect } from "@playwright/test";
import { db, e2eOrg } from "./helpers";

/**
 * Editing an issued bill has to move everything the bill moved.
 *
 * Reported by a customer: they issued a bill, then corrected a quantity on it,
 * and the godown figure did not budge. Stock was deducted only on the first
 * issue — every later correction was invisible to inventory, so the stock on
 * screen drifted away from the stock on the shelf, and nothing in the app said
 * so. The same gap sat behind the order a bill was raised against and behind
 * what the retailer still owed.
 *
 * So these drive the real screens and then read the rows: a quantity raised,
 * a quantity lowered, the order rolled back to partial, and a paid bill that
 * stops being paid when it grows.
 */

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Change the first line's quantity on the edit screen and save.
 *
 * `from` is the quantity the bill currently carries, and waiting for it is the
 * point: the screen opens with a blank row and fills it in from the bill a
 * moment later, so typing too early is silently overwritten by the load and
 * the bill saves unchanged.
 */
async function editQuantityTo(
  page: import("@playwright/test").Page,
  id: string,
  from: number,
  to: number,
) {
  await page.goto(`/sales/new?edit=${id}`);
  await expect(page.getByText("This bill is already issued")).toBeVisible({ timeout: 30_000 });
  const box = page.getByLabel("Qty", { exact: true }).first();
  await expect(box, "the bill's own quantity is loaded before it is changed").toHaveValue(
    String(from),
    { timeout: 30_000 },
  );
  await box.fill(String(to));
  await expect(box).toHaveValue(String(to));
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByText("Tax Invoice")).toBeVisible({ timeout: 30_000 });
}

test("a quantity changed on an issued bill moves stock by the difference", async ({ page }) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const stamp = Date.now();

  const { data: ownOrg } = await sb
    .from("organizations")
    .select("gstin, state_code")
    .eq("id", org)
    .single();
  expect(
    ownOrg!.state_code,
    "the workspace needs its own state code before any bill can be issued",
  ).toBeTruthy();
  expect(ownOrg!.gstin, "and its own GSTIN").toBeTruthy();

  let retailerId: string | null = null;
  let productId: string | null = null;
  let invoiceId: string | null = null;
  try {
    const { data: ret } = await sb
      .from("retailers")
      .insert({
        org_id: org,
        name: `EDITSTOCK SHOP ${stamp}`,
        state_code: ownOrg!.state_code,
        category: "C",
      })
      .select("id")
      .single();
    retailerId = ret!.id;

    // Fresh product, so 100 in hand is unambiguous and avg_cost is known.
    const { data: prod } = await sb
      .from("products")
      .insert({
        org_id: org,
        name: `EDITSTOCK WIDGET ${stamp}`,
        unit: "PCS",
        current_stock: 100,
        avg_cost: 10,
        purchase_rate: 10,
        selling_rate: 100,
        gst_rate: 18,
      })
      .select("id")
      .single();
    productId = prod!.id;

    // Key and issue a bill for 10 the way a distributor does.
    await page.goto("/sales/new");
    await page.getByRole("combobox", { name: "Retailer", exact: true }).click();
    await page.getByPlaceholder(/Search, or type a new name/).fill(`EDITSTOCK SHOP ${stamp}`);
    await page.getByRole("option", { name: new RegExp(`EDITSTOCK SHOP ${stamp}`) }).click();
    await page
      .getByRole("combobox")
      .filter({ hasText: /Pick product/ })
      .first()
      .click();
    await page.getByRole("option", { name: new RegExp(`EDITSTOCK WIDGET ${stamp}`) }).click();
    await page.getByLabel("Qty", { exact: true }).first().fill("10");
    await page.getByRole("button", { name: "Issue bill", exact: true }).click();
    await page.waitForURL(/\/sales\/[0-9a-f-]{36}/, { timeout: 30_000 });
    invoiceId = page.url().split("/sales/")[1];

    const stock = async () => {
      const { data } = await sb
        .from("products")
        .select("current_stock")
        .eq("id", productId!)
        .single();
      return Number(data!.current_stock);
    };
    const bill = async () => {
      const { data } = await sb
        .from("sales_invoices")
        .select("status, total_cost, grand_total")
        .eq("id", invoiceId!)
        .single();
      return data!;
    };
    const line = async () => {
      const { data } = await sb
        .from("sales_invoice_lines")
        .select("quantity, cost_price")
        .eq("sales_invoice_id", invoiceId!)
        .single();
      return data!;
    };

    await expect.poll(stock, { timeout: 30_000, message: "issuing ships 10 of the 100" }).toBe(90);
    expect((await bill()).status).toBe("issued");
    expect(Number((await line()).cost_price), "cost locked at the weighted average").toBe(10);
    expect(Number((await bill()).total_cost)).toBe(100);

    // The edit screen says what saving will do, and does not offer to issue a
    // bill that is already issued or to turn it back into a draft.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.waitForURL(/\/sales\/new\?edit=/, { timeout: 30_000 });
    await expect(page.getByText("This bill is already issued")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Issue bill", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save draft", exact: true })).toHaveCount(0);

    // Down from 10 to 4: six units never left, so six come back.
    await editQuantityTo(page, invoiceId, 10, 4);
    await expect.poll(stock, { timeout: 30_000, message: "the correction puts 6 back" }).toBe(96);
    expect(Number((await line()).quantity)).toBe(4);
    expect((await bill()).status, "and the bill is still issued").toBe("issued");
    expect(Number((await bill()).total_cost), "cost follows the quantity").toBe(40);

    // Up from 4 to 12: eight more leave.
    await editQuantityTo(page, invoiceId, 4, 12);
    await expect
      .poll(stock, { timeout: 30_000, message: "raising the quantity ships the difference" })
      .toBe(88);
    expect(Number((await line()).quantity)).toBe(12);

    /*
     * A purchase landing in between must not restate this bill's profit. The
     * cost was locked when the bill shipped, which is what makes the profit
     * reported on it reconcile with the books.
     */
    await sb.from("products").update({ avg_cost: 99 }).eq("id", productId);
    await editQuantityTo(page, invoiceId, 12, 6);
    await expect.poll(stock, { timeout: 30_000 }).toBe(94);
    expect(Number((await line()).cost_price), "still the cost it shipped at").toBe(10);
    expect(Number((await bill()).total_cost)).toBe(60);
  } finally {
    if (invoiceId) {
      await sb.from("sales_invoice_lines").delete().eq("sales_invoice_id", invoiceId);
      await sb.from("sales_invoices").delete().eq("id", invoiceId);
    }
    if (productId) await sb.from("products").delete().eq("id", productId);
    if (retailerId) await sb.from("retailers").delete().eq("id", retailerId);
  }
});

test("the order behind a bill is re-fulfilled when the bill is corrected", async ({ page }) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const stamp = Date.now();
  // "Issue" on the list asks to confirm before it moves any stock.
  page.on("dialog", (d) => d.accept());

  const { data: ownOrg } = await sb
    .from("organizations")
    .select("state_code")
    .eq("id", org)
    .single();

  let retailerId: string | null = null;
  let productId: string | null = null;
  let orderId: string | null = null;
  let invoiceId: string | null = null;
  try {
    const { data: ret } = await sb
      .from("retailers")
      .insert({
        org_id: org,
        name: `ORDEREDIT SHOP ${stamp}`,
        state_code: ownOrg!.state_code,
        category: "C",
      })
      .select("id")
      .single();
    retailerId = ret!.id;
    const { data: prod } = await sb
      .from("products")
      .insert({
        org_id: org,
        name: `ORDEREDIT WIDGET ${stamp}`,
        unit: "PCS",
        current_stock: 100,
        avg_cost: 10,
        gst_rate: 18,
      })
      .select("id")
      .single();
    productId = prod!.id;

    const { data: order } = await sb
      .from("orders")
      .insert({
        org_id: org,
        retailer_id: retailerId,
        order_number: `OE-${stamp}`,
        order_date: today(),
        status: "pending",
      })
      .select("id")
      .single();
    orderId = order!.id;
    await sb.from("order_lines").insert({
      org_id: org,
      order_id: orderId,
      product_id: productId,
      quantity: 10,
      fulfilled_quantity: 0,
    });

    // A draft billing the whole order, issued from the list.
    const { data: inv } = await sb
      .from("sales_invoices")
      .insert({
        org_id: org,
        retailer_id: retailerId,
        order_id: orderId,
        invoice_number: `OE-${stamp}`,
        invoice_date: today(),
        status: "draft",
        is_interstate: false,
        subtotal: 1000,
        cgst_total: 90,
        sgst_total: 90,
        tax_total: 180,
        grand_total: 1180,
      })
      .select("id")
      .single();
    invoiceId = inv!.id;
    await sb.from("sales_invoice_lines").insert({
      org_id: org,
      sales_invoice_id: invoiceId,
      line_no: 1,
      product_id: productId,
      description: `ORDEREDIT WIDGET ${stamp}`,
      quantity: 10,
      rate: 100,
      gst_rate: 18,
      taxable_value: 1000,
      cgst_amount: 90,
      sgst_amount: 90,
      tax_amount: 180,
      line_total: 1180,
    });

    await page.goto("/sales");
    const row = page.getByRole("row", { name: new RegExp(`OE-${stamp}`) });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByRole("button", { name: /^Issue$/ }).click();
    await expect(row.getByText("issued")).toBeVisible({ timeout: 30_000 });

    const orderLine = async () => {
      const { data } = await sb
        .from("order_lines")
        .select("fulfilled_quantity")
        .eq("order_id", orderId!)
        .single();
      return Number(data!.fulfilled_quantity);
    };
    const orderStatus = async () => {
      const { data } = await sb.from("orders").select("status").eq("id", orderId!).single();
      return data!.status;
    };

    await expect
      .poll(orderLine, { timeout: 30_000, message: "the order is billed in full" })
      .toBe(10);
    expect(await orderStatus()).toBe("fulfilled");

    // Only 4 could be sent after all. The order is owed 6 again.
    await editQuantityTo(page, invoiceId, 10, 4);
    await expect
      .poll(orderLine, { timeout: 30_000, message: "fulfilment follows the bill" })
      .toBe(4);
    expect(await orderStatus(), "so the order is back to partial").toBe("partial");

    const { data: stock } = await sb
      .from("products")
      .select("current_stock")
      .eq("id", productId)
      .single();
    expect(Number(stock!.current_stock), "and the goods not sent are back in the godown").toBe(96);
  } finally {
    if (invoiceId) {
      await sb.from("sales_invoice_lines").delete().eq("sales_invoice_id", invoiceId);
      await sb.from("sales_invoices").delete().eq("id", invoiceId);
    }
    if (orderId) {
      await sb.from("order_lines").delete().eq("order_id", orderId);
      await sb.from("orders").delete().eq("id", orderId);
    }
    if (productId) await sb.from("products").delete().eq("id", productId);
    if (retailerId) await sb.from("retailers").delete().eq("id", retailerId);
  }
});

test("a bill that was paid in full stops being paid when it grows", async ({ page }) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const stamp = Date.now();

  const { data: ownOrg } = await sb
    .from("organizations")
    .select("state_code")
    .eq("id", org)
    .single();

  let retailerId: string | null = null;
  let productId: string | null = null;
  let invoiceId: string | null = null;
  try {
    const { data: ret } = await sb
      .from("retailers")
      .insert({
        org_id: org,
        name: `PAIDEDIT SHOP ${stamp}`,
        state_code: ownOrg!.state_code,
        category: "C",
      })
      .select("id")
      .single();
    retailerId = ret!.id;
    // Nil-rated goods, so the totals stay round and the tax head is not the
    // subject here.
    const { data: prod } = await sb
      .from("products")
      .insert({
        org_id: org,
        name: `PAIDEDIT WIDGET ${stamp}`,
        unit: "PCS",
        current_stock: 90,
        avg_cost: 10,
        gst_rate: 0,
      })
      .select("id")
      .single();
    productId = prod!.id;

    // Already issued, already settled: 10 shipped out of the 100 that were
    // there, ₹1,000 received against ₹1,000 billed.
    const { data: inv } = await sb
      .from("sales_invoices")
      .insert({
        org_id: org,
        retailer_id: retailerId,
        invoice_number: `PE-${stamp}`,
        invoice_date: today(),
        status: "issued",
        is_interstate: false,
        subtotal: 1000,
        grand_total: 1000,
        total_cost: 100,
        total_profit: 900,
        amount_paid: 1000,
        payment_status: "paid",
      })
      .select("id")
      .single();
    invoiceId = inv!.id;
    await sb.from("sales_invoice_lines").insert({
      org_id: org,
      sales_invoice_id: invoiceId,
      line_no: 1,
      product_id: productId,
      description: `PAIDEDIT WIDGET ${stamp}`,
      quantity: 10,
      rate: 100,
      gst_rate: 0,
      taxable_value: 1000,
      line_total: 1000,
      cost_price: 10,
      profit: 900,
    });

    await editQuantityTo(page, invoiceId, 10, 12);

    const settled = async () => {
      const { data } = await sb
        .from("sales_invoices")
        .select("grand_total, amount_paid, payment_status, status")
        .eq("id", invoiceId!)
        .single();
      return data!;
    };
    await expect
      .poll(async () => (await settled()).payment_status, {
        timeout: 30_000,
        message: "₹1,000 no longer covers a ₹1,200 bill",
      })
      .toBe("partial");
    const after = await settled();
    expect(Number(after.grand_total)).toBe(1200);
    expect(Number(after.amount_paid), "the receipt itself is untouched").toBe(1000);
    expect(after.status, "and the bill is still issued").toBe("issued");

    const { data: stock } = await sb
      .from("products")
      .select("current_stock")
      .eq("id", productId)
      .single();
    expect(Number(stock!.current_stock), "two more units went out").toBe(88);
  } finally {
    if (invoiceId) {
      await sb.from("sales_invoice_lines").delete().eq("sales_invoice_id", invoiceId);
      await sb.from("sales_invoices").delete().eq("id", invoiceId);
    }
    if (productId) await sb.from("products").delete().eq("id", productId);
    if (retailerId) await sb.from("retailers").delete().eq("id", retailerId);
  }
});

/**
 * Move between screens the way a distributor does, without reloading.
 *
 * A page.goto throws the cached rows away, and the cache is exactly what the
 * Stock test is about. Below the large breakpoint the sidebar is off-canvas,
 * so the menu is opened first; it closes itself on navigation.
 */
async function sidebarTo(page: import("@playwright/test").Page, label: string) {
  const menu = page.getByRole("button", { name: "Open menu" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name: label, exact: true }).click();
}

/**
 * The count a distributor actually reads has to follow the correction too.
 *
 * The server moving stock is only half of it. Saving a bill invalidated
 * nothing but the retailer list, so every screen holding a cached catalogue
 * row — Stock above all — carried on showing the figure from before the edit.
 * That is what was reported second: "the changes don't reflect here".
 *
 * So this one never reloads the page. Every hop is a sidebar click, which is
 * how the app is actually used and the only way the cache is still in play; a
 * page.goto would throw the cache away and prove nothing.
 *
 * Honest about what it can catch: cached queries also go stale on their own
 * after 30 seconds, so on a slow machine this can pass against the unfixed
 * code. It cannot fail against the fixed code, which is the direction that
 * matters.
 */
test("a corrected bill shows the new count on the Stock screen", async ({ page }) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const stamp = Date.now();

  const { data: ownOrg } = await sb
    .from("organizations")
    .select("state_code")
    .eq("id", org)
    .single();

  /** Walk to Stock through the sidebar and hand back the product's count cell. */
  const stockCell = async (name: string) => {
    await sidebarTo(page, "Stock");
    await page.waitForURL(/\/stock$/, { timeout: 30_000 });
    await page.getByPlaceholder(/Search a product/).fill(name);
    const row = page.getByRole("row", { name: new RegExp(name) });
    await expect(row).toBeVisible({ timeout: 30_000 });
    // Last cell, not a fixed index: the unit has a column of its own only
    // where there is room for one, so on a phone the count sits one across.
    return row.getByRole("cell").last();
  };

  let retailerId: string | null = null;
  let productId: string | null = null;
  let invoiceId: string | null = null;
  try {
    const { data: ret } = await sb
      .from("retailers")
      .insert({
        org_id: org,
        name: `STOCKVIEW SHOP ${stamp}`,
        state_code: ownOrg!.state_code,
        category: "C",
      })
      .select("id")
      .single();
    retailerId = ret!.id;
    const { data: prod } = await sb
      .from("products")
      .insert({
        org_id: org,
        name: `STOCKVIEW WIDGET ${stamp}`,
        unit: "PCS",
        current_stock: 100,
        avg_cost: 10,
        selling_rate: 100,
        gst_rate: 18,
      })
      .select("id")
      .single();
    productId = prod!.id;
    const name = `STOCKVIEW WIDGET ${stamp}`;

    await page.goto("/sales/new");
    await page.getByRole("combobox", { name: "Retailer", exact: true }).click();
    await page.getByPlaceholder(/Search, or type a new name/).fill(`STOCKVIEW SHOP ${stamp}`);
    await page.getByRole("option", { name: new RegExp(`STOCKVIEW SHOP ${stamp}`) }).click();
    await page
      .getByRole("combobox")
      .filter({ hasText: /Pick product/ })
      .first()
      .click();
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await page.getByLabel("Qty", { exact: true }).first().fill("10");
    await page.getByRole("button", { name: "Issue bill", exact: true }).click();
    await page.waitForURL(/\/sales\/[0-9a-f-]{36}/, { timeout: 30_000 });
    invoiceId = page.url().split("/sales/")[1];
    const { data: issued } = await sb
      .from("sales_invoices")
      .select("invoice_number")
      .eq("id", invoiceId)
      .single();
    const billNo = issued!.invoice_number as string;

    // Pin the threshold rather than inherit whatever this browser last used,
    // so "90" is the whole cell and not "90" plus a "Running low" line.
    const cell = await stockCell(name);
    await page.getByLabel("Low below").fill("10");
    await expect(cell, "ten of the hundred went out on the bill").toHaveText("90", {
      timeout: 30_000,
    });

    // Back to the bill and down to 4, all without leaving the app.
    await sidebarTo(page, "Sales");
    await page.waitForURL(/\/sales$/, { timeout: 30_000 });
    const row = page.getByRole("row", { name: new RegExp(`\\b${billNo}\\b`) }).first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.click();
    await page.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 30_000 });
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.waitForURL(/\/sales\/new\?edit=/, { timeout: 30_000 });
    await expect(page.getByText("This bill is already issued")).toBeVisible({ timeout: 30_000 });
    const box = page.getByLabel("Qty", { exact: true }).first();
    await expect(box).toHaveValue("10", { timeout: 30_000 });
    await box.fill("4");
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await page.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 30_000 });

    await expect(await stockCell(name), "six came back, and the screen says so").toHaveText("96", {
      timeout: 30_000,
    });

    const { data: after } = await sb
      .from("products")
      .select("current_stock")
      .eq("id", productId)
      .single();
    expect(Number(after!.current_stock), "and the screen agrees with the row").toBe(96);
  } finally {
    if (invoiceId) {
      await sb.from("sales_invoice_lines").delete().eq("sales_invoice_id", invoiceId);
      await sb.from("sales_invoices").delete().eq("id", invoiceId);
    }
    if (productId) await sb.from("products").delete().eq("id", productId);
    if (retailerId) await sb.from("retailers").delete().eq("id", retailerId);
  }
});
