# -*- coding: utf-8 -*-
import json, random, datetime
random.seed(20261202)

def iso(d): return d.strftime('%Y-%m-%d')

SITES = [
    {"id":"st1","name":"موقع العين السخنة","is_active":True},
    {"id":"st2","name":"موقع العلمين الجديدة","is_active":True},
    {"id":"st3","name":"موقع طريق أسوان","is_active":True},
]

SUP_NAMES = [
 "مؤسسة الأمل للمعدات","شركة النور للنقل الثقيل","الحاج محمود سالم للمعدات",
 "شركة الدلتا للمقاولات والمعدات","مكتب الشرق للمعدات","مؤسسة الصفا للتوريدات",
 "شركة الوفاء للنقل","محمد عبد العاطي للمعدات","شركة السويدي للمعدات الثقيلة","مؤسسة النيل الأزرق"
]
suppliers=[]
for i,n in enumerate(SUP_NAMES):
    suppliers.append({"id":f"sp{i+1}","name":n,"code":f"S{101+i}","phone":f"0100{random.randint(1000000,9999999)}",
      "is_active":True,"status":"نشط","is_hidden":False,"site_id":None,"notes":"","opening_balance":0})

CLI_NAMES=["شركة النيل للإنشاءات","مجموعة الدلتا للتعمير","شركة الصعيد للمقاولات","شركة الرافدين للبناء","شركة سينا للطرق"]
clients=[]
for i,n in enumerate(CLI_NAMES):
    clients.append({"id":f"cl{i+1}","name":n,"code":f"C{201+i}","phone":f"0122{random.randint(1000000,9999999)}",
      "is_active":True,"status":"نشط","site_id":None,"extract_mode":"standard" if i%2==0 else "detailed",
      "opening_money":0,"opening_quantity":0,"notes":""})

EQ_DEFS=[
 ("حفار كوماتسو PC200","حفار","hourly",380,14),
 ("حفار كاتربيلر 320","حفار","hourly",420,14),
 ("لودر كاتربيلر 950","لودر","hourly",300,14),
 ("لودر فيناري 636","لودر","hourly",280,14),
 ("قلاب مرسيدس 20 طن","قلاب","trip",520,20),
 ("قلاب مان 30 طن","قلاب","trip",700,30),
 ("بلدوزر كوماتسو D8","بلدوزر","hourly",550,14),
 ("جريدر كاتربيلر 140","جريدر","hourly",480,14),
 ("ونش 50 طن","ونش","daily",4500,14),
 ("مان لفت 18 متر","مان لفت","daily",2800,14),
 ("مولد كهرباء 500 ك.ف.أ","مولد","daily",3200,14),
 ("هراس ديناميك 12 طن","هراس","hourly",350,14),
 ("دمبر فولفو A30","دمبر","trip",950,30),
 ("عربية مياه 10 م³","عربية مياه","trip",450,10),
]
equipment=[]
for i,(typ,cat,ptype,rate,cub) in enumerate(EQ_DEFS):
    sid=f"sp{(i%10)+1}"
    equipment.append({"id":f"eq{i+1}","code":f"EQ{101+i}","name":typ.split()[0],"type":typ,
      "category":cat,"supplier_id":sid,"is_active":True,"status":"نشط","site_id":None,
      "pricing_type":ptype,"pricing_basis":ptype,"default_basis":ptype,
      "hourly_rate":rate if ptype=="hourly" else None,
      "daily_rate":rate if ptype=="daily" else None,
      "trip_rate":rate if ptype=="trip" else None,
      "route_pricing":False,"default_cubic_capacity":cub,
      "extract_label":typ,"supplier_name":next(s["name"] for s in suppliers if s["id"]==sid)})

ITEMS=[("رمل مصنع","م³",95),("زلط مدرج","م³",135),("سن 2","م³",120),("دولوميت","م³",150),("بودرة","م³",110),("ردم","م³",70)]
supply_items=[{"id":f"it{i+1}","name":n,"unit":u,"is_active":True,"status":"نشط","default_price":p} for i,(n,u,p) in enumerate(ITEMS)]

routes=[{"id":f"rt{i+1}","name":n,"is_active":True,"price":p} for i,(n,p) in enumerate([
 ("طريق العين السخنة",650),("طريق العلمين",780),("محور أسوان",900),("داخل الموقع",350)])]

tax_rates=[{"id":"tx1","name":"ضريبة 1%","rate":1,"is_active":True},{"id":"tx2","name":"معفي","rate":0,"is_active":True}]

settings=[{"key":"fuel_price","value":"15.00"},{"key":"meter_price","value":"65.00"},
          {"key":"company_name","value":"شركة النموذج للمقاولات والمعدات"},
          {"key":"extract_signer_name","value":"م. أحمد عبد الرحمن"}]

FUEL_PRICE=15.0
start=datetime.date(2026,10,18); end=datetime.date(2026,12,1)
ops=[]; oid=64000
water_eq=[e for e in equipment if e["category"]=="عربية مياه"]
work_eq=[e for e in equipment if e["category"]!="عربية مياه"]
d=start
while d<=end:
    wd=d.weekday()  # Mon=0 ... Fri=4, Sat=5, Sun=6
    base = 52 if wd in (5,6,0,1) else 44
    if wd==2: base=40
    if wd==3: base=32
    if wd==4: base=4
    n = max(0, int(random.gauss(base, base*0.18)))
    for k in range(n):
        oid+=1
        r=random.random()
        if r<0.03:
            otype="سلفة"
        elif r<0.16:
            otype="سولار"
        elif r<0.23:
            otype="مياه"
        else:
            otype="تشغيل"
        sup=random.choice(suppliers)
        if otype=="مياه":
            eq=random.choice(water_eq); sup=next(s for s in suppliers if s["id"]==eq["supplier_id"])
        else:
            cand=[e for e in work_eq if e["supplier_id"]==sup["id"]] or work_eq
            eq=random.choice(cand); sup=next(s for s in suppliers if s["id"]==eq["supplier_id"])
        cli=random.choice(clients); site=random.choice(SITES); route=random.choice(routes)
        hours=0;trips=0;cub=0;meters=0;adv=0;fuel=0;fval=0.0;opval=0.0;hourly=None;meterp=None;tripp=None
        unit="ساعة"
        if otype=="تشغيل":
            if eq["pricing_type"]=="hourly":
                hours=round(random.uniform(4,11),1); hourly=eq["hourly_rate"]; opval=round(hours*hourly,2); unit="ساعة"
            elif eq["pricing_type"]=="trip":
                trips=random.randint(3,9); tripp=eq["trip_rate"]; cub=eq["default_cubic_capacity"]; meters=trips*cub
                opval=round(trips*tripp,2); unit="نقلة"; meterp=tripp
            else:
                hours=random.choice([8,10,12]); hourly=eq["daily_rate"]; opval=round(hourly,2); unit="يومية"
            if random.random()<0.35:
                fuel=random.choice([40,60,80,100,120]); fval=round(fuel*FUEL_PRICE,2)
        elif otype=="سولار":
            fuel=random.choice([60,80,100,140,180,200]); fval=round(fuel*FUEL_PRICE,2); unit="لتر"
        elif otype=="سلفة":
            adv=random.choice([5000,10000,15000,20000,25000,40000]); unit="ج.م"
        else:
            trips=random.randint(2,6); tripp=450; cub=10; meters=trips*cub; opval=round(trips*tripp,2); unit="نقلة"
        tax=round(opval*0.01,2) if otype in ("تشغيل","مياه") else 0.0
        if otype in ("تشغيل","مياه"):
            net=round(opval-tax-fval,2)
        elif otype=="سولار":
            net=round(-fval,2)
        else:
            net=round(-adv,2)
        cval=round(opval*1.18,2) if otype in ("تشغيل","مياه") else 0.0
        ops.append({"id":oid,"operation_date":iso(d),"operation_type":otype,
          "supplier_id":sup["id"],"client_id":cli["id"] if otype in ("تشغيل","مياه") else None,
          "equipment_id":eq["id"],"site_id":site["id"],"route_id":route["id"] if trips else None,
          "quantity":round(hours if hours else trips,2),"hours":hours,"trip_count":trips,
          "cubic_capacity_used":cub,"total_meters":meters,"unit":unit,"price":hourly or tripp or 0,
          "unit_price":hourly or tripp or 0,"hourly_rate_used":hourly,"meter_price_used":meterp,
          "trip_price_used":tripp,"operation_value":opval,"fuel_liters":fuel,"fuel_value":fval,
          "tax_value":tax,"advance_amount":adv,"net_amount":net,"client_value":cval,
          "is_active":True,"notes":"","created_by":("u3" if (otype=="سولار" and random.random()<0.85) else "u2"),"created_at":iso(d)+"T09:30:00Z",
          "extract_label":eq["extract_label"],"status":"معتمدة",
          "suppliers":{"name":sup["name"]},"clients":{"name":cli["name"]} if otype in ("تشغيل","مياه") else None,
          "equipment":{"type":eq["type"],"code":eq["code"],"name":eq["name"],"pricing_type":eq["pricing_type"],"extract_label":eq["extract_label"],"category":eq["category"]},
          "haul_routes":{"name":route["name"]} if trips else None,"sites":{"name":site["name"]}})
    d+=datetime.timedelta(days=1)

supplies=[]
for i in range(34):
    dd=start+datetime.timedelta(days=random.randint(0,44))
    cli=random.choice(clients); sup=random.choice(suppliers); it=random.choice(supply_items)
    trips=random.randint(2,7); cap=random.choice([10,14,20]); meters=trips*cap
    price=it["default_price"]+random.choice([0,5,10])
    supplies.append({"id":f"su{1000+i}","supply_date":iso(dd),"client_id":cli["id"],"supplier_id":sup["id"],
      "item_id":it["id"],"trip_count":trips,"cubic_capacity":cap,"total_meters":meters,
      "price":price,"total_value":round(meters*price,2),"notes":"","is_active":True,
      "created_by":"u2","created_at":iso(dd)+"T08:00:00Z",
      "clients":{"name":cli["name"]},"supply_items":{"name":it["name"],"unit":it["unit"]},
      "suppliers":{"name":sup["name"]}})

balance_adjustments=[
 {"id":"ba1","supplier_id":"sp1","adjustment_date":"2026-11-15","amount":-3500,"reason":"خصم سولار زيادة","created_by":"u1","created_at":"2026-11-15T10:00:00Z"},
 {"id":"ba2","supplier_id":"sp4","adjustment_date":"2026-11-18","amount":2500,"reason":"تسوية فرق أسعار","created_by":"u1","created_at":"2026-11-18T10:00:00Z"},
 {"id":"ba3","supplier_id":"sp7","adjustment_date":"2026-11-22","amount":-1200,"reason":"خصم إصلاح معدة","created_by":"u1","created_at":"2026-11-22T10:00:00Z"}]

# balances
bal={}
for o in ops: bal[o["supplier_id"]]=bal.get(o["supplier_id"],0)+o["net_amount"]
supplier_balances=[]
for s in suppliers:
    b=round(bal.get(s["id"],0),2)
    adj=round(sum(a["amount"] for a in balance_adjustments if a["supplier_id"]==s["id"]),2) 
    supplier_balances.append({"id":s["id"],"supplier_id":s["id"],"supplier_name":s["name"],"name":s["name"],
      "code":s["code"],"opening_balance":0,"operations_total":b,"adjustments_total":adj,
      "balance":round(b+adj,2),"current_balance":round(b+adj,2),"is_active":True})

reviews=[]
for i,s in enumerate(suppliers[:7]):
    asof = "2026-11-20" if i%2==0 else "2026-11-13"
    rbal = round(sum(o["net_amount"] for o in ops if o["supplier_id"]==s["id"] and o["operation_date"]<=asof),2)
    if i==1: rbal = round(rbal-4500,2)   # مورد واحد بس عنده فرق حقيقي بعد الاعتماد
    reviews.append({"id":f"rv{i+1}","supplier_id":s["id"],"as_of_date":asof,
      "created_at":f"2026-11-{28-i}T10:20:00Z","created_by":"u1","balance":rbal})

audit=[]
acts=["insert","update","delete"]
for i in range(9):
    o=ops[-(i*37+5)]
    audit.append({"id":f"au{i+1}","operation_id":o["id"],"action":acts[i%3],
      "changed_at":f"2026-11-{28-i:02d}T{9+i:02d}:{10+i*3:02d}:00Z","changed_by":"u2",
      "old_data":{} if acts[i%3]=="insert" else {"hours":o["hours"],"net_amount":o["net_amount"]},
      "new_data":{} if acts[i%3]=="delete" else {"hours":o["hours"],"net_amount":o["net_amount"]},
      "user_name":"محمود سيد","operation_date":o["operation_date"]})

master_audit=[]
for i in range(7):
    master_audit.append({"id":f"ma{i+1}","table_name":["suppliers","equipment","clients"][i%3],
      "row_id":["sp1","eq1","cl1"][i%3],"action":["update","insert"][i%2],
      "changed_at":f"2026-11-{26-i:02d}T11:{20+i}:00Z","changed_by":"u1","user_name":"أحمد عبد الرحمن",
      "old_data":{"price":300},"new_data":{"price":380}})

requests=[
 {"id":41,"operation_date":"2026-11-19","operation_type":"تشغيل","supplier_id":"sp3","client_id":"cl2",
  "equipment_id":"eq5","hours":9,"trip_count":0,"operation_value":0,"net_amount":0,"status":"pending",
  "created_at":"2026-11-29T20:15:00Z","requester_name":"محمود سيد","requester_id":"u2",
  "user_seen_at":None,"decided_at":None,"reject_reason":None,"operation_id":None,
  "reason":"العملية اتعملت يوم 19 والموبايل مكنش فيه نت"},
 {"id":42,"operation_date":"2026-11-22","operation_type":"سولار","supplier_id":"sp6","client_id":None,
  "equipment_id":"eq8","fuel_liters":80,"operation_value":0,"net_amount":0,"status":"pending",
  "created_at":"2026-11-30T07:40:00Z","requester_name":"سيد علي","requester_id":"u3",
  "user_seen_at":None,"decided_at":None,"reject_reason":None,"operation_id":None,
  "reason":"تسجيل سولار متأخر"},
 {"id":39,"operation_date":"2026-11-15","operation_type":"تشغيل","supplier_id":"sp2","client_id":"cl1",
  "equipment_id":"eq2","hours":7,"operation_value":2940,"net_amount":2900,"status":"approved",
  "created_at":"2026-11-27T18:05:00Z","requester_name":"محمود سيد","requester_id":"u2",
  "user_seen_at":"2026-11-28T09:00:00Z","decided_at":"2026-11-28T08:12:00Z","reject_reason":None,
  "operation_id":64120,"reason":"العميل طلب تشغيل إضافي"},
 {"id":38,"operation_date":"2026-11-08","operation_type":"تشغيل","supplier_id":"sp4","client_id":"cl3",
  "equipment_id":"eq4","hours":14,"operation_value":3920,"net_amount":3880,"status":"rejected",
  "created_at":"2026-11-26T21:30:00Z","requester_name":"محمود سيد","requester_id":"u2",
  "user_seen_at":"2026-11-27T08:00:00Z","decided_at":"2026-11-27T07:45:00Z",
  "reject_reason":"الساعات أكبر من المسجّل في كشف الموقع","operation_id":None,"reason":"ساعات ناقصة"},
]

profiles=[
 {"id":"u1","full_name":"أحمد عبد الرحمن","role":"manager","site_id":None,"all_sites":True,"allowed_pages":None,"is_owner":True,"is_active":True,"email":"manager@demo.local"},
 {"id":"u2","full_name":"محمود سيد","role":"operations","site_id":None,"all_sites":True,"allowed_pages":None,"is_active":True,"email":"ops@demo.local"},
 {"id":"u3","full_name":"سيد علي","role":"fuel","site_id":None,"all_sites":True,"allowed_pages":None,"is_active":True,"email":"fuel@demo.local"},
 {"id":"u4","full_name":"هشام فؤاد","role":"operations","site_id":"st2","all_sites":False,"allowed_pages":["form","list","supplyForm","supplyList"],"is_active":True,"email":"ops2@demo.local"},
]

money_accounts=[{"id":"ma1","name":"الخزنة الرئيسية","kind":"cash","opening_balance":250000,"is_active":True},
                {"id":"ma2","name":"بنك مصر - حساب جاري","kind":"bank","opening_balance":820000,"is_active":True}]
money_movements=[]
for i in range(16):
    dd=start+datetime.timedelta(days=random.randint(5,44))
    acc="ma1" if i%2 else "ma2"
    inn = (i%3!=0)
    money_movements.append({"id":f"mm{i+1}","account_id":acc,"movement_date":iso(dd),
      "direction":"in" if inn else "out","is_active":True,
      "amount":random.choice([180000,240000,320000]) if inn else random.choice([15000,25000,45000,60000]),
      "description":["تحصيل من عميل","إيداع بنكي"][i%2] if inn else ["دفعة مورد","مصروف موقع","سحب نقدي"][i%3],
      "created_by":"u1","created_at":iso(dd)+"T12:00:00Z"})
operation_money_source=[{"operation_id":o["id"],"account_id":"ma1"} for o in ops if o["operation_type"]=="سلفة"][:40]
fuel_tank_settings=[{"id":"ft1","capacity_liters":20000,"low_stock_liters":4000,"opening_liters":20000,"opening_date":"2026-10-18","is_active":True}]
fuel_stock_movements=[
 {"id":"fm1","movement_date":"2026-10-18","kind":"opening","liters":20000,"unit_price":15.0,"note":"رصيد افتتاحي للخزان","is_active":True,"created_by":"u3","created_at":"2026-10-18T07:00:00Z"},
 {"id":"fm2","movement_date":"2026-10-26","kind":"purchase","liters":15000,"unit_price":15.0,"note":"توريد سولار","is_active":True,"created_by":"u3","created_at":"2026-10-26T08:00:00Z"},
 {"id":"fm3","movement_date":"2026-11-08","kind":"purchase","liters":15000,"unit_price":15.2,"note":"توريد سولار","is_active":True,"created_by":"u3","created_at":"2026-11-08T08:00:00Z"},
 {"id":"fm4","movement_date":"2026-11-21","kind":"purchase","liters":15000,"unit_price":15.4,"note":"توريد سولار","is_active":True,"created_by":"u3","created_at":"2026-11-21T08:00:00Z"},
 {"id":"fm5","movement_date":"2026-11-28","kind":"adjustment","liters":-450,"unit_price":15.0,"note":"فرق قياس الخزان","is_active":True,"created_by":"u3","created_at":"2026-11-28T18:00:00Z"},
]

equipment_price_lines=[]
for e in equipment:
    equipment_price_lines.append({"id":f"pl{e['id']}","equipment_id":e["id"],"basis":e["pricing_type"],
      "price":e["hourly_rate"] or e["daily_rate"] or e["trip_rate"],"site_id":None,
      "from_date":"2026-09-01","is_active":True,"created_by":"u1","created_at":"2026-09-01T08:00:00Z"})
supplier_equipment_rates=[]
for i,e in enumerate(equipment[:10]):
    supplier_equipment_rates.append({"id":f"sr{i+1}","supplier_id":e["supplier_id"],"equipment_id":e["id"],
      "rate":(e["hourly_rate"] or e["daily_rate"] or e["trip_rate"])+20,"basis":e["pricing_type"],
      "from_date":"2026-10-01","is_active":True})


client_prices=[{"id":"cp1","client_id":"cl1","equipment_id":"eq1","price":450,"from_date":"2026-10-01","is_active":True},
               {"id":"cp2","client_id":"cl2","equipment_id":"eq5","price":650,"from_date":"2026-10-01","is_active":True}]
client_item_prices=[{"id":"cip1","client_id":"cl1","item_id":"it1","price":110,"from_date":"2026-10-01","is_active":True}]
client_opening_money=[{"id":"com1","client_id":"cl1","amount":0,"as_of_date":"2026-10-01"}]
client_opening_quantities=[{"id":"coq1","client_id":"cl1","item_id":"it1","quantity":0,"as_of_date":"2026-10-01"}]
client_extract_openings=[{"id":"ceo1","client_id":"cl1","amount":0,"as_of_date":"2026-10-01","kind":"money"}]

notifications=[{"id":"n1","title":"طلب موافقة جديد","body":"محمود سيد بعت طلب تسجيل عملية بتاريخ 19-11-2026","kind":"approval","created_at":"2026-11-29T20:15:00Z","is_read":False,"target_role":"manager"},
               {"id":"n2","title":"دفعة بعد الاعتماد","body":"مؤسسة الأمل للمعدات اتدفع لها 15,000 بعد اعتماد الرصيد","kind":"drift","created_at":"2026-11-28T11:00:00Z","is_read":False,"target_role":"manager"},
               {"id":"n3","title":"نقص مخزون السولار","body":"المخزون أقل من الحد الأدنى","kind":"stock","created_at":"2026-11-27T09:00:00Z","is_read":True,"target_role":"manager"}]
notification_reads=[{"id":"nr1","notification_id":"n3","user_id":"u1","read_at":"2026-11-27T09:30:00Z"}]
notification_state=[]

DB={
 "sites":SITES,"suppliers":suppliers,"clients":clients,"equipment":equipment,
 "supply_items":supply_items,"haul_routes":routes,"tax_rates":tax_rates,"settings":settings,
 "operations":ops,"supplies":supplies,"supplier_balances":supplier_balances,
 "supplier_balance_reviews":reviews,"operations_audit":audit,"master_data_audit":master_audit,
 "operation_requests":requests,"profiles":profiles,"money_accounts":money_accounts,
 "money_movements":money_movements,"operation_money_source":operation_money_source,
 "fuel_tank_settings":fuel_tank_settings,"fuel_stock_movements":fuel_stock_movements,
 "equipment_price_lines":equipment_price_lines,"equipment_rates":equipment_price_lines,
 "supplier_equipment_rates":supplier_equipment_rates,"balance_adjustments":balance_adjustments,
 "client_prices":client_prices,"client_item_prices":client_item_prices,
 "client_opening_money":client_opening_money,"client_opening_quantities":client_opening_quantities,
 "client_extract_openings":client_extract_openings,"notifications":notifications,
 "notification_reads":notification_reads,"notification_state":notification_state,
 "user_sites":[],"equipment_route_rates":[],"settings_history":[],"operation_attachments":[],
 "attachments":[],"operations_audit_archive":[]
}

def clean(o):
    if isinstance(o,dict): return {k:clean(v) for k,v in o.items() if v not in (None,"",[],{})}
    if isinstance(o,list): return [clean(x) for x in o]
    return o
DB=clean(DB)
js = "// بيانات وهمية لنسخة العرض — تتولد آليًا، مفيش أي بيانات حقيقية هنا.\n"
DB = {k:v for k,v in DB.items()}
js += "export const DB = " + json.dumps(DB, ensure_ascii=False, separators=(",",":")) + "\n"
open("/tmp/b/demo/src/lib/demoData.js","w",encoding="utf-8").write(js)
print("ops",len(ops),"supplies",len(supplies),"suppliers",len(suppliers),"size",len(js))
