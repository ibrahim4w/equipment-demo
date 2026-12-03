import { useState, useEffect, useRef } from "react";
import { supabase } from "../../lib/supabaseClient";
import { scopeClientsQuery, scopeOperationsQuery, scopeSuppliesQuery } from "../../utils/siteScope";

/**
 * البحث السريع المفصل.
 * بيدور في: الموردين / العملاء (بالاسم والهاتف) / المعدات / عمليات (بالبيان أو التاريخ أو أي مبلغ:
 * ساعات، سولار، دفعة، صافي) / التوريدات (بالبيان أو التاريخ أو التكعيب)
 * وبيعرض تحت كل نتيجة "موجودة فين" بالظبط مع عدد العمليات،
 * والدوس على المكان بيوديك عليه مباشرة عبر onNavigate({ view, payload }).
 */
export default function GlobalSearch({ onSelectView, onNavigate, currentUser, pages = [] }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  // رقم آخر بحث: رد بحث قديم وبطيء ماينفعش يكتب فوق نتيجة أحدث
  const searchToken = useRef(0);

  const isManager = currentUser?.role === "manager";

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Ctrl+K (أو Cmd+K) يوديك على خانة البحث من أي شاشة
  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      searchToken.current++;
      setResults([]);
      setLoading(false);
      return;
    }
    const timeout = setTimeout(() => runSearch(trimmed), 300);
    return () => clearTimeout(timeout);
  }, [query]);

  async function runSearch(term) {
    const token = ++searchToken.current;
    setLoading(true);
    try {
      // بننضّف كلمة البحث: الفواصل والأقواس والعلامات الخاصة بتكسر فلتر PostgREST (وأحيانًا بترجّع نتيجة فاضية
      // من غير خطأ). وبنقسّم الكلمات بـ % عشان «1448 عرفه» تلاقي «1448 (عرفه)».
      const words = term.replace(/[,()"\\%_*]/g, " ").split(/\s+/).filter(Boolean);
      const like = `%${words.join("%") || term.replace(/[^\p{L}\p{N}]/gu, "")}%`;

      // بحث آمن: البيان (نص) دايمًا، والمبالغ (أرقام) بس لو المستخدم كاتب رقم فعلي -
      // عمود المبلغ نوعه رقمي في القاعدة، فمينفعش نستخدم "ilike" عليه من غير تحويل نوع،
      // والتحويل ده طلع مش مدعوم في إعداد قاعدة بياناتنا فبنستخدم مطابقة تامة (eq) بدل الجزئية.
      const numericTerm = /^\d+(\.\d+)?$/.test(term) ? Number(term) : null;

      let opsQuery = supabase
        .from("operations")
        .select(
          `
          id, operation_date, operation_type, notes,
          supplier_id, client_id, equipment_id,
          hours, fuel_liters${isManager ? ", advance_amount, net_amount" : ""},
          suppliers ( name ), clients ( name ), equipment ( type )
          `
        )
        .eq("is_active", true);

      opsQuery = numericTerm
        ? opsQuery.or(
            isManager
              ? `notes.ilike.${like},net_amount.eq.${numericTerm},hours.eq.${numericTerm},fuel_liters.eq.${numericTerm},advance_amount.eq.${numericTerm}`
              : `notes.ilike.${like},hours.eq.${numericTerm},fuel_liters.eq.${numericTerm}`
          )
        : opsQuery.ilike("notes", like);

      opsQuery = scopeOperationsQuery(opsQuery, currentUser);
      opsQuery = opsQuery.order("operation_date", { ascending: false }).limit(6);

      let suppliesQuery = supabase
        .from("supplies")
        .select(
          `
          id, supply_date, trip_count, cubic_capacity, total_meters, notes,
          client_id, item_id, supply_items ( name ), clients ( name )
          `
        )
        .eq("is_active", true);

      suppliesQuery = numericTerm
        ? suppliesQuery.or(`notes.ilike.${like},total_meters.eq.${numericTerm},trip_count.eq.${numericTerm}`)
        : suppliesQuery.ilike("notes", like);

      suppliesQuery = scopeSuppliesQuery(suppliesQuery, currentUser);
      suppliesQuery = suppliesQuery.order("supply_date", { ascending: false }).limit(5);

      let clientsSearchQuery = supabase
        .from("clients")
        .select("id, name, code, phone")
        .or(`name.ilike.${like},phone.ilike.${like}`)
        .limit(5);
      clientsSearchQuery = scopeClientsQuery(clientsSearchQuery, currentUser);

      const [sup, cli, eq, ops, supplies, items] = await Promise.all([
        supabase.from("suppliers").select("id, name, code, phone").or(`name.ilike.${like},phone.ilike.${like}`).limit(5),
        clientsSearchQuery,
        supabase
          .from("equipment")
          .select("id, type, code")
          .or(`type.ilike.${like},code.ilike.${like}`)
          .limit(5),
        opsQuery,
        suppliesQuery,
        supabase.from("supply_items").select("id, name, code").or(`name.ilike.${like},code.ilike.${like}`).limit(5),
      ]);

      const suppliers = sup.data || [];
      const clients = cli.data || [];
      const equipment = eq.data || [];

      // عدّاد ظهور كل طرف في سجل العمليات والتوريدات عشان نقول "موجود فين"
      await attachPresence(suppliers, clients, equipment);

      const out = [];

      for (const it of items.data || []) {
        out.push({
          key: `item-${it.id}`,
          icon: "📦",
          title: it.name,
          subtitle: `بند توريد — كود ${it.code}`,
          places: [
            { label: "توريدات هذا البند", go: () => nav("supplyList", { itemId: it.id }) },
          ],
        });
      }

      for (const s of suppliers) {
        const byType = s._opCountByType || { "تشغيل": 0, "سولار": 0, "سلفة": 0 };
        out.push({
          key: `s-${s.id}`,
          icon: "🚜",
          title: s.name,
          subtitle: `مورد — كود ${s.code}`,
          places: [
            byType["تشغيل"] > 0 && {
              label: `عمليات التشغيل (${byType["تشغيل"]})`,
              go: () => nav("list", { supplierId: s.id, type: "تشغيل" }),
            },
            byType["سولار"] > 0 && {
              label: `السولار (${byType["سولار"]})`,
              go: () => nav("list", { supplierId: s.id, type: "سولار" }),
            },
            byType["سلفة"] > 0 && {
              label: `الدفعات (${byType["سلفة"]})`,
              go: () => nav("list", { supplierId: s.id, type: "سلفة" }),
            },
            {
              label: "كشف حساب المورد",
              go: () => nav("statement", { supplierId: s.id }),
            },
            { label: "صفحة الموردين", go: () => nav("master", { tab: "suppliers", search: s.name }) },
          ].filter(Boolean),
        });
      }

      for (const c of clients) {
        out.push({
          key: `c-${c.id}`,
          icon: "👤",
          title: c.name,
          subtitle: `عميل — كود ${c.code}`,
          places: [
            c._opCount > 0 && {
              label: `سجل العمليات (${c._opCount})`,
              go: () => nav("list", { clientId: c.id, type: "تشغيل" }),
            },
            isManager && {
              label: "كشف حساب العميل",
              go: () => nav("clientStatement", { clientId: c.id }),
            },
            isManager &&
              c._supplyCount > 0 && {
                label: `كشف توريداته (${c._supplyCount})`,
                go: () => nav("supplyList", { clientId: c.id }),
              },
            { label: "صفحة العملاء", go: () => nav("master", { tab: "clients", search: c.name }) },
          ].filter(Boolean),
        });
      }

      for (const e of equipment) {
        out.push({
          key: `e-${e.id}`,
          icon: "⚙️",
          title: e.type,
          subtitle: `معدة — كود ${e.code}${e._opCount ? ` — ${e._opCount} عملية` : ""}`,
          places: [
            e._opCount > 0 && {
              label: `سجل العمليات (${e._opCount})`,
              go: () => nav("list", { equipmentId: e.id, type: "تشغيل" }),
            },
            isManager && {
              label: "تغيير سعر المعدة",
              go: () => nav("master", { tab: "equipment", search: e.type, priceEquipmentId: e.id }),
            },
            { label: "صفحة المعدات", go: () => nav("master", { tab: "equipment", search: e.type }) },
          ].filter(Boolean),
        });
      }

      for (const o of ops.data || []) {
        out.push({
          key: `o-${o.id}`,
          icon: "📋",
          title:
            o.notes ||
            (isManager
              ? `${o.operation_type} — ${Number(o.net_amount ?? 0).toLocaleString("ar-EG")} جنيه`
              : `${o.operation_type} — ${o.operation_date}`),
          subtitle: `${o.operation_type} — ${o.operation_date} — ${o.clients?.name || o.suppliers?.name || o.equipment?.type || ""}`,
          places: [
            {
              label: "فتح العملية",
              go: () => nav("list", { operationId: o.id }),
            },
            {
              label: "فتح يومها في السجل",
              go: () => nav("list", { date: o.operation_date }),
            },
            o.supplier_id && {
              label: `كشف حساب ${o.suppliers?.name || "المورد"}`,
              go: () => nav("statement", { supplierId: o.supplier_id }),
            },
            isManager &&
              o.client_id && {
                label: `كشف حساب ${o.clients?.name || "العميل"}`,
                go: () => nav("clientStatement", { clientId: o.client_id }),
              },
          ].filter(Boolean),
        });
      }

      for (const s of supplies.data || []) {
        out.push({
          key: `sup-${s.id}`,
          icon: "🚚",
          title: s.supply_items?.name || "توريد",
          subtitle: `توريد — ${s.supply_date} — ${s.clients?.name || ""} — ${s.total_meters ? `${s.total_meters} م³` : ""}`,
          places: [
            {
              label: "فتح التوريد",
              go: () => nav("supplyList", { supplyId: s.id }),
            },
            s.client_id && {
              label: `كشف توريدات ${s.clients?.name || "العميل"}`,
              go: () => nav("supplyList", { clientId: s.client_id }),
            },
            { label: "سجل التوريدات", go: () => nav("supplyList", null) },
          ].filter(Boolean),
        });
      }

      if (token !== searchToken.current) return;
      setResults(out);
      setOpen(true);
    } catch (err) {
      console.error("Search failed:", err);
      if (token === searchToken.current) setResults([]);
    } finally {
      if (token === searchToken.current) setLoading(false);
    }
  }

  // عدّاد ظهور كل طرف في العمليات والتوريدات. بنعدّ في قاعدة البيانات نفسها (count) لكل نتيجة،
  // بدل ما نسحب آلاف الصفوف: Supabase كانت هترجّع 1000 صف بس، فالأرقام تطلع غلط لما العمليات تكتر.
  async function attachPresence(suppliers, clients, equipment) {
    const countOps = async (field, id, type) => {
      let q = supabase
        .from("operations")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true)
        .eq(field, id);
      if (type) q = q.eq("operation_type", type);
      const { count } = await q;
      return count || 0;
    };
    const countSupplies = async (clientId) => {
      const { count } = await supabase
        .from("supplies")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true)
        .eq("client_id", clientId);
      return count || 0;
    };

    // للموردين بالذات: بنفصّل العدّ حسب النوع (تشغيل/سولار/سلفة) عشان نقدر نودّي المستخدم
    // على تاب السجل الصح مباشرة بدل ما يشوف كل حاجة مخلوطة
    const TYPES = ["تشغيل", "سولار", "سلفة"];

    await Promise.all([
      ...suppliers.map(async (s) => {
        const [a, b, c] = await Promise.all(TYPES.map((t) => countOps("supplier_id", s.id, t)));
        s._opCountByType = { "تشغيل": a, "سولار": b, "سلفة": c };
        s._opCount = a + b + c;
        s._supplyCount = 0;
      }),
      ...clients.map(async (c) => {
        const [ops, sup] = await Promise.all([countOps("client_id", c.id), countSupplies(c.id)]);
        c._opCount = ops;
        c._supplyCount = sup;
      }),
      ...equipment.map(async (e) => {
        e._opCount = await countOps("equipment_id", e.id);
        e._supplyCount = 0;
      }),
    ]);
  }

  function nav(view, payload) {
    if (onNavigate) onNavigate(view, payload);
    else onSelectView?.(view);
    setOpen(false);
    setQuery("");
  }

  // الصفحات اللي المستخدم يقدر يفتحها: بتظهر فوق نتائج البيانات (من حرف واحد)
  const term = query.trim();
  const pageMatches = term.length >= 1 ? pages.filter((p) => p.label.includes(term)) : [];
  const showDropdown = open && (term.length >= 2 || pageMatches.length > 0);

  return (
    <div ref={wrapRef} className="relative w-full max-w-md">
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          // Enter يفتح أول صفحة مطابقة (لو مفيش نتائج بيانات أحسن منها)
          if (e.key === "Enter" && pageMatches.length > 0 && results.length === 0) nav(pageMatches[0].key);
          if (e.key === "Escape") setOpen(false);
        }}
        placeholder="ابحث عن مورد أو عميل أو معدة... أو اكتب اسم صفحة (Ctrl+K)"
        className="w-full bg-[var(--bg-light)] border border-[var(--border)] rounded-md px-3.5 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
      />

      {showDropdown && (
        <div className="masaha-search-results absolute z-20 mt-1 w-full bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-xl max-h-[70vh] overflow-y-auto">
          {pageMatches.length > 0 && (
            <div className="px-3.5 py-2.5 border-b border-[var(--bg-light)]">
              <p className="text-[12px] text-[var(--muted)] mb-1.5">الصفحات</p>
              <div className="flex flex-wrap gap-1.5">
                {pageMatches.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => nav(p.key)}
                    className="text-[12px] px-3 py-1.5 rounded-full bg-[var(--accent)] text-[var(--on-accent)] font-semibold hover:opacity-90 transition-opacity"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {term.length >= 2 && loading && <div className="px-3.5 py-3 text-sm text-[var(--muted)]">جارٍ البحث...</div>}

          {term.length >= 2 && !loading && results.length === 0 && pageMatches.length === 0 && (
            <div className="px-3.5 py-3 text-sm text-[var(--muted)]">لا توجد نتائج</div>
          )}

          {term.length >= 2 && !loading &&
            results.map((r) => (
              <div key={r.key} className="px-3.5 py-2.5 border-b border-[var(--bg-light)] last:border-0 hover:bg-[var(--accent)]/5">
                <div className="flex items-center gap-2">
                  <span>{r.icon}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-dark)] truncate">{r.title}</p>
                    <p className="text-xs text-[var(--muted)] truncate">{r.subtitle}</p>
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5 items-center">
                  <span className="text-[12px] text-[var(--muted)]">موجود في:</span>
                  {r.places.map((p, i) => (
                    <button
                      key={i}
                      onClick={p.go}
                      className="text-[13px] px-2.5 py-1 rounded-full bg-[var(--bg-light)] border border-[var(--border)] text-[var(--link)] font-medium hover:bg-[var(--primary)] hover:text-white transition-colors"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
