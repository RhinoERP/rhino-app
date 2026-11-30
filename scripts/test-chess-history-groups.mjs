import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";

// Runs only against an isolated, in-memory PostgreSQL. Optional module path lets
// the developer use a temporary PGlite install without touching app dependencies.
const moduleName = process.argv[2]
  ? pathToFileURL(process.argv[2]).href
  : "@electric-sql/pglite";
const { PGlite } = await import(moduleName);
const db = new PGlite();
const uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const org = uuid(1);
const otherOrg = uuid(2);
const owner = uuid(3);
const inactive = uuid(4);
const PERMISSION_DENIED = /Sin permiso/;
let checks = 0;

await test("grouped history SQL isolation and pagination", async () => {
  try {
    await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE public.organizations(id uuid PRIMARY KEY,is_active boolean NOT NULL);
    CREATE TABLE public.roles(id uuid PRIMARY KEY,organization_id uuid);
    CREATE TABLE public.permissions(id uuid PRIMARY KEY,key text);
    CREATE TABLE public.role_permissions(role_id uuid,permission_id uuid);
    CREATE TABLE public.organization_members(organization_id uuid,user_id uuid,role_id uuid,is_active boolean,is_owner boolean);
    CREATE TABLE public.suppliers(id uuid PRIMARY KEY);
    CREATE TABLE public.products(id uuid PRIMARY KEY);
    CREATE TABLE public.customers(id uuid PRIMARY KEY,organization_id uuid,business_name text,fantasy_name text);
    CREATE TABLE public.historical_sales_documents(
      id uuid PRIMARY KEY,organization_id uuid,customer_id uuid,customer_chess_code text,
      printed_number text,document_code text,document_name text,document_letter text,
      document_series integer,document_number integer,document_class text,is_fiscal boolean,
      currency text,total_amount numeric,revenue_sign smallint,document_date date,
      cancelled boolean,settlement_status text,is_reference_only boolean
    );
    ALTER TABLE public.historical_sales_documents ENABLE ROW LEVEL SECURITY;
    INSERT INTO public.organizations VALUES ('${org}',true),('${otherOrg}',true);
    INSERT INTO public.organization_members VALUES ('${org}','${owner}',null,true,true),('${org}','${inactive}',null,false,true);
    INSERT INTO public.roles VALUES ('${uuid(8)}','${org}');
    INSERT INTO public.permissions VALUES ('${uuid(9)}','sales.read.all');
    INSERT INTO public.role_permissions VALUES ('${uuid(8)}','${uuid(9)}');
    INSERT INTO public.organization_members VALUES ('${org}','${uuid(7)}','${uuid(8)}',true,false);
    INSERT INTO public.customers VALUES ('${uuid(5)}','${org}','Cliente repetido',''),('${uuid(6)}','${org}','Cliente repetido','');
  `);
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261127120000_chess_historical_purchases.sql",
          import.meta.url
        ),
        "utf8"
      )
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261130100000_chess_history_grouped_views.sql",
          import.meta.url
        ),
        "utf8"
      )
    );

    for (let i = 0; i < 29; i++) {
      const party = i < 25 ? "1" : "2";
      const reference = i === 27;
      const rowOrg = i === 28 ? otherOrg : org;
      await db.query(
        `INSERT INTO public.historical_sales_documents VALUES
      ($1,$2,$3,$4,$5,'FCVTA','Factura','A',1,$6,'SALE',true,'ARS',100,1,'2026-01-01',false,'UNVERIFIED',$7)`,
        [
          uuid(100 + i),
          rowOrg,
          party === "1" ? uuid(5) : uuid(6),
          party,
          `A 00001-${i}`,
          i,
          reference,
        ]
      );
    }
    const financialFields = [
      "gross_amount",
      "discount_amount",
      "non_taxable_amount",
      "net_taxable_amount",
      "vat_amount",
      "internal_tax_amount",
      "perception_iibb_amount",
      "perception_3337_amount",
      "perception_5329_amount",
      "municipal_tax_amount",
    ];
    for (const [i, code, supplier, amount, sign, purchaseSign] of [
      [0, "FC", "10", 100, 1, 1],
      [1, "MI", "10", -20, -1, 0],
      [2, "NC", "11", -10, -1, -1],
    ]) {
      const document = {
        ...Object.fromEntries(financialFields.map((key) => [key, 0])),
        id: uuid(200 + i),
        organization_id: org,
        source_key: `purchase-${i}`,
        company_code: "1",
        branch_code: "1",
        document_code: code,
        document_letter: "A",
        document_series: 1,
        document_number: i,
        printed_number: `${code} A 1-${i}`,
        supplier_id: null,
        supplier_chess_code: supplier,
        supplier_name: "Proveedor repetido",
        document_date: "2026-01-01",
        tax_date: "2026-01-01",
        debt_sign: sign,
        purchase_sign: purchaseSign,
        is_fiscal: code !== "MI",
        is_mipyme: false,
        currency: "ARS",
        exchange_rate: 1,
        total_amount: amount,
        payment_methods: [],
        payment_order_references: ["OP-1"],
        source_file_sha256: "hash",
        source_sheet: "Hoja1",
      };
      await db.query(
        "INSERT INTO public.historical_purchase_documents SELECT * FROM jsonb_populate_record(null::public.historical_purchase_documents,$1::jsonb)",
        [JSON.stringify(document)]
      );
    }
    await db.exec("SET ROLE authenticated");
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ]);
    const groups = async (kind, offset = 0, limit = 20, filters = {}) =>
      (
        await db.query(
          "SELECT public.get_chess_history_groups($1,$2,$3,$4,null,null,$5,$6) AS result",
          [org, kind, filters.search ?? "", filters.type ?? "", offset, limit]
        )
      ).rows[0].result;
    const documents = async (kind, keys, offset = 0, limit = 20) =>
      (
        await db.query(
          "SELECT public.get_chess_history_group_documents($1,$2,'','',null,null,$3,$4,$5) AS result",
          [org, kind, keys, offset, limit]
        )
      ).rows[0].result;

    const sales = await groups("sales");
    assert.equal(sales.totalCount, 2);
    assert.equal(sales.documentCount, 27); // reference and other organization excluded
    assert.deepEqual(
      sales.data.map((g) => g.document_count).sort((a, b) => a - b),
      [2, 25]
    );
    checks += 1;
    assert.equal((await groups("sales", 0, 1)).data.length, 1);
    assert.notEqual(
      (await groups("sales", 0, 1)).data[0].party_key,
      (await groups("sales", 1, 1)).data[0].party_key
    );
    checks += 1;
    const first = await documents("sales", ["code:1"]);
    const second = await documents("sales", ["code:1"], 20);
    assert.equal(first.totalCount, 25);
    assert.equal(first.data.length, 20);
    assert.equal(second.data.length, 5);
    assert.equal(
      new Set([...first.data, ...second.data].map((d) => d.id)).size,
      25
    );
    checks += 1;
    assert.equal(
      (await groups("sales", 0, 20, { search: "Cliente repetido" }))
        .documentCount,
      27
    );
    assert.equal(
      (await groups("sales", 0, 20, { search: "no-match" })).totalCount,
      0
    );
    checks += 1;
    const purchases = await groups("purchases");
    assert.equal(purchases.totalCount, 2); // equal names are separate supplier codes
    assert.equal(
      (await groups("purchases", 0, 20, { type: "MI" })).documentCount,
      1
    );
    checks += 1;
    const mi = (await documents("purchases", ["code:10"])).data.find(
      (d) => d.document_code === "MI"
    );
    assert.equal(mi.signed_amount, -20);
    assert.equal(mi.purchase_amount, 0);
    assert.deepEqual(mi.payment_references, ["OP-1"]);
    checks += 1;
    assert.equal((await documents("purchases", [])).totalCount, 0);
    assert.equal((await documents("purchases", null, 0, 500)).totalCount, 3);
    checks += 1;
    await assert.rejects(
      db.query("SELECT public.get_chess_history_groups($1,'sales')", [
        otherOrg,
      ]),
      PERMISSION_DENIED
    );
    checks += 1;
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      inactive,
    ]);
    await assert.rejects(groups("sales"), PERMISSION_DENIED);
    await assert.rejects(groups("purchases"), PERMISSION_DENIED);
    checks += 1;
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      uuid(999),
    ]);
    await assert.rejects(documents("sales", null), PERMISSION_DENIED);
    await assert.rejects(documents("purchases", null), PERMISSION_DENIED);
    checks += 1;
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      uuid(7),
    ]);
    assert.equal((await groups("sales")).documentCount, 27);
    await assert.rejects(groups("purchases"), PERMISSION_DENIED);
    checks += 1;
    console.log(`Grouped history SQL: ${checks} isolated checks passed`);
  } finally {
    await db.close();
  }
});
