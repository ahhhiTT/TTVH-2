"""Build SQL that syncs Growth PIC / Support assignments from the Director's sheet.

    python3 scripts/import/sync_assignments.py "<Phân công gian hàng Growth.xlsx>" <out.sql>

Sheet "Phân công": Brand, Sàn, Mô hình, Growth PIC (chính), Growth Support, ...
Sheet "Nhân sự": Họ tên, Email đăng nhập, Vai trò, ...
Only names, brand, platform and model are read.

Stores are matched on the store name prefix (text before the first "_") + platform, so
"L'Occitane Việt Nam Hana" / Website finds its own store. People are matched by full name.

Decisions (Director, 2026-12-16):
- active people missing from "Nhân sự" are archived (left TTVH2) and their assignments closed;
- stores in the sheet but not in the system are created with a temporary id (StoreID later);
- active stores missing from the sheet are archived and their assignments closed;
- service model stays as it is in the system (sheet "E2E-CH" is not applied).
Nothing is deleted: assignments get valid_to, records get archived_at, every change is audited.
"""
import json
import re
import sys
import unicodedata

import openpyxl

SRC, OUT = sys.argv[1:3]
ACTOR = "HN081"  # the Director, who sent the sheet
PLATFORM = {"Shopee": "shopee", "TikTok": "tiktok", "Lazada": "lazada", "Website": "website"}
MODEL = {"E2E-S": "E2E - Service", "E2E-C": "E2E - Consignment", "E2E-O": "E2E - Outright", "E2E-T": "E2E - Trading"}

nfc = lambda v: unicodedata.normalize("NFC", str(v)).strip() if v not in (None, "") else None


def q(v):
    if v is None:
        return "null"
    return "'" + str(v).replace("'", "''") + "'"


def slug(s):
    s = unicodedata.normalize("NFD", s).replace("đ", "d").replace("Đ", "D").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


wb = openpyxl.load_workbook(SRC, data_only=True)
rows = []
for r in wb["Phân công"].iter_rows(min_row=2, values_only=True):
    brand, platform, model, pic, support = (nfc(x) for x in r[:5])
    if not brand:
        continue
    rows.append({
        "brand": brand,
        "platform": PLATFORM[platform],
        "model": model,
        "pic": pic,
        "support": [nfc(s) for s in (support or "").split(",") if nfc(s)],
    })
staff = [nfc(r[0]) for r in wb["Nhân sự"].iter_rows(min_row=2, values_only=True) if nfc(r[0])]

sheet = [
    {"brand": x["brand"], "platform": x["platform"], "model": x["model"], "pic": x["pic"], "support": x["support"],
     "new_id": "tmp-" + slug(f"{x['brand']}-{x['platform']}"),
     "new_brand": slug(x["brand"]),
     "new_name": f"{x['brand']}_{[k for k, v in PLATFORM.items() if v == x['platform']][0]}_{x['model']}",
     "new_model": MODEL.get(x["model"], x["model"])}
    for x in rows
]
payload = json.dumps({"rows": sheet, "staff": staff}, ensure_ascii=False)

sql = f"""
begin;
create temp table src on commit drop as select {q(payload)}::jsonb as j;

-- sheet rows resolved to stores (by name prefix + platform)
create temp table rowmap on commit drop as
select r.*, s.id as store_id
from jsonb_to_recordset((select j->'rows' from src)) as r(brand text, platform text, model text, pic text,
     support jsonb, new_id text, new_brand text, new_name text, new_model text)
left join stores s on s.archived_at is null and s.platform::text = r.platform
     and lower(trim(split_part(s.name, '_', 1))) = lower(r.brand);

-- 1. people in the sheet but not in the system: temporary id, no email yet
with ins as (
  insert into people (id, name, role, permissions, granted_store_ids, manager_id)
  select 'tmp-' || regexp_replace(translate(lower(n), 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ',
         'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd'), '[^a-z0-9]+', '-', 'g'),
         n, 'staff', '{{}}', '{{}}', {q(ACTOR)}
  from jsonb_array_elements_text((select j->'staff' from src)) n
  where not exists (select 1 from people p where p.name = n)
  returning *)
insert into audit_log (actor_id, entity, entity_id, action, before, after)
select {q(ACTOR)}, 'people', ins.id, 'create', null, to_jsonb(ins) from ins;

-- 2. new brands and stores
insert into brands (id, name)
select distinct new_brand, brand from rowmap where store_id is null
  and not exists (select 1 from brands b where b.id = new_brand or lower(b.name) = lower(brand));
insert into stores (id, brand_id, name, platform, status, service_model)
select new_id, coalesce((select b.id from brands b where lower(b.name) = lower(brand) limit 1), new_brand),
       new_name, platform::platform, 'active', new_model
from rowmap where store_id is null;
insert into audit_log (actor_id, entity, entity_id, action, before, after)
select {q(ACTOR)}, 'stores', s.id, 'create', null, to_jsonb(s) from stores s join rowmap r on r.new_id = s.id where r.store_id is null;
update rowmap set store_id = new_id where store_id is null;

-- 3. target assignments
create temp table target on commit drop as
select distinct on (p.id, r.store_id) p.id as person_id, r.store_id, x.is_primary
from rowmap r
cross join lateral (select r.pic as name, true as is_primary
                    union all select jsonb_array_elements_text(r.support), false) x
join people p on p.name = x.name and p.archived_at is null
order by p.id, r.store_id, x.is_primary desc;

-- 4. close assignments that differ from the sheet
create temp table closing on commit drop as
select a.* from store_assignments a
where a.valid_to is null and a.archived_at is null
  and not exists (select 1 from target t where t.person_id = a.person_id and t.store_id = a.store_id and t.is_primary = a.is_primary);
update store_assignments a set valid_to = current_date from closing c where a.id = c.id;
insert into audit_log (actor_id, entity, entity_id, action, before, after)
select {q(ACTOR)}, 'store_assignments', c.id::text, 'update', to_jsonb(c), jsonb_build_object('valid_to', current_date) from closing c;

-- 5. open the missing ones
with ins as (
  insert into store_assignments (person_id, store_id, workload_pct, is_primary, valid_from)
  select t.person_id, t.store_id, null, t.is_primary, current_date from target t
  where not exists (select 1 from store_assignments a where a.valid_to is null and a.archived_at is null
                    and a.person_id = t.person_id and a.store_id = t.store_id)
  returning *)
insert into audit_log (actor_id, entity, entity_id, action, before, after)
select {q(ACTOR)}, 'store_assignments', ins.id::text, 'create', null, to_jsonb(ins) from ins;

-- 6. archive stores no longer in the sheet
with arc as (
  update stores s set archived_at = now() where s.archived_at is null
    and s.id not in (select store_id from rowmap) returning s.*)
insert into audit_log (actor_id, entity, entity_id, action, before, after)
select {q(ACTOR)}, 'stores', arc.id, 'archive', jsonb_build_object('archived_at', null), jsonb_build_object('archived_at', arc.archived_at) from arc;

-- 7. archive people no longer in the sheet (the Director stays)
with arc as (
  update people p set archived_at = now() where p.archived_at is null and p.role <> 'director'
    and p.name not in (select jsonb_array_elements_text(j->'staff') from src) returning p.*)
insert into audit_log (actor_id, entity, entity_id, action, before, after)
select {q(ACTOR)}, 'people', arc.id, 'archive', jsonb_build_object('archived_at', null), jsonb_build_object('archived_at', arc.archived_at) from arc;

commit;
"""
open(OUT, "w", encoding="utf-8").write(sql)
print(f"rows {len(sheet)}, staff {len(staff)}")
