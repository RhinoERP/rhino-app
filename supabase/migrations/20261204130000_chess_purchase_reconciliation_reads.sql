BEGIN;

CREATE VIEW public.historical_purchase_documents_reconciled
WITH (security_invoker = true) AS
SELECT d.*,
  COALESCE(r.status, CASE WHEN d.document_code IN ('NC','MI') THEN 'CREDIT_UNVERIFIED'
    WHEN d.total_amount = 0 THEN 'ZERO_TOTAL' ELSE 'UNVERIFIED' END) AS settlement_status,
  CASE r.status
    WHEN 'SETTLED' THEN 'Cancelado'
    WHEN 'PARTIAL' THEN 'Cancelación parcial'
    WHEN 'ZERO_TOTAL' THEN 'Total cero'
    WHEN 'CREDIT_APPLIED' THEN 'Crédito aplicado'
    WHEN 'CREDIT_PARTIAL' THEN 'Crédito parcialmente aplicado'
    WHEN 'OVERAPPLIED' THEN 'Sobreaplicado: revisar'
    WHEN 'REVIEW' THEN 'Requiere revisión'
    ELSE CASE WHEN d.document_code IN ('NC','MI') THEN 'Crédito sin aplicación verificada'
      WHEN d.total_amount = 0 THEN 'Total cero' ELSE 'Sin evidencia de cancelación' END
  END AS settlement_label,
  CASE WHEN r.status IN ('UNVERIFIED','CREDIT_UNVERIFIED','REVIEW') THEN NULL
    ELSE r.settled_amount END AS settled_amount,
  r.issued_amount, r.unexplained_amount
FROM public.historical_purchase_documents d
LEFT JOIN public.historical_purchase_reconciliations r
  ON r.organization_id=d.organization_id AND r.historical_document_id=d.id;
REVOKE ALL ON public.historical_purchase_documents_reconciled FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.historical_purchase_documents_reconciled TO authenticated,service_role;

CREATE VIEW public.historical_purchase_payment_movements
WITH (security_invoker = true) AS
SELECT a.*, o.company_code, o.supplier_chess_code, o.order_number,
  o.issue_date, o.source_status, o.currency,
  COALESCE(NULLIF(a.raw_data->'values'->>'Descripción proveedor',''),
    'Proveedor CHESS ' || o.supplier_chess_code) AS supplier_name
FROM public.historical_purchase_payment_applications a
JOIN public.historical_purchase_payment_orders o
  ON o.organization_id=a.organization_id AND o.id=a.order_id;
REVOKE ALL ON public.historical_purchase_payment_movements FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.historical_purchase_payment_movements TO authenticated,service_role;

-- Purchase-specific grouping supports settlement filters without changing sales RPC contracts.
CREATE FUNCTION public.chess_purchase_reconciled_group_rows(
  p_org uuid, p_search text DEFAULT '', p_type text DEFAULT '',
  p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_status text DEFAULT '',
  p_party_keys text[] DEFAULT NULL
) RETURNS TABLE (
  id uuid, party_key text, party_name text, printed_number text,
  document_code text, document_name text, document_date date, classification text,
  currency text, total_amount numeric, signed_amount numeric, purchase_amount numeric,
  settlement_label text, payment_references text[], settlement_status text,
  settled_amount numeric, issued_amount numeric, unexplained_amount numeric
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.can_read_chess_purchase_history(p_org) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Sin permiso para consultar el historial de compras';
  END IF;
  RETURN QUERY
  SELECT d.id, 'code:' || d.supplier_chess_code, d.supplier_name, d.printed_number,
    d.document_code,
    CASE d.document_code WHEN 'FC' THEN 'Factura' WHEN 'NC' THEN 'Nota de crédito'
      WHEN 'ND' THEN 'Nota de débito' WHEN 'ME' THEN 'Minuta de egreso' ELSE 'Minuta de ingreso' END,
    d.document_date,
    CASE WHEN d.is_mipyme THEN 'Fiscal · MiPyME' WHEN d.is_fiscal THEN 'Fiscal · ' || d.document_letter ELSE 'No fiscal' END,
    d.currency, d.total_amount, abs(d.total_amount)*d.debt_sign,
    abs(d.total_amount)*d.purchase_sign, d.settlement_label, d.payment_order_references,
    d.settlement_status, d.settled_amount, d.issued_amount, d.unexplained_amount
  FROM public.historical_purchase_documents_reconciled d
  WHERE d.organization_id=p_org
    AND (p_party_keys IS NULL OR 'code:' || d.supplier_chess_code = ANY(p_party_keys))
    AND (COALESCE(p_status,'')='' OR d.settlement_status=p_status)
    AND (COALESCE(p_type,'')='' OR d.document_code=p_type)
    AND (p_from IS NULL OR d.document_date>=p_from)
    AND (p_to IS NULL OR d.document_date<=p_to)
    AND (COALESCE(p_search,'')='' OR d.supplier_name ILIKE '%' || p_search || '%'
      OR d.supplier_chess_code=p_search OR d.printed_number ILIKE '%' || p_search || '%'
      OR d.document_code ILIKE '%' || p_search || '%');
END $$;

CREATE FUNCTION public.get_chess_purchase_history_groups(
  p_org uuid, p_search text DEFAULT '', p_type text DEFAULT '',
  p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_status text DEFAULT '',
  p_offset integer DEFAULT 0, p_limit integer DEFAULT 20
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH groups AS MATERIALIZED (
    SELECT party_key,max(party_name) AS party_name,count(*) AS document_count
    FROM public.chess_purchase_reconciled_group_rows(p_org,p_search,p_type,p_from,p_to,p_status)
    GROUP BY party_key
  ) SELECT jsonb_build_object(
    'data',COALESCE((SELECT jsonb_agg(g ORDER BY g.party_name,g.party_key) FROM (
      SELECT * FROM groups ORDER BY party_name,party_key
      OFFSET greatest(0,p_offset) LIMIT least(50,greatest(1,p_limit))
    ) g),'[]'::jsonb),
    'totalCount',(SELECT count(*) FROM groups),
    'documentCount',COALESCE((SELECT sum(document_count) FROM groups),0));
$$;

CREATE FUNCTION public.get_chess_purchase_history_group_documents(
  p_org uuid, p_search text DEFAULT '', p_type text DEFAULT '',
  p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_status text DEFAULT '',
  p_party_keys text[] DEFAULT NULL, p_offset integer DEFAULT 0, p_limit integer DEFAULT 20
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH docs AS MATERIALIZED (
    SELECT * FROM public.chess_purchase_reconciled_group_rows(p_org,p_search,p_type,p_from,p_to,p_status,p_party_keys)
  ) SELECT jsonb_build_object(
    'data',COALESCE((SELECT jsonb_agg(d ORDER BY d.document_date DESC,d.id) FROM (
      SELECT * FROM docs ORDER BY document_date DESC,id
      OFFSET greatest(0,p_offset) LIMIT least(500,greatest(1,p_limit))
    ) d),'[]'::jsonb),'totalCount',(SELECT count(*) FROM docs));
$$;

REVOKE ALL ON FUNCTION public.chess_purchase_reconciled_group_rows(uuid,text,text,date,date,text,text[]) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.get_chess_purchase_history_groups(uuid,text,text,date,date,text,integer,integer) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.get_chess_purchase_history_group_documents(uuid,text,text,date,date,text,text[],integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.chess_purchase_reconciled_group_rows(uuid,text,text,date,date,text,text[]) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_chess_purchase_history_groups(uuid,text,text,date,date,text,integer,integer) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_chess_purchase_history_group_documents(uuid,text,text,date,date,text,text[],integer,integer) TO authenticated,service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
