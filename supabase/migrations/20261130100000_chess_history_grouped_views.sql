-- Group by entity before pagination. Read only: no history rows are changed.
-- Check organization access once per request rather than once per voucher.
CREATE FUNCTION public.chess_history_group_rows(
  p_org uuid, p_kind text, p_search text DEFAULT '', p_type text DEFAULT '',
  p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_party_keys text[] DEFAULT NULL
) RETURNS TABLE (
  id uuid, party_key text, party_name text, printed_number text,
  document_code text, document_name text, document_date date, classification text,
  currency text, total_amount numeric, signed_amount numeric, purchase_amount numeric,
  settlement_label text, payment_references text[]
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_kind = 'sales' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.organization_members m
      JOIN public.organizations o ON o.id = m.organization_id AND o.is_active
      LEFT JOIN public.roles r ON r.id = m.role_id AND r.organization_id = m.organization_id
      LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
      LEFT JOIN public.permissions p ON p.id = rp.permission_id
      WHERE m.organization_id = p_org AND m.user_id = auth.uid() AND m.is_active
        AND (m.is_owner OR p.key IN ('organization.admin','sales.read.all','sales.manage.all'))
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Sin permiso para consultar el historial de ventas';
    END IF;
    RETURN QUERY
      SELECT d.id,
        COALESCE('code:' || d.customer_chess_code, 'unlinked'),
        COALESCE(NULLIF(c.fantasy_name,''), NULLIF(c.business_name,''), 'Cliente CHESS ' || COALESCE(d.customer_chess_code,'sin vincular')),
        COALESCE(NULLIF(d.printed_number,''), concat(d.document_letter,' ',d.document_series,'-',d.document_number)),
        d.document_code, d.document_name, d.document_date,
        (CASE WHEN d.is_fiscal THEN 'Fiscal' ELSE 'No fiscal' END) || ' · ' ||
          CASE d.document_class WHEN 'CREDIT_NOTE' THEN 'Nota de crédito' WHEN 'DEBIT_NOTE' THEN 'Nota de débito' ELSE 'Venta' END,
        d.currency, d.total_amount, d.total_amount * d.revenue_sign, NULL::numeric,
        CASE WHEN d.cancelled THEN 'Anulado' ELSE CASE d.settlement_status
          WHEN 'PAID' THEN 'Pagado' WHEN 'OPEN' THEN 'Abierto' WHEN 'PARTIAL' THEN 'Parcial'
          WHEN 'NOT_APPLICABLE' THEN 'No aplica' ELSE 'Saldo sin conciliar' END END,
        ARRAY[]::text[]
      FROM public.historical_sales_documents d
      LEFT JOIN public.customers c ON c.id = d.customer_id AND c.organization_id = d.organization_id
      WHERE d.organization_id = p_org AND NOT d.is_reference_only
        AND (p_party_keys IS NULL OR COALESCE('code:' || d.customer_chess_code,'unlinked') = ANY(p_party_keys))
        AND (COALESCE(p_type,'') = '' OR d.document_code = p_type)
        AND (p_from IS NULL OR d.document_date >= p_from)
        AND (p_to IS NULL OR d.document_date <= p_to)
        AND (COALESCE(p_search,'') = '' OR d.printed_number ILIKE '%' || p_search || '%'
          OR d.document_number::text = p_search OR d.document_code ILIKE '%' || p_search || '%'
          OR c.business_name ILIKE '%' || p_search || '%' OR c.fantasy_name ILIKE '%' || p_search || '%');
  ELSIF p_kind = 'purchases' THEN
    IF NOT public.can_read_chess_purchase_history(p_org) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Sin permiso para consultar el historial de compras';
    END IF;
    RETURN QUERY
      SELECT d.id, 'code:' || d.supplier_chess_code, d.supplier_name,
        d.printed_number, d.document_code,
        CASE d.document_code WHEN 'FC' THEN 'Factura' WHEN 'NC' THEN 'Nota de crédito'
          WHEN 'ND' THEN 'Nota de débito' WHEN 'ME' THEN 'Minuta de egreso' ELSE 'Minuta de ingreso' END,
        d.document_date,
        CASE WHEN d.is_mipyme THEN 'Fiscal · MiPyME' WHEN d.is_fiscal THEN 'Fiscal · ' || d.document_letter ELSE 'No fiscal' END,
        d.currency, d.total_amount, abs(d.total_amount) * d.debt_sign,
        abs(d.total_amount) * d.purchase_sign, 'Sin conciliar'::text, d.payment_order_references
      FROM public.historical_purchase_documents d
      WHERE d.organization_id = p_org
        AND (p_party_keys IS NULL OR 'code:' || d.supplier_chess_code = ANY(p_party_keys))
        AND (COALESCE(p_type,'') = '' OR d.document_code = p_type)
        AND (p_from IS NULL OR d.document_date >= p_from)
        AND (p_to IS NULL OR d.document_date <= p_to)
        AND (COALESCE(p_search,'') = '' OR d.supplier_name ILIKE '%' || p_search || '%'
          OR d.supplier_chess_code = p_search OR d.printed_number ILIKE '%' || p_search || '%'
          OR d.document_code ILIKE '%' || p_search || '%');
  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Tipo de historial inválido';
  END IF;
END;
$$;

CREATE FUNCTION public.get_chess_history_groups(
  p_org uuid, p_kind text, p_search text DEFAULT '', p_type text DEFAULT '',
  p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_offset integer DEFAULT 0, p_limit integer DEFAULT 20
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH groups AS MATERIALIZED (
    SELECT party_key, max(party_name) AS party_name, count(*) AS document_count
    FROM public.chess_history_group_rows(p_org,p_kind,p_search,p_type,p_from,p_to)
    GROUP BY party_key
  )
  SELECT jsonb_build_object(
    'data', COALESCE((SELECT jsonb_agg(g ORDER BY g.party_name,g.party_key) FROM (
      SELECT * FROM groups ORDER BY party_name,party_key
      OFFSET greatest(0,p_offset) LIMIT least(50,greatest(1,p_limit))
    ) g),'[]'::jsonb),
    'totalCount', (SELECT count(*) FROM groups),
    'documentCount', COALESCE((SELECT sum(document_count) FROM groups),0)
  );
$$;

CREATE FUNCTION public.get_chess_history_group_documents(
  p_org uuid, p_kind text, p_search text DEFAULT '', p_type text DEFAULT '',
  p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_party_keys text[] DEFAULT NULL,
  p_offset integer DEFAULT 0, p_limit integer DEFAULT 20
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH docs AS MATERIALIZED (
    SELECT * FROM public.chess_history_group_rows(p_org,p_kind,p_search,p_type,p_from,p_to,p_party_keys)
  )
  SELECT jsonb_build_object(
    'data', COALESCE((SELECT jsonb_agg(d ORDER BY d.document_date DESC,d.id) FROM (
      SELECT * FROM docs ORDER BY document_date DESC,id
      OFFSET greatest(0,p_offset) LIMIT least(500,greatest(1,p_limit))
    ) d),'[]'::jsonb),
    'totalCount', (SELECT count(*) FROM docs)
  );
$$;

REVOKE ALL ON FUNCTION public.chess_history_group_rows(uuid,text,text,text,date,date,text[]) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.get_chess_history_groups(uuid,text,text,text,date,date,integer,integer) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.get_chess_history_group_documents(uuid,text,text,text,date,date,text[],integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.chess_history_group_rows(uuid,text,text,text,date,date,text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_chess_history_groups(uuid,text,text,text,date,date,integer,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_chess_history_group_documents(uuid,text,text,text,date,date,text[],integer,integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
