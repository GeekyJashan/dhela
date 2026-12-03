import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { updateOrgInvoiceProfile } from "@/lib/org.functions";
import { updateSalesBillColumns } from "@/lib/sales.functions";
import { BillColumnsDialog } from "@/components/bill-columns-dialog";
import { amountInWords } from "@/lib/pricing";
import { EwayBillButton, EwayBillStamp, type EwayInvoice } from "@/components/eway-bill";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Printer, ArrowLeft, Undo2, Pencil, Landmark, PenLine, Columns3, ScanLine, MoreHorizontal } from "lucide-react";
import { DhelaCoin } from "@/components/logo";
import { toast } from "sonner";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useTranslation } from "react-i18next";
import { describeError } from "@/lib/offline";
import {
  layoutForInvoice, headingFor, alignFor, cellValue, isCustom,
  type PrintableLine,
} from "@/lib/bill-columns";

export const Route = createFileRoute("/_authenticated/sales/$id")({
  head: () => ({ meta: [{ title: "Sales bill - Dhela" }] }),
  component: SalesInvoiceView,
});

type Org = {
  id?: string; name?: string; gstin?: string; address?: string; phone?: string;
  email?: string; state_code?: string;
  bank_name?: string; bank_account_no?: string; bank_ifsc?: string; bank_branch?: string; upi_id?: string;
  signatory_name?: string; signature_image?: string;
  show_dhela_branding?: boolean;
};

function SalesInvoiceView() {
  const { t } = useTranslation();
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const saveProfile = useServerFn(updateOrgInvoiceProfile);
  const saveColumns = useServerFn(updateSalesBillColumns);

  const { data } = useQuery({
    queryKey: ["sales_invoice", id],
    queryFn: async () => {
      const [invRes, linesRes] = await Promise.all([
        supabase.from("sales_invoices").select("*, retailer:retailers(*), org:organizations(id, name, gstin, address, phone, email, state_code, bank_name, bank_account_no, bank_ifsc, bank_branch, upi_id, signatory_name, signature_image, show_dhela_branding)").eq("id", id).single(),
        supabase.from("sales_invoice_lines").select("*").eq("sales_invoice_id", id).order("line_no"),
      ]);
      if (invRes.error) throw invRes.error;
      if (linesRes.error) throw linesRes.error;
      return { inv: invRes.data, lines: linesRes.data };
    },
  });

  const [bankOpen, setBankOpen] = useState(false);
  const [signOpen, setSignOpen] = useState(false);
  const [bank, setBank] = useState({ bank_name: "", bank_account_no: "", bank_ifsc: "", bank_branch: "", upi_id: "" });
  const [sign, setSign] = useState({ signatory_name: "", signature_image: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [savingColumns, setSavingColumns] = useState(false);

  if (!data) return <div className="p-4 sm:p-8 text-muted-foreground">{t("Loading…")}</div>;
  const { inv, lines } = data;
  const org = (inv.org ?? {}) as Org;
  const r = inv.retailer as { name?: string; gstin?: string; address?: string; state_code?: string; phone?: string; city?: string; pincode?: string };

  /*
   * What THIS bill prints, not what the workspace currently prefers. A bill
   * issued before columns were customisable stores nothing and renders the
   * original eleven, so no invoice ever changes shape after it has gone out.
   */
  const layout = layoutForInvoice((inv as { bill_columns?: unknown }).bill_columns);
  const showsExpiry = layout.columns.includes("expiry_date");
  const billFields = Object.entries(
    ((inv as { extra?: Record<string, string> | null }).extra ?? {}),
  ).filter(([, v]) => !!v);

  const hasBank = !!(org.bank_name || org.bank_account_no || org.upi_id);
  const hasSign = !!(org.signature_image || org.signatory_name);
  /** A bill printed without these is not a proper invoice, so the menu says so. */
  const setupMissing = !hasBank || !hasSign;

  const openBank = () => {
    setBank({
      bank_name: org.bank_name ?? "", bank_account_no: org.bank_account_no ?? "",
      bank_ifsc: org.bank_ifsc ?? "", bank_branch: org.bank_branch ?? "", upi_id: org.upi_id ?? "",
    });
    setBankOpen(true);
  };
  const openSign = () => {
    setSign({ signatory_name: org.signatory_name ?? "", signature_image: org.signature_image ?? "" });
    setSignOpen(true);
  };

  const persist = async (patch: Record<string, string>, close: () => void) => {
    if (savingProfile) return;
    setSavingProfile(true);
    try {
      await saveProfile({ data: patch });
      toast.success(t("Saved"));
      close();
      qc.invalidateQueries({ queryKey: ["sales_invoice", id] });
    } catch (e) { toast.error(describeError(e)); }
    finally { setSavingProfile(false); }
  };

  const onSignatureFile = async (file: File | null) => {
    if (!file) return;
    if (file.size > 300_000) { toast.error(t("Image too large — use a smaller PNG (< 300 KB)")); return; }
    const reader = new FileReader();
    reader.onload = () => setSign(s => ({ ...s, signature_image: String(reader.result) }));
    reader.readAsDataURL(file);
  };

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-6">
      {/*
        * Seven buttons in one unwrapping row pushed "Print / Save PDF" off the
        * side of the screen, which is the one thing nobody opens this page
        * without doing. So the row wraps, and the three that are not per-bill
        * work have moved into a menu: what the bill prints, and the bank and
        * signature, which are workspace settings edited from here only because
        * this is where you notice they are missing. A dot on the menu keeps
        * that noticing, since a bill printed without them is not a proper one.
        */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
        <Link to="/sales"
          className="mr-auto inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> {t("Back to sales")}
        </Link>

        {/* The actions wrap as one group, so a line that does not fit breaks
            inside the group and stays on the right rather than dropping the
            primary action to the far left of its own row. */}
        <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-1">
          <EwayBillButton invoice={inv as unknown as EwayInvoice}
            onSaved={() => qc.invalidateQueries({ queryKey: ["sales_invoice", id] })} />

          <Button variant="outline" onClick={() => navigate({ to: "/sales/new", search: { edit: id } })}>
            <Pencil className="h-4 w-4 mr-2" /> {t("Edit")}
          </Button>

          {(inv.status === "issued" || inv.status === "paid") && (
            <Link to="/returns" search={{ invoiceId: id }}>
              <Button variant="outline"><Undo2 className="h-4 w-4 mr-2" /> {t("Return items")}</Button>
            </Link>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" aria-label={t("More actions")}>
                <MoreHorizontal className="h-4 w-4" />
                <span className="ml-2 hidden sm:inline">{t("More")}</span>
                {setupMissing && <span className="ml-2 h-2 w-2 shrink-0 rounded-full bg-warning inline-block" />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem onSelect={() => setColumnsOpen(true)}>
                <Columns3 className="h-4 w-4 mr-2" /> {t("Columns")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                {t("Printed on every bill")}
              </DropdownMenuLabel>
              <DropdownMenuItem onSelect={openBank}>
                <Landmark className="h-4 w-4 mr-2" />
                {hasBank ? t("Edit bank details") : t("Add bank details")}
                {!hasBank && <span className="ml-auto h-2 w-2 rounded-full bg-warning" />}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={openSign}>
                <PenLine className="h-4 w-4 mr-2" />
                {hasSign ? t("Edit signature") : t("Add signature")}
                {!hasSign && <span className="ml-auto h-2 w-2 rounded-full bg-warning" />}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Full width on a phone so the main action gets a row of its own
              rather than a stray stair-step at the end of a wrapped line. */}
          <Button className="w-full sm:w-auto" onClick={() => window.print()}>
            <Printer className="h-4 w-4 mr-2" /> {t("Print / Save PDF")}
          </Button>
        </div>
      </div>

      <Card className="print:shadow-none print:border-0">
        <CardContent className="p-10 space-y-8 print:p-0">
          <div className="flex items-start justify-between border-b pb-6">
            <div>
              <h2 className="text-2xl font-bold">{org?.name ?? "Your Company"}</h2>
              {org?.address && <p className="text-sm text-muted-foreground mt-1 whitespace-pre-line">{org.address}</p>}
              <p className="text-sm mt-1">
                {org?.gstin && <>GSTIN: <span className="font-mono">{org.gstin}</span> · </>}
                {org?.state_code && <>State: {org.state_code} · </>}
                {org?.phone}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{t("Tax Invoice")}</p>
              <p className="text-xl font-bold">{inv.invoice_number}</p>
              <p className="text-sm">{t("Date")}: {inv.invoice_date}</p>
              {inv.due_date && <p className="text-sm">{t("Due")}: {inv.due_date}</p>}
              <Badge className="mt-2">{t(inv.status)}</Badge>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{t("Bill To")}</p>
              <p className="font-semibold">{r?.name}</p>
              {r?.address && <p className="text-sm whitespace-pre-line">{r.address}</p>}
              <p className="text-sm">{[r?.city, r?.pincode].filter(Boolean).join(" - ")}</p>
              {r?.state_code && <p className="text-sm">{t("State")}: {r.state_code}</p>}
              {r?.gstin && <p className="text-sm">GSTIN: <span className="font-mono">{r.gstin}</span></p>}
              {r?.phone && <p className="text-sm">{t("Phone")}: {r.phone}</p>}
            </div>
            <div className="text-sm">
              <p><span className="text-muted-foreground">{t("Place of supply")}:</span> {inv.place_of_supply ?? "—"}</p>
              <p><span className="text-muted-foreground">{t("Tax type")}:</span> {inv.is_interstate ? t("IGST (inter-state)") : t("CGST + SGST (intra-state)")}</p>
            </div>
          </div>

          {/* Scrolls on a phone rather than forcing the whole bill narrow;
              print has no viewport to overflow so the table lays out in full. */}
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-sm">
              <thead className="border-y bg-muted/40">
                <tr className="text-left">
                  {layout.columns.map(key => (
                    <th key={key} className={`p-2 ${alignFor(key) === "right" ? "text-right" : ""}`}>
                      {isCustom(key) ? headingFor(key, layout) : t(headingFor(key, layout))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id} className="border-b">
                    {layout.columns.map(key => (
                      <td key={key} className={cellClass(key)}>
                        {cellValue(key, l as unknown as PrintableLine, layout)}
                        {/* Expiry has always ridden under the description. It
                            keeps doing so until it is given a column of its
                            own, so switching the column on moves it rather
                            than printing it twice. */}
                        {key === "description" && !showsExpiry && l.expiry_date ? (
                          <div className="text-xs text-muted-foreground">{t("Exp")}: {l.expiry_date}</div>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {billFields.length > 0 && (
            <div className="grid grid-cols-2 gap-x-8 gap-y-1 border-t pt-4 text-sm sm:grid-cols-3">
              {billFields.map(([label, value]) => (
                <div key={label}>
                  {/* Their wording, kept verbatim — it is the word they chose
                      to print and the one the retailer will read. */}
                  <span className="text-muted-foreground">{label}: </span>
                  <span className="font-medium">{value}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <div className="w-80 text-sm space-y-1">
              <Row label={t("Subtotal")} v={inv.subtotal} />
              <Row label={t("Discount")} v={-Number(inv.discount_total ?? 0)} />
              {inv.is_interstate
                ? <Row label={t("IGST")} v={inv.igst_total} />
                : <><Row label={t("CGST")} v={inv.cgst_total} /><Row label={t("SGST")} v={inv.sgst_total} /></>}
              <Row label={t("Round off")} v={inv.round_off} />
              <div className="flex justify-between text-lg font-semibold border-t pt-2">
                <span>{t("Grand total")}</span>
                <span className="tabular-nums">₹ {Number(inv.grand_total).toLocaleString("en-IN")}</span>
              </div>
              <p className="text-xs italic text-muted-foreground pt-1">{amountInWords(Number(inv.grand_total))}</p>
            </div>
          </div>

          {/* What the reader was unsure of when this bill was read from a
              photo. print:hidden, and deliberately above the notes it used to
              be mixed into: it is a message to whoever is checking the bill,
              not to the retailer receiving it. */}
          {(inv as { import_notes?: string | null }).import_notes && (
            <div className="rounded-lg border border-amber-400/60 bg-warning/10 p-3 print:hidden">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <ScanLine className="h-3.5 w-3.5" />
                {t("What the reader was unsure of")}
              </p>
              <p className="mt-1 whitespace-pre-line text-sm">
                {(inv as { import_notes?: string | null }).import_notes}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {t("Only you can see this — it is not printed on the bill. Check these against the paper copy before issuing.")}
              </p>
            </div>
          )}

          {inv.notes && (
            <div className="border-t pt-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{t("Notes")}</p>
              <p className="text-sm whitespace-pre-line">{inv.notes}</p>
            </div>
          )}

          {(inv as unknown as EwayInvoice).ewb_no && (
            <div className="max-w-xs"><EwayBillStamp invoice={inv as unknown as EwayInvoice} /></div>
          )}

          {/* Bank details + authorized signatory */}
          <div className="border-t pt-6 grid grid-cols-2 gap-8">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{t("Bank details")}</p>
              {hasBank ? (
                <div className="text-sm space-y-0.5">
                  {org.bank_name && <p>{org.bank_name}{org.bank_branch ? `, ${org.bank_branch}` : ""}</p>}
                  {org.bank_account_no && <p>{t("A/C")}: <span className="font-mono">{org.bank_account_no}</span></p>}
                  {org.bank_ifsc && <p>{t("IFSC")}: <span className="font-mono">{org.bank_ifsc}</span></p>}
                  {org.upi_id && <p>{t("UPI")}: <span className="font-mono">{org.upi_id}</span></p>}
                </div>
              ) : (
                <Button variant="outline" size="sm" onClick={openBank} className="print:hidden">
                  <Landmark className="h-3.5 w-3.5 mr-1.5" /> {t("Add bank details")}
                </Button>
              )}
            </div>
            <div className="text-right">
              <p className="text-sm">{t("For")} {org?.name}</p>
              {org.signature_image ? (
                <img src={org.signature_image} alt="signature" className="inline-block h-16 my-1 object-contain" />
              ) : (
                <div className="h-16 my-1 flex items-center justify-end print:hidden">
                  <Button variant="outline" size="sm" onClick={openSign}>
                    <PenLine className="h-3.5 w-3.5 mr-1.5" /> {t("Add signature")}
                  </Button>
                </div>
              )}
              <p className="text-sm border-t inline-block pt-1 mt-1 min-w-[160px]">
                {org.signatory_name || ""}<br />
                <span className="text-xs text-muted-foreground">{t("Authorised Signatory")}</span>
              </p>
            </div>
          </div>

          <div className="border-t pt-4 grid grid-cols-2 gap-8 text-sm print:hidden">
            <div className="text-muted-foreground">{t("Cost of goods")}: ₹ {Number(inv.total_cost ?? 0).toLocaleString("en-IN")}</div>
            <div className="text-success text-right font-medium">{t("Profit")}: ₹ {Number(inv.total_profit ?? 0).toLocaleString("en-IN")}</div>
          </div>

          {/* Deliberately not translated. It is a name and a web address, and
              both are the same in every language.

              `!== false` rather than a truthy check: a workspace that predates
              the column reads as undefined, and the intended default is on. */}
          {org.show_dhela_branding !== false && (
            <div className="dhela-bill-mark flex items-center justify-center gap-1.5 pt-2 text-[11px] text-muted-foreground">
              <DhelaCoin size={13} idle={false} />
              <span>Billed with Dhela · dhela.in</span>
            </div>
          )}
        </CardContent>
      </Card>

      <BillColumnsDialog
        open={columnsOpen}
        onOpenChange={setColumnsOpen}
        layout={layout}
        scope="bill"
        saving={savingColumns}
        onSave={async (next) => {
          setSavingColumns(true);
          try {
            await saveColumns({ data: { id, layout: next } });
            toast.success(t("Columns updated"));
            setColumnsOpen(false);
            qc.invalidateQueries({ queryKey: ["sales_invoice", id] });
          } catch (e) { toast.error(describeError(e)); }
          finally { setSavingColumns(false); }
        }}
      />

      {/* Bank details dialog */}
      <Dialog open={bankOpen} onOpenChange={setBankOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{t("Bank details")}</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={e => { e.preventDefault(); persist(bank, () => setBankOpen(false)); }}>
            <div><Label>{t("Bank name")}</Label><Input value={bank.bank_name} onChange={e => setBank({ ...bank, bank_name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>{t("Account number")}</Label><Input value={bank.bank_account_no} onChange={e => setBank({ ...bank, bank_account_no: e.target.value })} /></div>
              <div><Label>{t("IFSC")}</Label><Input value={bank.bank_ifsc} onChange={e => setBank({ ...bank, bank_ifsc: e.target.value.toUpperCase() })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>{t("Branch")}</Label><Input value={bank.bank_branch} onChange={e => setBank({ ...bank, bank_branch: e.target.value })} /></div>
              <div><Label>{t("UPI ID")}</Label><Input value={bank.upi_id} onChange={e => setBank({ ...bank, upi_id: e.target.value })} /></div>
            </div>
            <p className="text-xs text-muted-foreground">{t("Saved on your organization — shown on every bill.")}</p>
            <DialogFooter><Button type="submit" loading={savingProfile}>{savingProfile ? t("Saving…") : t("Save")}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Signature dialog */}
      <Dialog open={signOpen} onOpenChange={setSignOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{t("Authorized signature")}</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={e => { e.preventDefault(); persist(sign, () => setSignOpen(false)); }}>
            <div><Label>{t("Signatory name")}</Label><Input placeholder={t("e.g. Proprietor / Director name")} value={sign.signatory_name} onChange={e => setSign({ ...sign, signatory_name: e.target.value })} /></div>
            <div>
              <Label>{sign.signature_image ? t("Replace signature image (PNG)") : t("Signature image (PNG)")}</Label>
              <Input type="file" accept="image/png,image/jpeg" onChange={e => onSignatureFile(e.target.files?.[0] ?? null)} />
              {sign.signature_image && <img src={sign.signature_image} alt="preview" className="h-16 mt-2 object-contain border rounded" />}
            </div>
            <p className="text-xs text-muted-foreground">{t("Upload a scan/photo of the signature on white background. Saved on your organization.")}</p>
            <DialogFooter className="items-center gap-3">
              {sign.signature_image && (
                <Button type="button" variant="ghost" className="mr-auto text-destructive"
                  onClick={() => setSign({ ...sign, signature_image: "" })}>{t("Remove image")}</Button>
              )}
              <Button type="submit" loading={savingProfile}>{savingProfile ? t("Saving…") : t("Save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Keeps each column looking exactly as the fixed table styled it. */
function cellClass(key: string) {
  const base = alignFor(key) === "right" ? "p-2 text-right tabular-nums" : "p-2";
  if (key === "hsn") return `${base} font-mono text-xs`;
  if (key === "line_total") return `${base} font-medium`;
  return base;
}

function Row({ label, v }: { label: string; v: number | string | null }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">₹ {Number(v ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
    </div>
  );
}
