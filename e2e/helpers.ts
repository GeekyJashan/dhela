import { expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "node:fs";

/**
 * Shared plumbing for specs that need to read or write rows directly.
 *
 * The service-role client bypasses RLS, so every query here sees EVERY
 * workspace in the database, not just the test one. A "select … limit 1" over
 * a shared table returns whatever row the database felt like returning, which
 * in practice has meant another customer's. Twice.
 *
 * So: resolve the org with e2eOrg() and filter by it. Anything that writes
 * must say whose workspace it means.
 */

function env(): Record<string, string> {
  return Object.fromEntries(
    fs.readFileSync(".env", "utf8").split("\n").filter(l => l.includes("=")).map(l => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    }),
  );
}

export function db(): SupabaseClient {
  const e = env();
  return createClient(e.SUPABASE_URL!, e.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}

/** The org behind E2E_EMAIL — the only one a test may touch. */
export async function e2eOrg(sb: SupabaseClient): Promise<string> {
  const { data } = await sb.auth.admin.listUsers({ perPage: 200 });
  const user = data.users.find(u => u.email === process.env.E2E_EMAIL);
  if (!user) throw new Error(`No user for E2E_EMAIL=${process.env.E2E_EMAIL}`);
  const { data: mem } = await sb.from("memberships")
    .select("org_id").eq("user_id", user.id).limit(1).single();
  return (mem as { org_id: string }).org_id;
}

/**
 * Open a seeded bill from the sales list.
 *
 * The list navigates on row click, and for a moment after the URL changes the
 * list is still mounted — so this waits for "Tax Invoice", which exists on the
 * bill and nowhere else, rather than for any table.
 */
export async function openSeededBill(page: Page, number = "S-9") {
  await page.goto("/sales");
  // \b so S-9 does not also match S-10.
  const row = page.getByRole("row", { name: new RegExp(`\\b${number}\\b`) }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click();
  await page.waitForURL(/\/sales\/[0-9a-f-]{36}/);
  await expect(page.getByText("Tax Invoice")).toBeVisible({ timeout: 30_000 });
}

/**
 * Open the "Bill columns" dialog from a bill.
 *
 * Columns moved into the bill screen's "More" menu when seven buttons in one
 * unwrapping row pushed "Print / Save PDF" off the side of the screen. That is
 * where a person finds it now, so this is the route the tests take too.
 */
export async function openBillColumns(page: Page) {
  await page.getByRole("button", { name: /More/ }).click();
  await page.getByRole("menuitem", { name: "Columns", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bill columns" })).toBeVisible({ timeout: 30_000 });
}
