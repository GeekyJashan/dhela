-- Attach purchase bills that were approved before anything filled supplier_id.
--
-- invoices.supplier_id has existed since the first migration and the
-- application never set it. party_ledger counts a purchase only
-- "WHERE status = 'approved' AND supplier_id IS NOT NULL", so every approved
-- purchase has been missing from the supplier's account statement and from the
-- Payable column, which has been showing opening balance less payments and
-- calling it a balance.
--
-- Two passes, deliberately conservative. A GSTIN is identity, so that match is
-- made outright. A name is matched only where exactly one supplier in the
-- workspace answers to it: suppliers_org_name_uniq only enforces uniqueness on
-- rows with no GSTIN, so two suppliers can legitimately share a name, and
-- picking one of them would be a guess written into a ledger.
--
-- Bills left unlinked after this are the ones whose supplier was never created.
-- The review screen now offers to create it from the bill.

UPDATE public.invoices i
   SET supplier_id = s.id
  FROM public.suppliers s
 WHERE i.supplier_id IS NULL
   AND s.org_id = i.org_id
   AND coalesce(s.gstin, '') <> ''
   AND upper(btrim(s.gstin)) = upper(btrim(coalesce(i.supplier_gstin, '')));

WITH keyed AS (
  SELECT id, org_id, lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) AS k
    FROM public.suppliers
), only_one AS (
  SELECT org_id, k, min(id) AS id
    FROM keyed
   GROUP BY org_id, k
  HAVING count(*) = 1
)
UPDATE public.invoices i
   SET supplier_id = o.id
  FROM only_one o
 WHERE i.supplier_id IS NULL
   AND o.org_id = i.org_id
   AND o.k = lower(regexp_replace(btrim(i.supplier_name), '\s+', ' ', 'g'));

-- The ledger reads purchases by supplier; without this it is a sequential scan
-- of every bill in the workspace for every statement opened.
CREATE INDEX IF NOT EXISTS idx_invoices_supplier
  ON public.invoices (org_id, supplier_id) WHERE supplier_id IS NOT NULL;
