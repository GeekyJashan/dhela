import { test, expect } from "@playwright/test";
import { db, e2eOrg } from "./helpers";

/**
 * An import must say when a column cannot be what it has been mapped to.
 *
 * A customer's supplier list came back with names that were single first
 * words and an address column holding "878883000000018558" on most rows.
 * Nothing between reading the file and writing it said a word about that. The
 * dry run did show the first five rows as they would be saved, which is the
 * right idea and far too small a window: a column that is wrong is wrong all
 * the way down, and five good-looking rows prove nothing.
 *
 * So the check is a proportion over the whole file, and it is the loudest
 * thing on the panel. Shaped like the file that caused it.
 */
test("a column that cannot be an address is called out before anything is written", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const sb = db();
  const org = await e2eOrg(sb);
  const s = Date.now();

  // Eighteen digits where the address should be, which is what the real file
  // had, and two rows that are genuinely addresses so the check is proving a
  // proportion rather than reacting to the first odd value.
  const rows = [
    "Name,GSTIN,Address,Pin",
    `MISREAD Calcutta ${s},29AAOFC7091B1ZC,878883000000018558,560078`,
    `MISREAD Dominic ${s},29AABCY4761C1Z9,878883000000969315,560078`,
    `MISREAD Eshwari ${s},29AEOPV8206R1Z9,878883000000018487,560078`,
    `MISREAD Madhu ${s},29AALCS7281D1ZY,878883000000205003,560078`,
    `MISREAD Porter ${s},29AAGCR8772D1ZY,878883000000018759,560078`,
    `MISREAD PowerTech ${s},29AHUPR6359Q1ZT,Peenya 2nd stage Bengaluru,560058`,
    `MISREAD Mohammad ${s},02AAACH2448G2Z2,Shed No 1-8 Electronics complex,173212`,
  ].join("\n");

  try {
    await page.goto("/import");
    await page.getByRole("radio", { name: /^Suppliers/ }).click();
    await page.getByPlaceholder(/Party Name/).fill(rows);
    await page.getByRole("button", { name: "Read the columns" }).click();
    await expect(page.getByText("Which column is which")).toBeVisible({ timeout: 60_000 });

    await page.getByRole("button", { name: "Check what will happen" }).click();

    const warning = page.getByText("Check these columns before importing");
    await expect(warning, "the dry run refuses to be quiet about it").toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.getByText(/"Address" is set to address, but 5 of 7 values have no letters in them/),
    ).toBeVisible({ timeout: 30_000 });

    // The columns that ARE right must not be accused, or the warning becomes
    // noise and people learn to click past it.
    await expect(page.getByText(/"Name" is set to name/)).toHaveCount(0);
    await expect(page.getByText(/"GSTIN" is set to gstin/)).toHaveCount(0);
    await expect(page.getByText(/"Pin" is set to pincode/)).toHaveCount(0);

    // And nothing has been written: this is still the dry run.
    const { count } = await sb
      .from("suppliers")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org)
      .like("name", `MISREAD%${s}`);
    expect(count, "a dry run writes nothing").toBe(0);
  } finally {
    await sb.from("suppliers").delete().eq("org_id", org).like("name", `MISREAD%${s}`);
  }
});
