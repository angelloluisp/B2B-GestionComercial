-- Datos de PRUEBA abundantes: 6 meses de historial de precios y stock, ventas, proformas,
-- comprobantes y clientes. Requiere la migración price_history aplicada.
-- Reemplaza SOLO el historial de precios/stock; las ventas/proformas se AGREGAN (códigos nuevos).
-- Uso: psql -v ON_ERROR_STOP=1 -f demo-rico.sql
\set ON_ERROR_STOP on
BEGIN;
SELECT setseed(0.42);

-- ---------- 1) Historial de precios y stock (6 meses) ----------
DELETE FROM "PriceHistory";
DELETE FROM "StockMovement";

DO $$
DECLARE
  p RECORD; r RECORD; f numeric[]; step numeric; trend int; m int;
  fc numeric[]; usr uuid[]; at timestamptz; val numeric; prev numeric;
  s int; n0 int; n1 int; n2 int; d int;
BEGIN
  SELECT array_agg(id) INTO usr FROM "User" WHERE role IN ('ADMIN','MANAGER') AND "isActive";
  FOR p IN SELECT id FROM "Product" WHERE "isActive" LOOP
    trend := CASE WHEN abs(hashtext(p.id::text)) % 10 < 7 THEN 1 ELSE -1 END;
    f := ARRAY[1,1,1,1,1,1]; fc := ARRAY[1,1,1,1,1,1];
    FOR m IN REVERSE 5..1 LOOP
      step := (random()*0.05+0.01) * CASE WHEN random()<0.7 THEN trend ELSE -trend END;
      f[m] := f[m+1] / (1+step);
      step := (random()*0.05+0.01) * CASE WHEN random()<0.7 THEN trend ELSE -trend END;
      fc[m] := fc[m+1] / (1+step);
    END LOOP;

    FOR r IN SELECT tier, price FROM "PriceTier" WHERE "productId"=p.id LOOP
      prev := NULL;
      FOR m IN 1..6 LOOP
        val := round(r.price * f[m], 2);
        IF m = 6 THEN val := r.price; END IF;
        IF m = 1 OR val <> prev THEN
          at := CASE WHEN m=6 THEN now() - ((2+random()*8)||' days')::interval
                     ELSE now() - ((6-m)*30)*interval '1 day' - (random()*6)*interval '1 day' END;
          INSERT INTO "PriceHistory"(id,"productId",kind,tier,"oldValue","newValue",source,"changedById","createdAt")
          VALUES (gen_random_uuid(), p.id, 'SALE_TIER', r.tier, prev, val, 'DEMO',
                  CASE WHEN m=1 THEN NULL ELSE usr[1+floor(random()*array_length(usr,1))::int] END, at);
        END IF;
        prev := val;
      END LOOP;
    END LOOP;

    FOR r IN SELECT "supplierId", "costPrice", stock FROM "SupplierProductStock" WHERE "productId"=p.id LOOP
      prev := NULL;
      FOR m IN 1..6 LOOP
        val := round(r."costPrice" * fc[m], 2);
        IF m = 6 THEN val := r."costPrice"; END IF;
        IF m = 1 OR val <> prev THEN
          at := CASE WHEN m=6 THEN now() - ((3+random()*8)||' days')::interval
                     ELSE now() - ((6-m)*30)*interval '1 day' - (random()*6 - 1)*interval '1 day' END;
          INSERT INTO "PriceHistory"(id,"productId",kind,"supplierId","oldValue","newValue",source,"changedById","createdAt")
          VALUES (gen_random_uuid(), p.id, 'COST', r."supplierId", prev, val, 'DEMO',
                  CASE WHEN m=1 THEN NULL ELSE usr[1+floor(random()*array_length(usr,1))::int] END, at);
        END IF;
        prev := val;
      END LOOP;

      -- Movimientos de stock que terminan en el stock actual
      s := r.stock;
      n0 := greatest(0, s + floor(random()*30)::int - 10);
      n1 := greatest(0, n0 + floor(random()*40)::int - 12);
      n2 := greatest(0, n1 + floor(random()*40)::int - 20);
      INSERT INTO "StockMovement"(id,"productId","supplierId","oldStock","newStock",delta,source,"changedById","createdAt") VALUES
        (gen_random_uuid(), p.id, r."supplierId", NULL, n0, n0, 'DEMO', NULL, now()-interval '175 days'),
        (gen_random_uuid(), p.id, r."supplierId", n0, n1, n1-n0, 'DEMO', usr[1+floor(random()*array_length(usr,1))::int], now()-interval '120 days'),
        (gen_random_uuid(), p.id, r."supplierId", n1, n2, n2-n1, 'DEMO', usr[1+floor(random()*array_length(usr,1))::int], now()-interval '60 days'),
        (gen_random_uuid(), p.id, r."supplierId", n2, s,  s-n2,  'DEMO', usr[1+floor(random()*array_length(usr,1))::int], now()-interval '14 days');
    END LOOP;
  END LOOP;
END $$;

-- ---------- 2) Clientes adicionales ----------
INSERT INTO "Customer"(id,type,"documentNumber",name,email,phone,address,"createdAt","updatedAt")
SELECT gen_random_uuid(),
  CASE WHEN g % 3 = 0 THEN 'BUSINESS'::"CustomerType" ELSE 'NATURAL'::"CustomerType" END,
  CASE WHEN g % 3 = 0 THEN '20' || lpad((600000000 + g*7919)::text, 9, '0') ELSE lpad((71000000 + g*10007)::text, 8, '0') END,
  CASE WHEN g % 3 = 0 THEN (ARRAY['Taller Mecánico','Mototaxis','Repuestos','Servicios Automotrices','Transportes','Comercial'])[1+g%6] || ' ' ||
                           (ARRAY['Los Andes','El Sol','Lima Norte','San Juan','Santa Rosa','La Victoria','El Rápido','Villa Sur'])[1+(g*3)%8] || ' S.A.C.'
       ELSE (ARRAY['Carlos','Luis','José','Miguel','Juan','Pedro','Jorge','Ricardo','Víctor','Manuel'])[1+g%10] || ' ' ||
            (ARRAY['Quispe','Huamán','Flores','Rojas','Mendoza','Torres','Castillo','Vargas','Ramos','Chávez'])[1+(g*7)%10] END,
  'cliente' || g || '@ejemplo.pe', '9' || lpad((10000000 + g*1237)::text, 8, '0'),
  (ARRAY['Av. Los Olivos 123','Jr. Huallaga 456','Av. Argentina 789','Av. Colonial 321','Jr. Cusco 654'])[1+g%5] || ', Lima',
  now() - (random()*200)*interval '1 day', now()
FROM generate_series(1,30) g
ON CONFLICT ("documentNumber") DO NOTHING;

-- ---------- 3) Proformas, ventas, pagos y comprobantes ----------
CREATE TEMP TABLE _ctr(k text PRIMARY KEY, v int);
INSERT INTO _ctr VALUES
  ('prof', coalesce((SELECT value FROM "SequenceCounter" WHERE key='PROF-2026'),0)),
  ('vnt',  coalesce((SELECT value FROM "SequenceCounter" WHERE key='VNT-2026'),0)),
  ('b001', 100), ('f001', 100);

CREATE FUNCTION pg_temp.price_at(pid uuid, t int, at timestamptz) RETURNS numeric LANGUAGE sql AS $f$
  SELECT coalesce(
    (SELECT "newValue" FROM "PriceHistory" WHERE "productId"=pid AND kind='SALE_TIER' AND tier=t AND "createdAt"<=at ORDER BY "createdAt" DESC LIMIT 1),
    (SELECT price FROM "PriceTier" WHERE "productId"=pid AND tier=t))
$f$;
CREATE FUNCTION pg_temp.cost_at(pid uuid, sid uuid, at timestamptz) RETURNS numeric LANGUAGE sql AS $f$
  SELECT coalesce(
    (SELECT "newValue" FROM "PriceHistory" WHERE "productId"=pid AND kind='COST' AND "supplierId"=sid AND "createdAt"<=at ORDER BY "createdAt" DESC LIMIT 1),
    (SELECT "costPrice" FROM "SupplierProductStock" WHERE "productId"=pid AND "supplierId"=sid))
$f$;

-- Crea una proforma con detalle y bitácora. status: CONVERTED | PENDING | PENDING_APPROVAL | EXPIRED | REJECTED
CREATE FUNCTION pg_temp.mk_proforma(ts timestamptz, st text, use_t3 boolean) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE
  c RECORD; sel uuid; mgr uuid; pid uuid := gen_random_uuid(); nitems int; it RECORD;
  tier int; price numeric; qty int; total numeric := 0; code text; prof_state "ProformaStatus";
BEGIN
  SELECT id, type INTO c FROM "Customer" ORDER BY random() LIMIT 1;
  SELECT id INTO sel FROM "User" WHERE role='SELLER' AND "isActive" ORDER BY random() LIMIT 1;
  IF sel IS NULL THEN SELECT id INTO sel FROM "User" WHERE "isActive" ORDER BY random() LIMIT 1; END IF;
  SELECT id INTO mgr FROM "User" WHERE role IN ('MANAGER','ADMIN') AND "isActive" ORDER BY random() LIMIT 1;
  UPDATE _ctr SET v=v+1 WHERE k='prof';
  code := 'PROF-2026-' || lpad((SELECT v FROM _ctr WHERE k='prof')::text, 4, '0');
  prof_state := st::"ProformaStatus";
  INSERT INTO "Proforma"(id,code,"customerId","sellerId","totalAmount",status,"expiresAt","createdAt","updatedAt")
    VALUES (pid, code, c.id, sel, 0, prof_state, ts + interval '2 days', ts, ts);
  tier := CASE WHEN use_t3 THEN 3 WHEN c.type='BUSINESS' AND random()<0.7 THEN 2 ELSE 1 END;
  nitems := 1 + floor(random()*4)::int;
  FOR it IN
    SELECT s."productId", s."supplierId" FROM "SupplierProductStock" s JOIN "Product" p ON p.id=s."productId"
    WHERE p."isActive" AND s.stock>0 ORDER BY random() LIMIT nitems
  LOOP
    price := pg_temp.price_at(it."productId", tier, ts);
    qty := 1 + floor(random()*CASE WHEN tier=1 THEN 3 ELSE 6 END)::int;
    INSERT INTO "ProformaDetail"(id,"proformaId","productId","supplierId",quantity,"unitPrice","priceTier",subtotal)
      VALUES (gen_random_uuid(), pid, it."productId", it."supplierId", qty, price, tier, price*qty);
    total := total + price*qty;
  END LOOP;
  UPDATE "Proforma" SET "totalAmount"=total WHERE id=pid;

  IF tier = 3 THEN
    INSERT INTO "ProformaStatusLog"(id,"proformaId",status,"changedById",reason,"createdAt")
      VALUES (gen_random_uuid(), pid, 'PENDING_APPROVAL', sel, 'Creación inicial de proforma', ts);
    IF st IN ('CONVERTED','EXPIRED') THEN
      INSERT INTO "ProformaStatusLog"(id,"proformaId",status,"changedById",reason,"createdAt")
        VALUES (gen_random_uuid(), pid, 'APPROVED', mgr, 'Aprobación gerencial de Precio 3', ts + interval '25 minutes');
    ELSIF st = 'REJECTED' THEN
      INSERT INTO "ProformaStatusLog"(id,"proformaId",status,"changedById",reason,"createdAt")
        VALUES (gen_random_uuid(), pid, 'REJECTED', mgr, 'Margen insuficiente para Precio 3', ts + interval '40 minutes');
    END IF;
  ELSE
    INSERT INTO "ProformaStatusLog"(id,"proformaId",status,"changedById",reason,"createdAt")
      VALUES (gen_random_uuid(), pid, 'PENDING', sel, 'Creación inicial de proforma', ts);
    IF st = 'REJECTED' THEN
      INSERT INTO "ProformaStatusLog"(id,"proformaId",status,"changedById",reason,"createdAt")
        VALUES (gen_random_uuid(), pid, 'REJECTED', sel, 'Desistimiento de compra en mostrador', ts + interval '1 hour');
    ELSIF st = 'EXPIRED' THEN
      INSERT INTO "ProformaStatusLog"(id,"proformaId",status,"changedById",reason,"createdAt")
        VALUES (gen_random_uuid(), pid, 'EXPIRED', sel, 'Proforma vencida sin conversión', ts + interval '2 days');
    END IF;
  END IF;
  RETURN pid;
END $f$;

-- Convierte una proforma en venta con pago y comprobante
CREATE FUNCTION pg_temp.mk_sale(pid uuid, ts timestamptz) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  pr RECORD; sid uuid := gen_random_uuid(); vcode text; inv_type "InvoiceType"; ser text; corr int; fcode text;
  r numeric := random(); meth "PaymentMethod"; total numeric; recv numeric;
BEGIN
  SELECT p.*, c.type AS ctype INTO pr FROM "Proforma" p JOIN "Customer" c ON c.id=p."customerId" WHERE p.id=pid;
  total := pr."totalAmount";
  UPDATE _ctr SET v=v+1 WHERE k='vnt';
  vcode := 'VNT-2026-' || lpad((SELECT v FROM _ctr WHERE k='vnt')::text, 5, '0');
  INSERT INTO "Sale"(id,code,"proformaId","customerId","sellerId",subtotal,"igvAmount","totalAmount","createdAt","updatedAt")
    VALUES (sid, vcode, pid, pr."customerId", pr."sellerId", round(total/1.18,2), total - round(total/1.18,2), total, ts, ts);
  INSERT INTO "SaleDetail"(id,"saleId","productId","supplierId",quantity,"unitPrice","priceTier","costPrice",subtotal)
    SELECT gen_random_uuid(), sid, d."productId", d."supplierId", d.quantity, d."unitPrice", d."priceTier",
           pg_temp.cost_at(d."productId", d."supplierId", ts), d.subtotal
    FROM "ProformaDetail" d WHERE d."proformaId"=pid;
  meth := CASE WHEN r<0.38 THEN 'CASH' WHEN r<0.60 THEN 'YAPE_PLIN' WHEN r<0.82 THEN 'CARD_POS' ELSE 'BANK_TRANSFER' END;
  recv := CASE WHEN meth='CASH' THEN ceil(total/10)*10 END;
  INSERT INTO "Payment"(id,"saleId",method,amount,"receivedAmount","changeAmount","operationCode","createdAt")
    VALUES (gen_random_uuid(), sid, meth, total, recv, CASE WHEN meth='CASH' THEN recv-total END,
            CASE WHEN meth<>'CASH' THEN 'OP' || lpad(floor(random()*999999)::text, 6, '0') END, ts);
  IF pr.ctype='BUSINESS' THEN inv_type:='FACTURA'; ser:='F001'; UPDATE _ctr SET v=v+1 WHERE k='f001'; SELECT v INTO corr FROM _ctr WHERE k='f001';
  ELSE inv_type:='BOLETA'; ser:='B001'; UPDATE _ctr SET v=v+1 WHERE k='b001'; SELECT v INTO corr FROM _ctr WHERE k='b001'; END IF;
  fcode := ser || '-' || lpad(corr::text, 7, '0');
  INSERT INTO "Invoice"(id,"saleId",type,series,correlative,"fullCode",status,"externalId","issuedAt")
    VALUES (gen_random_uuid(), sid, inv_type, ser, corr, fcode, 'ACCEPTED', 'DEMO-' || fcode, ts);
  INSERT INTO "ProformaStatusLog"(id,"proformaId",status,"changedById",reason,"createdAt")
    VALUES (gen_random_uuid(), pid, 'CONVERTED', pr."sellerId",
            'Convertida a venta exitosa con código ' || vcode || ' y comprobante ' || fcode || '.', ts + interval '10 minutes');
END $f$;

DO $$
DECLARE
  day date; n int; i int; ts timestamptz; pid uuid; total_days int := 183; dn int; w int; t3 boolean;
BEGIN
  FOR dn IN 0..total_days-1 LOOP
    day := (current_date - (total_days - dn));
    w := extract(dow FROM day)::int;
    -- Crecimiento gradual y menos movimiento en domingo
    n := floor((1.0 + 2.2 * dn::numeric / total_days) * CASE w WHEN 0 THEN 0.3 WHEN 6 THEN 1.3 WHEN 5 THEN 1.2 ELSE 1 END + random())::int;
    FOR i IN 1..n LOOP
      ts := (day::timestamp + (9 + random()*10) * interval '1 hour') AT TIME ZONE 'America/Lima';
      t3 := random() < 0.05;
      pid := pg_temp.mk_proforma(ts, 'CONVERTED', t3);
      PERFORM pg_temp.mk_sale(pid, ts + interval '15 minutes');
    END LOOP;
  END LOOP;

  -- Pendientes, por aprobar, vencidas y rechazadas
  FOR i IN 1..7 LOOP PERFORM pg_temp.mk_proforma(now() - (random()*30)*interval '1 hour', 'PENDING', false); END LOOP;
  FOR i IN 1..5 LOOP PERFORM pg_temp.mk_proforma(now() - (random()*20)*interval '1 hour', 'PENDING_APPROVAL', true); END LOOP;
  FOR i IN 1..6 LOOP PERFORM pg_temp.mk_proforma(now() - (4 + random()*40)*interval '1 day', 'EXPIRED', random()<0.2); END LOOP;
  FOR i IN 1..5 LOOP PERFORM pg_temp.mk_proforma(now() - (1 + random()*30)*interval '1 day', 'REJECTED', random()<0.4); END LOOP;
END $$;

-- Comprobantes por revisar (para la alerta del inicio)
UPDATE "Invoice" SET status='PENDING_TRANSMISSION', "externalId"=NULL
  WHERE id IN (SELECT id FROM "Invoice" WHERE "externalId" LIKE 'DEMO-%' ORDER BY "issuedAt" DESC LIMIT 4);
UPDATE "Invoice" SET status='REJECTED', "errorMessage"='Rechazado por SUNAT (dato de prueba): RUC del receptor no válido.', "externalId"=NULL
  WHERE id IN (SELECT id FROM "Invoice" WHERE status='ACCEPTED' AND "externalId" LIKE 'DEMO-%' ORDER BY "issuedAt" DESC OFFSET 6 LIMIT 2);

-- Productos por reponer (para el inicio): stock bajo el mínimo en 7 productos
UPDATE "SupplierProductStock" SET stock = 1 + floor(random()*3)::int
  WHERE id IN (SELECT s.id FROM "SupplierProductStock" s JOIN "Product" p ON p.id=s."productId"
               WHERE p."isActive" AND p."minStock">=3 ORDER BY random() LIMIT 7);
-- Mantiene coherente el último movimiento de stock con el stock actual
UPDATE "StockMovement" m SET "newStock"=s.stock, delta=s.stock-m."oldStock"
  FROM "SupplierProductStock" s
  WHERE s."productId"=m."productId" AND s."supplierId"=m."supplierId" AND m."createdAt">now()-interval '15 days' AND m.source='DEMO';

-- Contadores para que lo nuevo continúe sin chocar con lo generado
INSERT INTO "SequenceCounter"(key,value) VALUES ('PROF-2026',(SELECT v FROM _ctr WHERE k='prof'))
  ON CONFLICT (key) DO UPDATE SET value=excluded.value;
INSERT INTO "SequenceCounter"(key,value) VALUES ('VNT-2026',(SELECT v FROM _ctr WHERE k='vnt'))
  ON CONFLICT (key) DO UPDATE SET value=excluded.value;

COMMIT;
SELECT 'ventas', count(*) FROM "Sale" UNION ALL SELECT 'proformas', count(*) FROM "Proforma"
 UNION ALL SELECT 'comprobantes', count(*) FROM "Invoice" UNION ALL SELECT 'clientes', count(*) FROM "Customer"
 UNION ALL SELECT 'historial precios', count(*) FROM "PriceHistory" UNION ALL SELECT 'mov. stock', count(*) FROM "StockMovement";
