import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Search, Printer, ArrowDownWideNarrow, ArrowDownAZ, Pencil } from "lucide-react";
import { useTranslation } from "react-i18next";

export const Route = createFileRoute("/_authenticated/stock")({
  head: () => ({ meta: [{ title: "Stock — Dhela" }] }),
  component: StockPage,
});

/**
 * The count below which a row reads as "running low".
 *
 * It lives on the device, not in the database, because it is a reading aid on
 * this one screen — nothing is posted from it and no other screen reads it.
 * A distributor selling bentonite by the bag and copper rod by the piece will
 * move it around while they look; that should not be a write to the catalogue.
 */
const LOW_KEY = "dhela.stock.low";
const DEFAULT_LOW = "10";

type Filter = "all" | "low" | "out";
type Sort = "name" | "least";

const qty = (n: number) => Number(n).toLocaleString("en-IN", { maximumFractionDigits: 3 });

function StockPage() {
  const { t } = useTranslation();

  // Deliberately lean: name, code, unit and the count, nothing else. This
  // screen exists because the full catalogue row — HSN, GST, MRP, cost, group
  // discounts — is too much to read when all you want to know is what is on
  // the shelf. Fetching those columns to not show them would be the same
  // mistake one layer down.
  /*
   * Keyed under "products" on purpose. Everything that moves a count already
   * invalidates ["products"] — approving a purchase, raising a credit note,
   * editing the product itself — and react-query matches keys by prefix, so a
   * child key is refreshed by all of them without each caller having to learn
   * that this screen exists. A standalone ["stock"] key was invalidated by
   * nobody, which is how a bill could be corrected and this page carry on
   * showing the old figure.
   */
  const { data, isLoading } = useQuery({
    queryKey: ["products", "stock"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, sku, unit, current_stock")
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(timer);
  }, [q]);

  // Same as the catalogue: a rack code brought over from the old software is
  // not in the row we fetched, so the database is asked for ids that match it.
  const { data: extraHits } = useQuery({
    queryKey: ["products_extra_search", dq],
    enabled: dq.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("products_matching_extra", { _q: dq });
      if (error) throw error;
      return new Set((data ?? []).map((r: { id: string }) => r.id));
    },
  });

  const [low, setLow] = useState(DEFAULT_LOW);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LOW_KEY);
      if (saved !== null) setLow(saved);
    } catch {
      /* storage blocked — the default is fine */
    }
  }, []);
  const changeLow = (v: string) => {
    setLow(v);
    try {
      localStorage.setItem(LOW_KEY, v);
    } catch {
      /* storage blocked — it just won't be remembered */
    }
  };
  const lowAt = Number(low) || 0;

  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("name");

  const rows = (data ?? []).map((p) => ({ ...p, stock: Number(p.current_stock ?? 0) }));
  const isOut = (n: number) => n <= 0;
  const isLow = (n: number) => n > 0 && n <= lowAt;

  const counts = {
    all: rows.length,
    low: rows.filter((r) => isLow(r.stock)).length,
    out: rows.filter((r) => isOut(r.stock)).length,
  };

  const needle = dq.toLowerCase();
  const matched = rows.filter(
    (r) =>
      !dq ||
      r.name?.toLowerCase().includes(needle) ||
      r.sku?.toLowerCase().includes(needle) ||
      extraHits?.has(r.id),
  );
  const filtered = matched.filter((r) =>
    filter === "out" ? isOut(r.stock) : filter === "low" ? isLow(r.stock) : true,
  );
  // The query already came back by name, so A-Z needs no second sort.
  const visible =
    sort === "least"
      ? [...filtered].sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name))
      : filtered;

  const tiles: { key: Filter; label: string; n: number }[] = [
    { key: "all", label: t("All products"), n: counts.all },
    { key: "low", label: t("Running low"), n: counts.low },
    { key: "out", label: t("Out of stock"), n: counts.out },
  ];

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div className="max-w-md">
          <h1 className="font-display text-4xl">{t("Stock")}</h1>
          <p className="text-muted-foreground mt-1">
            {t(
              "What is on hand right now. It moves when you approve a purchase and when you issue a sales bill.",
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4 mr-2" /> {t("Print count sheet")}
          </Button>
          <Button variant="ghost" asChild>
            <Link to="/products">
              <Pencil className="h-4 w-4 mr-2" /> {t("Edit products")}
            </Link>
          </Button>
        </div>
      </div>

      {/* Printed sheets leave the screen behind, so the paper says what it is. */}
      <div className="hidden print:block">
        <h1 className="font-display text-2xl">{t("Stock")}</h1>
        <p className="text-sm text-muted-foreground">
          {new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3 print:hidden">
        {tiles.map((tile) => (
          <button
            key={tile.key}
            type="button"
            onClick={() => setFilter(tile.key)}
            className={cn(
              "rounded-lg border bg-card px-4 py-3 text-left transition-colors",
              filter === tile.key ? "border-primary bg-primary/5" : "hover:bg-muted/50",
            )}
          >
            <div
              className={cn(
                "text-2xl font-semibold tabular-nums",
                tile.key === "out" && tile.n > 0 && "text-destructive",
                tile.key === "low" && tile.n > 0 && "text-[oklch(0.45_0.09_75)]",
              )}
            >
              {tile.n}
            </div>
            <div className="text-xs text-muted-foreground">{tile.label}</div>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="relative flex-1 min-w-55">
          <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            className="pl-8"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("Search a product, SKU or rack code")}
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("Low below")}
          <Input
            type="number"
            min={0}
            className="h-9 w-20 text-right"
            value={low}
            onChange={(e) => changeLow(e.target.value)}
          />
        </label>
        <Button variant="outline" onClick={() => setSort(sort === "name" ? "least" : "name")}>
          {sort === "name" ? (
            <>
              <ArrowDownAZ className="h-4 w-4 mr-2" /> {t("A to Z")}
            </>
          ) : (
            <>
              <ArrowDownWideNarrow className="h-4 w-4 mr-2" /> {t("Least stock first")}
            </>
          )}
        </Button>
      </div>

      <Card className="print:border-0 print:shadow-none">
        <CardContent className="p-0 print:p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("Product")}</TableHead>
                <TableHead className="hidden sm:table-cell">{t("Unit")}</TableHead>
                <TableHead className="text-right">{t("In stock")}</TableHead>
                {/* A printed sheet is walked around the godown with a pen. */}
                <TableHead className="hidden print:table-cell text-right w-28">
                  {t("Counted")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="py-3">
                    <div className="font-medium">{p.name}</div>
                    {p.sku && (
                      <div className="font-mono text-xs text-muted-foreground">
                        {p.sku}
                        <span className="sm:hidden">{p.unit ? ` · ${p.unit}` : ""}</span>
                      </div>
                    )}
                    {!p.sku && p.unit && (
                      <div className="font-mono text-xs text-muted-foreground sm:hidden">
                        {p.unit}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell text-muted-foreground">
                    {p.unit || "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <span
                      className={cn(
                        "text-lg font-semibold tabular-nums",
                        isOut(p.stock) && "text-destructive",
                        isLow(p.stock) && "text-[oklch(0.45_0.09_75)]",
                      )}
                    >
                      {qty(p.stock)}
                    </span>
                    {isOut(p.stock) && (
                      <div className="text-[11px] whitespace-nowrap text-destructive print:hidden">
                        {t("Out of stock")}
                      </div>
                    )}
                    {isLow(p.stock) && (
                      <div className="text-[11px] whitespace-nowrap text-[oklch(0.45_0.09_75)] print:hidden">
                        {t("Running low")}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="hidden print:table-cell" />
                </TableRow>
              ))}
              {!isLoading && !rows.length && (
                <TableRow>
                  <TableCell colSpan={3} className="text-center py-10 text-muted-foreground">
                    {t("No products yet.")}{" "}
                    <Link to="/products" className="underline">
                      {t("Add one on Products")}
                    </Link>
                  </TableCell>
                </TableRow>
              )}
              {/* Nothing on screen is three different situations — still
                  loading, nothing matches the search, nothing is in this
                  filter — and a blank table says none of them. */}
              {!!rows.length && !visible.length && (
                <TableRow>
                  <TableCell colSpan={3} className="text-center py-10 text-muted-foreground">
                    {dq
                      ? t("Nothing matches “{{q}}”.", { q: dq })
                      : filter === "out"
                        ? t("Nothing is out of stock.")
                        : t("Nothing is running low.")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
