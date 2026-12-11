BEGIN;

-- Catálogo cerrado de códigos y descripciones; un ENUM de PostgreSQL no
-- permite asociar un código numérico a una descripción por separado.
CREATE TABLE public.credit_note_reason_codes (
  code smallint PRIMARY KEY CHECK (code BETWEEN 1 AND 28),
  description text NOT NULL UNIQUE CHECK (length(btrim(description)) > 0)
);

INSERT INTO public.credit_note_reason_codes (code, description) VALUES
  (1, 'SIN DINERO DEVOLUCION TOTAL'),
  (2, 'ERROR DEL CLIENTE'),
  (3, 'PRODUCTO EQUIVOCADO/CANTIDAD'),
  (4, 'ANULACION POR CLIENTE'),
  (5, 'RECHAZO PDV DEVOLUCION TOTAL'),
  (6, 'CERRADO DEVOLUCION TOTAL'),
  (7, 'PEDIDO DUPLICADO'),
  (8, 'DEVOLUCION DE MERCADERIA'),
  (9, 'RETIRO MERCADERIA DEVOLUCION'),
  (10, 'ERROR CARGA DEPOSITO'),
  (11, 'ERROR DESCARGA LOGISTICA'),
  (12, 'ROTURA DESCARGA LOGISTICA'),
  (13, 'ROTURA EN DEPOSITO'),
  (14, 'ABONO DE MAS'),
  (15, 'ERROR CARGA OP PRODUCTO'),
  (16, 'CLIENTE EQUIVOCADO'),
  (17, 'SIN STOCK'),
  (18, 'OMISION DE DESCUENTO'),
  (19, 'SIN CARGO'),
  (20, 'CONCEPTO AJUSTE CUENTA'),
  (21, 'REFACTURACION'),
  (22, 'PRODUCTO MAL ESTADO'),
  (23, 'SIN DINERO DEVOLUCION PARCIAL'),
  (24, 'DESCUENTO FINANCIERO'),
  (25, 'CAMBIO DIA X LOGISTICA'),
  (26, 'ERROR ELECCION TIPO COMPROBANTE'),
  (27, 'PICASSO'),
  (28, 'ERROR EN CALCULO DE PRECIOS');

REVOKE ALL ON public.credit_note_reason_codes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.credit_note_reason_codes TO authenticated, service_role;
ALTER TABLE public.credit_note_reason_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY credit_note_reason_codes_authenticated_read
  ON public.credit_note_reason_codes FOR SELECT TO authenticated
  USING (true);

-- NULL conserva las notas previas y los flujos automáticos que no eligen motivo.
ALTER TABLE public.credit_notes
  ADD COLUMN reason_code smallint
  REFERENCES public.credit_note_reason_codes(code);

COMMIT;
