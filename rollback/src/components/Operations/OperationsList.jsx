import { useState, useEffect, useRef } from "react";
import { usePersistentState } from '../../utils/usePersistentState'
import { supabase } from "../../lib/supabaseClient";
import { fetchAll } from "../../utils/fetchAll";
import OperationDetail from "./OperationDetail";
import OperationEdit from "./OperationEdit";
import SearchableSelect from "../common/SearchableSelect";
import SearchableMultiSelect from "../common/SearchableMultiSelect";
import { useToast } from "../common/Toast";
import PurgeConfirm from "../common/PurgeConfirm";
import { useSiteOptions } from "../../utils/useSiteOptions";
import { fmtRate } from "../../utils/rates";
import { num, money } from "../../utils/format";
import PriceCell from "../common/PriceCell";
import BasisTag from "../common/BasisTag";
import { useBasisInfo, opBasisLabel } from "../../utils/equipmentBases";
import { purgeOperations } from "../../utils/purge";
import { fmtDate, localDate } from "../../utils/dates";
import { canEditOperation } from "../../utils/editWindow";
import { scopeClientsQuery, scopeOperationsQuery } from "../../utils/siteScope";
import OperationBreakdownCards from "../common/OperationBreakdownCards";
import { usePrintName, periodPart } from "../../utils/printName";

const TYPE_TABS = [
  { value: "all", label: "الكل" },
  { value: "تشغيل", label: "تشغيل" },
  { value: "سولار", label: "سولار" },
  { value: "سلفة", label: "الدفعات" },
];

// عدد الصفوف اللي بتترسم في الجدول في المرة. الباقي بيظهر بزرار «عرض المزيد» — بيخفّف الصفحة لما العمليات تكتر.
// (الإجماليات بتفضل محسوبة على كل النتائج المطابقة للفلتر مش على الصفوف المعروضة بس.)
const PAGE_SIZE = 300;

// الأسبوع بيبدأ سبت وبينتهي جمعة. offset 0 = الأسبوع الحالي، 1 = اللي فات، 2 = اللي قبله... (للعرض بس)
function weekRange(offset) {
  const d = new Date();
  const sinceSat = (d.getDay() + 1) % 7; // السبت=0 ... الجمعة=6
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceSat - 7 * offset);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return { from: localDate(start), to: localDate(end) };
}

// أرقام عربية/هندية -> إنجليزي، وتنضيف النص قبل ما يدخل في فلتر القاعدة
function normalizeQuery(raw) {
  return String(raw || "")
    .replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
    .replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))
    .trim();
}
// نص آمن جوه or(...) بتاع PostgREST (من غير فواصل وأقواس وعلامات خاصة)
function safeLike(q) {
  return q.replace(/[,()*%\\"'`]/g, " ").replace(/\s+/g, " ").trim();
}

export default function OperationsList({ currentUser, initialFilters }) {
  const basisInfo = useBasisInfo();
  const [operations, setOperations] = useState([]);
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const [attachmentsByOp, setAttachmentsByOp] = useState({});
  const [loading, setLoading] = useState(true);
  // السجل بيفتح على الأسبوع اللي فات (سبت لجمعة). weekOffset: 1 = اللي فات، 0 = الحالي، 2 = اللي قبله...
  // لما weekOffset = null يبقى المدى يدوي (من/إلى) أو «كل العمليات».
  const [weekOffset, setWeekOffset] = usePersistentState('eq_oplist_week', 1);
  const [fromDate, setFromDate] = usePersistentState('eq_oplist_from', "");
  const [toDate, setToDate] = usePersistentState('eq_oplist_to', "");

  const [selectedOp, setSelectedOp] = useState(null);
  const [editingOp, setEditingOp] = useState(null);
  const [focus, setFocus] = useState(initialFilters || null);
  const [typeFilter, setTypeFilter] = usePersistentState('eq_oplist_type', "all");
  const [searchText, setSearchText] = usePersistentState('eq_oplist_search', "");
  const showToast = useToast();

  // تحديد متعدد للحذف بالجملة
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [purgeOpen, setPurgeOpen] = useState(false); // تأكيد الحذف النهائي (صاحب النظام بس)
  const [purging, setPurging] = useState(false);
  // المحذوفات: العملية المحذوفة بتتخبّى (is_active=false) ومابتدخلش في أي حساب، وتقدر ترجّعها من هنا
  const [showDeleted, setShowDeleted] = usePersistentState('eq_oplist_show_deleted', false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null); // ضغطة أولى على 🗑 = تأكيد

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllVisible(ids) {
    setSelectedIds((prev) => {
      const allSelected = ids.every((id) => prev.has(id));
      if (allSelected) {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      }
      return new Set([...prev, ...ids]);
    });
  }

  // حذف (is_active=false) أو استرجاع (is_active=true) لمجموعة عمليات.
  // بيتأكد إن التغيير اتنفّذ فعلًا (RLS ممكن يمنعه من غير خطأ)، وبيشيلهم من القايمة على طول
  // من غير ما يعيد تحميلها، عشان المراجعة أول بأول تفضل سريعة ومكانك في القايمة ما يضيعش.
  async function setActive(ids, active) {
    const done = new Set();
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const { data, error } = await supabase
        .from("operations")
        .update({ is_active: active })
        .in("id", chunk)
        .select("id");
      if (error) {
        showToast("حدث خطأ: " + error.message, "error");
        break;
      }
      (data || []).forEach((r) => done.add(r.id));
    }

    if (done.size > 0) {
      setOperations((prev) => prev.filter((o) => !done.has(o.id)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        done.forEach((id) => next.delete(id));
        return next;
      });
      showToast(
        active ? `تم استرجاع ${done.size} عملية` : `تم حذف ${done.size} عملية (تقدر ترجّعها من المحذوفات)`,
        "success"
      );
    }
    if (done.size < ids.length && done.size > 0) {
      showToast(`اتنفّذ ${done.size} من ${ids.length} بس، الباقي الصلاحيات منعته`, "error");
    } else if (done.size === 0 && ids.length > 0) {
      showToast("ماحصلش أي تغيير — الصلاحيات ممكن تكون منعت العملية", "error");
    }
    return done.size;
  }

  async function handleBulkDelete() {
    setBulkDeleting(true);
    await setActive([...selectedIds], false);
    setBulkDeleting(false);
    setConfirmBulkDelete(false);
  }

  async function handleBulkRestore() {
    setBulkDeleting(true);
    await setActive([...selectedIds], true);
    setBulkDeleting(false);
  }

  // زرار 🗑 على الصف: الضغطة الأولى بتطلب تأكيد، والتانية بتحذف
  async function handleQuickDelete(id) {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      setTimeout(() => setPendingDeleteId((cur) => (cur === id ? null : cur)), 4000);
      return;
    }
    setPendingDeleteId(null);
    await setActive([id], false);
  }

  // فلترة من الصفحة نفسها
  const [filterLists, setFilterLists] = useState({ suppliers: [], clients: [], equipment: [] });
  const [fSupplierIds, setFSupplierIds] = usePersistentState('eq_oplist_suppliers', []);
  const [fClientIds, setFClientIds] = usePersistentState('eq_oplist_clients', []);
  const [fEquipmentIds, setFEquipmentIds] = usePersistentState('eq_oplist_equipment', []);
  const [fSiteIds, setFSiteIds] = usePersistentState('eq_oplist_sites', []); // فلتر الموقع (موقع واحد أو أكتر)
  const siteOptions = useSiteOptions();

  // البحث بالكتابة بيتنفّذ في القاعدة (على كل الفترات) بعد ما توقف كتابة لحظة
  const [debouncedSearch, setDebouncedSearch] = useState(searchText);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchText), 400);
    return () => clearTimeout(t);
  }, [searchText]);
  const searchQ = debouncedSearch.trim();
  // أي بحث أو فلتر (مورد/عميل/معدة/موقع) = نتايج من كل الفترات. تاب النوع لوحده بيفضل جوه الأسبوع.
  const filterActive = !!searchQ || fSupplierIds.length > 0 || fClientIds.length > 0 || fEquipmentIds.length > 0 || fSiteIds.length > 0;
  const customRange = weekOffset === null;
  const weekActive = !customRange && !filterActive && !focus;
  const wk = weekRange(weekOffset ?? 1);
  const effFrom = customRange ? fromDate : weekActive ? wk.from : "";
  const effTo = customRange ? toDate : weekActive ? wk.to : "";
  usePrintName('سجل العمليات', periodPart(effFrom, effTo));
  const topRef = useRef(null);

  const isManager = currentUser.role === "manager";
  const isOwner = isManager && !!currentUser.is_owner;

  // حذف نهائي للعمليات المحدّدة (المحذوفة بس): بتتمسح من القاعدة بمرفقاتها وسجل تعديلاتها، ومالهاش رجوع
  async function handlePurge() {
    setPurging(true);
    const ids = [...selectedIds];
    const { deleted, error } = await purgeOperations(ids);
    setPurging(false);
    setPurgeOpen(false);
    if (error) showToast("حدث خطأ: " + (error.message || error), "error");
    if (deleted > 0) showToast(`تم الحذف النهائي لـ ${deleted} عملية`, "success");
    setSelectedIds(new Set());
    await loadOperations();
  }

  useEffect(() => {
    setFocus(initialFilters || null);
    // لو جايين من البحث السريع (مورد/عميل/معدة/نوع) نفتح على كل الفترات مش آخر 3 شهور بس،
    // عشان العدد اللي ظهر في نتيجة البحث يطابق اللي هيظهر هنا. ولو طالب نوع معين نفتح على التاب ده.
    // غير كده منلمسش الفلاتر — بتفضل زي ما هي طول الجلسة.
    if (initialFilters) {
      setTypeFilter(initialFilters.type || "all");
      // جاي من إشعار/بحث على عملية بالذات: افتحها (ولو محذوفة افتح المحذوفات)
      if (initialFilters.operationId) setShowDeleted(!!initialFilters.deleted);
      if (!initialFilters.date) {
        setWeekOffset(null);
        setFromDate("");
        setToDate("");
      }
    }
  }, [initialFilters]);

  useEffect(() => {
    (async () => {
      let clientsQuery = supabase.from("clients").select("id, name, site_id").eq("status", "نشط").order("name");
      clientsQuery = scopeClientsQuery(clientsQuery, currentUser);
      const [s, c, e] = await Promise.all([
        supabase.from("suppliers").select("id, name").eq("status", "نشط").order("name"),
        clientsQuery,
        supabase.from("equipment").select("id, type").eq("status", "نشط").order("type"),
      ]);
      setFilterLists({
        suppliers: s.data || [],
        clients: c.data || [],
        equipment: e.data || [],
      });
    })();
  }, []);

  useEffect(() => {
    loadOperations();
    setSelectedIds(new Set());
  }, [effFrom, effTo, focus, fSupplierIds, fClientIds, fEquipmentIds, fSiteIds, typeFilter, showDeleted, searchQ]);

  useEffect(() => {
    document.body.style.overflow = selectedOp || editingOp ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [selectedOp, editingOp]);

  // رقم آخر طلب تحميل: لو غيّرت الفلتر بسرعة، رد طلب قديم ماينفعش يكتب فوق النتيجة الأحدث
  const loadToken = useRef(0);

  async function loadOperations() {
    const token = ++loadToken.current;
    setLoading(true);
    setShownCount(PAGE_SIZE);

    // بحث بالكتابة: بنجيب الأول ids الموردين/العملاء/المعدات اللي اسمها فيه الكلمة (من القاعدة، مش بس النشطين)،
    // وبعدين الاستعلام بيطابق على الـ ids + الملاحظات + التاريخ + المبلغ + نوع العملية.
    let searchOr = null;
    if (searchQ && !focus?.operationId) {
      try {
        const nq = normalizeQuery(searchQ);
        const like = safeLike(nq);
        const conds = [];
        if (like) {
          let cq = supabase.from("clients").select("id").ilike("name", `%${like}%`).limit(1000);
          cq = scopeClientsQuery(cq, currentUser);
          const [sr, cr, er] = await Promise.all([
            supabase.from("suppliers").select("id").ilike("name", `%${like}%`).limit(1000),
            cq,
            supabase.from("equipment").select("id").ilike("type", `%${like}%`).limit(1000),
          ]);
          if (sr.error || cr.error || er.error) throw sr.error || cr.error || er.error;
          const sIds = (sr.data || []).map((r) => r.id);
          const cIds = (cr.data || []).map((r) => r.id);
          const eIds = (er.data || []).map((r) => r.id);
          if (sIds.length) conds.push(`supplier_id.in.(${sIds.join(",")})`);
          if (cIds.length) conds.push(`client_id.in.(${cIds.join(",")})`);
          if (eIds.length) conds.push(`equipment_id.in.(${eIds.join(",")})`);
          conds.push(`notes.ilike.*${like}*`);
          // نوع العملية بالاسم
          if (like === "تشغيل" || like === "سولار") conds.push(`operation_type.eq.${like}`);
          if (like === "دفعة" || like === "سلفة" || like === "الدفعات") conds.push(`operation_type.eq.سلفة`);
        }
        // تاريخ: 2026-11-21 أو 2026-11 أو 21/11/2026
        let m;
        if ((m = nq.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
          conds.push(`operation_date.eq.${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`);
        } else if ((m = nq.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/))) {
          conds.push(`operation_date.eq.${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`);
        } else if ((m = nq.match(/^(\d{4})-(\d{1,2})$/))) {
          const mm = m[2].padStart(2, "0");
          const last = new Date(Number(m[1]), Number(m[2]), 0).getDate();
          conds.push(`and(operation_date.gte.${m[1]}-${mm}-01,operation_date.lte.${m[1]}-${mm}-${String(last).padStart(2, "0")})`);
        }
        // مبلغ (للمدير بس)
        if (isManager && /^\d+(\.\d+)?$/.test(nq.replace(/,/g, ""))) {
          const n = nq.replace(/,/g, "");
          conds.push(`net_amount.eq.${n}`);
          conds.push(`advance_amount.eq.${n}`);
        }
        searchOr = conds.join(",");
      } catch (error) {
        console.error("Error preparing search:", error);
        if (token !== loadToken.current) return;
        showToast("تعذّر البحث: " + (error.message || error), "error");
        setOperations([]);
        setLoading(false);
        return;
      }
      if (token !== loadToken.current) return;
    }

    // الاستعلام كدالة عشان fetchAll يجيب كل الصفحات (Supabase بترجّع 1000 صف بس في المرة)
    const buildQuery = () => {
      let query = supabase
        .from("operations")
        .select(
          `
          id, operation_type, operation_date,
          supplier_id, client_id, equipment_id,
          hours, fuel_liters, trip_count, cubic_capacity_used, total_meters, haul_route_id, rate_adjusted, tax_exempt,
          notes, created_by,
          ${isManager ? "advance_amount, hourly_rate_used, meter_price_used, fuel_price_used, price_before_change, operation_value, fuel_value, tax_value, net_amount," : ""}
          suppliers ( name, code ),
          clients ( name, code ),
          equipment ( type, code, category ),
          haul_routes ( name )
          `
        )
        .eq("is_active", !showDeleted)
        .order("operation_date", { ascending: false });

      // عملية بالذات (من إشعار أو بحث): بنجيبها هي بس، من غير الفلاتر المحفوظة (عشان فلتر قديم ما يخفيهاش)
      if (focus?.operationId) {
        query = query.eq("id", focus.operationId);
        query = scopeOperationsQuery(query, currentUser);
        return query;
      }

      if (effFrom) query = query.gte("operation_date", effFrom);
      if (effTo) query = query.lte("operation_date", effTo);
      if (searchOr) query = query.or(searchOr);

      // تابات النوع للمدير بس: مستخدم التشغيل مابيسجّلش سولار ولا دفعات (والسولار لمستخدم السولار)، فمفيش داعي يشوفها
      if (isManager && typeFilter !== "all") query = query.eq("operation_type", typeFilter);

      // فلترة الصفحة (اختيارات المستخدم)
      if (fSupplierIds.length > 0) query = query.in("supplier_id", fSupplierIds);
      if (fClientIds.length > 0) query = query.in("client_id", fClientIds);
      if (fEquipmentIds.length > 0) query = query.in("equipment_id", fEquipmentIds);
      if (fSiteIds.length > 0) query = query.in("site_id", fSiteIds);

      // فلاتر مبدئية جاية من البحث السريع
      if (focus?.supplierId) query = query.eq("supplier_id", focus.supplierId);
      if (focus?.clientId) query = query.eq("client_id", focus.clientId);
      if (focus?.equipmentId) query = query.eq("equipment_id", focus.equipmentId);
      if (focus?.date) {
        query = query.gte("operation_date", focus.date).lte("operation_date", focus.date);
      }
      query = scopeOperationsQuery(query, currentUser);
      return query.order("id", { ascending: false });
    };

    let data;
    try {
      data = await fetchAll(buildQuery);
    } catch (error) {
      console.error("Error loading operations:", error);
      if (token !== loadToken.current) return;
      // لازم نقول للمستخدم إن التحميل فشل، مش نسيب القايمة فاضية كإن مفيش عمليات
      showToast("تعذّر تحميل العمليات: " + (error.message || error), "error");
      setOperations([]);
      setLoading(false);
      return;
    }

    if (token !== loadToken.current) return;
    setOperations(data || []);
    // لو جاي لعملية بالذات: نفتح تفاصيلها على طول
    if (focus?.operationId) {
      const target = (data || []).find((o) => o.id === focus.operationId);
      if (target) setSelectedOp(target);
    }
    // الجدول يظهر فورًا؛ أسماء اللي سجّلوا والمرفقات بتكمّل بعد كده من غير ما المستخدم يستنّاها
    setLoading(false);

    // بنجيب أسماء اللي سجّلوا العمليات دي بشكل منفصل (بدل الاعتماد على ربط مباشر
    // في نفس الاستعلام) عشان يفضل شغال حتى لو شكل العلاقة بين الجدولين مختلف
    const creatorIds = [...new Set((data || []).map((op) => op.created_by).filter(Boolean))];
    if (creatorIds.length > 0) {
      const { data: creators } = await supabase.from("profiles").select("id, full_name").in("id", creatorIds);
      const nameById = new Map((creators || []).map((c) => [c.id, c.full_name]));
      if (token !== loadToken.current) return;
      setOperations((data || []).map((op) => ({ ...op, creator_name: nameById.get(op.created_by) || null })));
    }

    // نجيب مرفقات كل العمليات دي مرة واحدة
    const ids = (data || []).map((op) => op.id);
    if (ids.length > 0) {
      // على دفعات صغيرة عشان رابط الطلب ما يبقاش طويل جدًا لما العمليات تكتر — والدفعات بتتنفّذ مع بعض مش ورا بعض
      const grouped = {};
      const batches = [];
      for (let i = 0; i < ids.length; i += 200) batches.push(ids.slice(i, i + 200));
      const results = await Promise.all(
        batches.map((chunk) =>
          supabase.from("operation_attachments").select("id, operation_id, file_path, file_name").in("operation_id", chunk)
        )
      );
      results.forEach(({ data: atts }) => {
        (atts || []).forEach((a) => {
          if (!grouped[a.operation_id]) grouped[a.operation_id] = [];
          grouped[a.operation_id].push(a);
        });
      });
      if (token !== loadToken.current) return;
      setAttachmentsByOp(grouped);
    } else {
      setAttachmentsByOp({});
    }

    if (token === loadToken.current) setLoading(false);
  }

  async function handleOpenAttachments(e, opId) {
    e.stopPropagation();
    const files = attachmentsByOp[opId] || [];
    for (const f of files) {
      const { data } = await supabase.storage.from("attachments").createSignedUrl(f.file_path, 60);
      if (data?.signedUrl) window.open(data.signedUrl, "_blank");
    }
  }

  // اسم العرض: بنعرض «دفعة» بدل «سلفة» لأن ده وظيفتها الحقيقية
  function typeLabel(type) {
    if (type === "سلفة") return "دفعة";
    return type;
  }

  function typeColor(type) {
    if (type === "تشغيل") return "bg-[var(--accent)]/15 text-[var(--accent-text)] border-[var(--accent)]/40";
    if (type === "سولار") return "bg-blue-50 text-blue-700 border-blue-200";
    return "bg-purple-50 text-purple-700 border-purple-200";
  }

  function detailsText(op) {
    if (op.operation_type === "تشغيل") {
      if (op.trip_count != null) return `${op.trip_count} نقلة${op.haul_routes?.name ? ` — ${op.haul_routes.name}` : ""}`;
      return op.hours != null ? `${op.hours} ساعة/نقلة` : "—";
    }
    if (op.operation_type === "سولار") {
      return op.fuel_liters != null ? Number(op.fuel_liters).toLocaleString("en-US") + " لتر" : "—";
    }
    if (op.operation_type === "سلفة") {
      return isManager && op.advance_amount != null ? Number(op.advance_amount).toLocaleString("en-US") + " جنيه" : "—";
    }
    return "—";
  }

  function priceText(op) {
    if (op.operation_type === "تشغيل") {
      if (op.trip_count != null) return <PriceCell current={op.meter_price_used} before={op.price_before_change} unit="ج/م³" />;
      return <PriceCell current={op.hourly_rate_used} before={op.price_before_change} unit="ج/ساعة" />;
    }
    if (op.operation_type === "سولار") {
      return <PriceCell current={op.fuel_price_used} before={op.price_before_change} unit="ج/لتر" />;
    }
    return "—";
  }


  const supplierOptions = filterLists.suppliers.map((s) => ({ value: s.id, label: s.name }));
  const clientOptions = filterLists.clients
    .filter((c) => fSiteIds.length === 0 || fSiteIds.includes(c.site_id))
    .map((c) => ({ value: c.id, label: c.name }));
  const equipmentOptions = filterLists.equipment.map((e) => ({ value: e.id, label: e.type }));

  // البحث بالكتابة بيتنفّذ في القاعدة (فوق)، فالصفوف المحمّلة هي نفسها نتيجة البحث والفلاتر
  const visibleOperations = operations;

  // الصفوف اللي بتترسم فعلًا (الباقي بعد «عرض المزيد»)
  // في عرض الأسبوع بنعرض الأسبوع كله؛ في البحث/الفلتر/المدى اليدوي بنعرض على دفعات «عرض المزيد»
  const shownOperations = weekActive ? visibleOperations : visibleOperations.slice(0, shownCount);

  // العربيات بالمتر: عمودين زيادة (تكعيب النقلة + إجمالي الأمتار) لما يكون في الجدول عمليات بالمتر
  const hasMeterOps = visibleOperations.some((op) => op.operation_type === "تشغيل" && op.trip_count != null);
  const colCount = (isManager ? 14 : 8) + (hasMeterOps ? 2 : 0);

  // إجمالي اللي ظاهر قدامك دلوقتي بس - بيتغيّر لحظيًا مع أي فلتر (مورد/معدة/عميل/تاريخ/نوع)
  const summary = visibleOperations.reduce(
    (acc, op) => {
      acc.count += 1;
      if (op.operation_type === "تشغيل") {
        if (op.hours != null) acc.hours += Number(op.hours) || 0;
        if (op.trip_count != null) {
          acc.trips += Number(op.trip_count) || 0;
          // إجمالي الأمتار = عدد النقلات × تكعيب النقلة (مش مجموع التكعيبات)
          acc.meters += (Number(op.trip_count) || 0) * (Number(op.cubic_capacity_used) || 0);
          if (op.cubic_capacity_used != null) acc.capacities.add(Number(op.cubic_capacity_used));
        }
      } else if (op.operation_type === "سولار") {
        acc.fuel += Number(op.fuel_liters) || 0;
      } else if (op.operation_type === "سلفة") {
        acc.advances += Number(op.advance_amount) || 0;
      }
      acc.net += Number(op.net_amount) || 0;
      return acc;
    },
    { count: 0, hours: 0, trips: 0, meters: 0, capacities: new Set(), fuel: 0, advances: 0, net: 0 }
  );


  return (
    <div className="max-w-[1600px] mx-auto p-6">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-6 border-b border-[var(--border)]">
          <div className="flex flex-wrap gap-4 items-end justify-between mb-4">
            <h2 ref={topRef} className="text-xl font-bold text-[var(--text-dark)]">سجل العمليات</h2>
          </div>

          {/* تابات النوع: الكل / تشغيل / سولار / الدفعات (للمدير بس) */}
          {isManager && (
          <div className="flex gap-2 flex-wrap mb-4">
            {TYPE_TABS.map((t) => (
              <button
                key={t.value}
                onClick={() => setTypeFilter(t.value)}
                className={`px-4 py-2 rounded-md text-sm font-semibold transition-all duration-200 border ${
                  typeFilter === t.value
                    ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                    : "bg-[var(--bg-light)] text-[var(--muted)] border-[var(--border)] hover:border-[var(--accent)]/60"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          )}

          {/* بحث تفصيلي حر */}
          <div className="mb-4">
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="🔍 ابحث بالتفصيل (مورد، عميل، معدة، بيان، تاريخ، مبلغ...)"
              className="w-full max-w-md bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="flex flex-wrap gap-3 items-end mb-4">
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">من تاريخ</label>
              <input
                type="date"
                value={effFrom}
                onChange={(e) => { setToDate(effTo); setWeekOffset(null); setFromDate(e.target.value); }}
                className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">إلى تاريخ</label>
              <input
                type="date"
                value={effTo}
                onChange={(e) => { setFromDate(effFrom); setWeekOffset(null); setToDate(e.target.value); }}
                className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            {customRange && (
              <button
                type="button"
                onClick={() => setWeekOffset(1)}
                className="px-4 py-2 rounded-md text-sm font-semibold border bg-[var(--surface)] text-[var(--text-dark)] border-[var(--border)] hover:bg-[var(--bg-light)] transition-colors"
              >
                الأسبوع اللي فات
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setWeekOffset(null);
                setFromDate("");
                setToDate("");
              }}
              className="px-4 py-2 rounded-md text-sm font-semibold border bg-[var(--surface)] text-[var(--text-dark)] border-[var(--border)] hover:bg-[var(--bg-light)] transition-colors"
            >
              كل العمليات
            </button>
            {isManager && (
              <button
                type="button"
                onClick={() => {
                  setShowDeleted(!showDeleted);
                  setPendingDeleteId(null);
                }}
                className={`px-4 py-2 rounded-md text-sm font-semibold border transition-colors ${
                  showDeleted
                    ? "bg-[var(--primary)] text-white border-[var(--primary)] hover:bg-[var(--primary-hover)]"
                    : "bg-[var(--surface)] text-[var(--text-dark)] border-[var(--border)] hover:bg-[var(--bg-light)]"
                }`}
              >
                {showDeleted ? "↩ الرجوع للعمليات" : "🗑 المحذوفات"}
              </button>
            )}
          </div>

          {!customRange && filterActive && !focus && (
            <div className="mb-4 text-xs font-semibold text-[var(--accent-text)]">
              نتائج في كل الفترات (مش الأسبوع بس). امسح البحث أو الفلتر عشان ترجع للأسبوع.
            </div>
          )}

          <div className="flex flex-wrap gap-3 items-end justify-between mb-4">
            {/* فلترة الصفحة */}
            <div className="flex flex-wrap gap-3 items-end">
              <div className="min-w-[180px]">
                <SearchableMultiSelect
                  label="الموقع"
                  options={siteOptions}
                  values={fSiteIds}
                  onChange={setFSiteIds}
                  placeholder="كل المواقع"
                  itemLabel="موقع"
                />
              </div>
              <div className="min-w-[180px]">
                <SearchableMultiSelect
                  label="المورد"
                  options={supplierOptions}
                  values={fSupplierIds}
                  onChange={setFSupplierIds}
                  placeholder="كل الموردين"
                  itemLabel="مورد"
                />
              </div>
              <div className="min-w-[180px]">
                <SearchableMultiSelect
                  label="العميل"
                  options={clientOptions}
                  values={fClientIds}
                  onChange={setFClientIds}
                  placeholder="كل العملاء"
                  itemLabel="عميل"
                />
              </div>
              <div className="min-w-[180px]">
                <SearchableMultiSelect
                  label="المعدة"
                  options={equipmentOptions}
                  values={fEquipmentIds}
                  onChange={setFEquipmentIds}
                  placeholder="كل المعدات"
                  itemLabel="معدة"
                />
              </div>
            </div>

            {(fSupplierIds.length > 0 || fClientIds.length > 0 || fEquipmentIds.length > 0 || fSiteIds.length > 0 || searchText || typeFilter !== "all") && (
              <button
                onClick={() => {
                  setFSupplierIds([]);
                  setFClientIds([]);
                  setFEquipmentIds([]);
                  setFSiteIds([]);
                  setSearchText("");
                  setDebouncedSearch("");
                  setTypeFilter("all");
                }}
                className="text-sm px-4 py-2 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--muted)] font-semibold hover:bg-[var(--border)] transition-colors"
              >
                مسح الفلاتر
              </button>
            )}
          </div>

          {fSiteIds.length > 0 && (
            <p className="text-xs text-[var(--muted)] mb-3">
              ℹ️ السولار والدفعات مالهاش موقع (مش مرتبطة بعميل)، فمش بتظهر لما تفلتر بموقع.
            </p>
          )}

          {visibleOperations.length > 0 && (
            <div className="flex flex-wrap gap-3 mb-4">
              <div className="px-4 py-2.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)]">
                <span className="text-[var(--muted)] text-xs">عدد العمليات: </span>
                <span className="text-[var(--text-dark)] font-bold text-sm">{num(summary.count, 0)}</span>
              </div>
              {summary.hours > 0 && (
                <div className="px-4 py-2.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] text-xs">إجمالي الساعات: </span>
                  <span className="text-[var(--text-dark)] font-bold text-sm">{num(summary.hours)}</span>
                </div>
              )}
              {summary.trips > 0 && (
                <div className="px-4 py-2.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] text-xs">إجمالي النقلات: </span>
                  <span className="text-[var(--text-dark)] font-bold text-sm">{num(summary.trips, 0)}</span>
                </div>
              )}
              {summary.trips > 0 && summary.capacities.size === 1 && (
                <div className="px-4 py-2.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] text-xs">تكعيب النقلة: </span>
                  <span className="text-[var(--text-dark)] font-bold text-sm">{num([...summary.capacities][0])} م³</span>
                </div>
              )}
              {summary.trips > 0 && (
                <div className="px-4 py-2.5 rounded-md bg-[var(--accent)]/10 border border-[var(--accent)]/30">
                  <span className="text-[var(--accent-text)] text-xs">إجمالي الأمتار: </span>
                  <span className="text-[var(--text-dark)] font-bold text-sm">{num(summary.meters)} م³</span>
                </div>
              )}
              {summary.fuel > 0 && (
                <div className="px-4 py-2.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] text-xs">إجمالي السولار: </span>
                  <span className="text-[var(--text-dark)] font-bold text-sm">{num(summary.fuel)} لتر</span>
                </div>
              )}
              {isManager && summary.advances > 0 && (
                <div className="px-4 py-2.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] text-xs">إجمالي الدفعات: </span>
                  <span className="text-[var(--text-dark)] font-bold text-sm">{money(summary.advances)}</span>
                </div>
              )}
              {isManager && (
                <div className="px-4 py-2.5 rounded-md bg-[var(--accent)]/10 border border-[var(--accent)]/30">
                  <span className="text-[var(--accent-text)] text-xs">صافي المبلغ: </span>
                  <span className="text-[var(--text-dark)] font-bold text-sm">{money(summary.net)}</span>
                </div>
              )}
            </div>
          )}
          {visibleOperations.length > 0 && (
            <OperationBreakdownCards
              operations={visibleOperations}
              equipmentName={(op) => op.equipment?.type || "—"}
              showEquipment={fSupplierIds.length > 0 || fEquipmentIds.length > 1}
              showRoutes={fSupplierIds.length > 0 || fEquipmentIds.length > 0}
            />
          )}
        </div>

        {focus && (
          <div className="px-6 py-3 bg-[var(--accent)]/10 border-b border-[var(--accent)]/30 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--accent-text)]">
              🔍 نتائج البحث مفلترة:
            </span>
            <span className="text-xs text-[var(--text-dark)]">
              {[
                focus.operationId && (focus.deleted ? "عملية محذوفة محددة" : "عملية محددة"),
                focus.supplierId && "مورد محدد",
                focus.clientId && "عميل محدد",
                focus.equipmentId && "معدة محددة",
                focus.type && `نوع: ${typeLabel(focus.type)}`,
                focus.date && `يوم ${focus.date}`,
              ]
                .filter(Boolean)
                .join(" • ")}
            </span>
            <button
              onClick={() => {
                setFocus(null);
                setTypeFilter("all");
              }}
              className="text-xs px-3 py-1 rounded-full bg-[var(--surface)] border border-[var(--accent)]/40 text-[var(--accent-text)] font-semibold hover:bg-[var(--accent)]/20"
            >
              إلغاء الفلتر وإظهار الكل
            </button>
          </div>
        )}

        {showDeleted && (
          <div className="px-6 py-3 bg-amber-50 border-b border-amber-200 text-sm text-amber-800">
            🗑 بتشوف العمليات المحذوفة. الأرقام دي مش داخلة في أي رصيد ولا تقرير ولا كشف حساب. اختار اللي عايز ترجّعه واضغط «استرجاع».
            {isOwner && visibleOperations.length > 0 && (
              <button
                onClick={() => setSelectedIds(new Set(visibleOperations.map((o) => o.id)))}
                className="mr-3 text-xs px-3 py-1 rounded-full bg-[var(--surface)] border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
              >
                تحديد كل المحذوفات ({visibleOperations.length.toLocaleString("en-US")})
              </button>
            )}
          </div>
        )}

        {isManager && selectedIds.size > 0 && (
          <div className="px-6 py-3 bg-red-50 border-b border-red-200 flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-red-700">محدد {selectedIds.size} عملية</span>
            {showDeleted ? (
              <>
                <button
                  onClick={handleBulkRestore}
                  disabled={bulkDeleting}
                  className="text-sm px-4 py-1.5 rounded-md bg-[var(--primary)] text-white font-semibold hover:bg-[var(--primary-hover)] transition-colors disabled:bg-[var(--muted)]"
                >
                  {bulkDeleting ? "جارٍ الاسترجاع..." : "↩ استرجاع المحدد"}
                </button>
                {isOwner && (
                  <button
                    onClick={() => setPurgeOpen(true)}
                    className="text-sm px-4 py-1.5 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors"
                  >
                    ⛔ حذف نهائي للمحدد
                  </button>
                )}
              </>
            ) : !confirmBulkDelete ? (
              <button
                onClick={() => setConfirmBulkDelete(true)}
                className="text-sm px-4 py-1.5 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors"
              >
                🗑️ حذف المحدد
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-sm text-red-700">
                  متأكد إنك عايز تحذف {selectedIds.size} عملية؟ هتتنقل للمحذوفات وتقدر ترجّعها.
                </span>
                <button
                  onClick={handleBulkDelete}
                  disabled={bulkDeleting}
                  className="text-sm px-4 py-1.5 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors disabled:bg-[var(--muted)]"
                >
                  {bulkDeleting ? "جارٍ الحذف..." : "نعم، احذف"}
                </button>
                <button
                  onClick={() => setConfirmBulkDelete(false)}
                  className="text-sm px-4 py-1.5 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--text-dark)] font-semibold hover:bg-[var(--bg-light)] transition-colors"
                >
                  إلغاء
                </button>
              </div>
            )}
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-[var(--muted)] hover:underline mr-auto">
              إلغاء التحديد
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse border border-[var(--border)]">
            <thead>
              <tr className="text-[var(--muted)] text-xs uppercase tracking-wide">
                {isManager && (
                  <th className="text-center px-3 py-4 bg-[var(--bg-light)] border border-[var(--border)]">
                    <input
                      type="checkbox"
                      checked={
                        shownOperations.length > 0 &&
                        shownOperations.every((op) => selectedIds.has(op.id))
                      }
                      onChange={() => toggleSelectAllVisible(shownOperations.map((op) => op.id))}
                    />
                  </th>
                )}
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">#</th>
                <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">التاريخ</th>
                <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">النوع</th>
                <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">المورد</th>
                <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">العميل</th>
                <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">المعدة</th>
                <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">التفاصيل</th>
                {hasMeterOps && <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">تكعيب النقلة (م³)</th>}
                {hasMeterOps && <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">إجمالي الأمتار (م³)</th>}
                <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">مرفق</th>
                {isManager && (
                  <>
                    <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">السعر</th>
                    <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">قيمة التشغيل</th>
                    <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">ضريبة الخصم</th>
                    <th className="text-center px-5 py-4 bg-[var(--bg-light)] border border-[var(--border)]">الصافي</th>
                  </>
                )}
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">{showDeleted ? "استرجاع" : "حذف"}</th>
              </tr>
            </thead>

            <tbody>
              {loading && (
                <tr>
                  <td colSpan={colCount} className="text-center py-10 text-[var(--muted)] border border-[var(--border)]">
                    جارٍ التحميل...
                  </td>
                </tr>
              )}

              {!loading && visibleOperations.length === 0 && (
                <tr>
                  <td colSpan={colCount} className="text-center py-10 text-[var(--muted)] border border-[var(--border)]">
                    لا توجد عمليات
                  </td>
                </tr>
              )}

              {!loading &&
                shownOperations.map((op, idx) => {
                  const attCount = (attachmentsByOp[op.id] || []).length;
                  return (
                    <tr
                      key={op.id}
                      onClick={() => setSelectedOp(op)}
                      className={`cursor-pointer transition-colors hover:bg-[var(--accent)]/10 ${
                        idx % 2 === 0 ? "bg-transparent" : "bg-[var(--bg-light)]/60"
                      }`}
                    >
                      {isManager && (
                        <td
                          className="px-3 py-4 text-center border border-[var(--border)]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedIds.has(op.id)}
                            onChange={() => toggleSelect(op.id)}
                          />
                        </td>
                      )}
                      <td className="px-4 py-4 text-[var(--muted)] border border-[var(--border)] text-center">{idx + 1}</td>
                      <td className="px-5 py-4 text-[var(--text-dark)] whitespace-nowrap border border-[var(--border)] text-center">
                        {op.operation_date}
                      </td>
                      <td className="px-5 py-4 border border-[var(--border)] text-center">
                        <span className={`text-xs px-3 py-1.5 rounded-full border font-medium ${typeColor(op.operation_type)}`}>
                          {typeLabel(op.operation_type)}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-[var(--text-dark)] font-medium border border-[var(--border)] text-center">
                        {op.suppliers?.name || "—"}
                      </td>
                      <td className="px-5 py-4 text-[var(--muted)] border border-[var(--border)] text-center">
                        {op.operation_type === "تشغيل" ? op.clients?.name || "—" : "—"}
                      </td>
                      <td className="px-5 py-4 text-[var(--muted)] border border-[var(--border)] text-center">
                        {op.equipment?.type || "—"}
                        <BasisTag label={opBasisLabel(op, basisInfo)} />
                      </td>
                      <td className="px-5 py-4 text-[var(--muted)] whitespace-nowrap border border-[var(--border)] text-center">
                        {detailsText(op)}
                      </td>
                      {hasMeterOps && (
                        <td className="px-5 py-4 text-[var(--muted)] border border-[var(--border)] text-center">
                          {op.operation_type === "تشغيل" && op.trip_count != null ? num(op.cubic_capacity_used ?? 0) : "—"}
                        </td>
                      )}
                      {hasMeterOps && (
                        <td className="px-5 py-4 text-[var(--text-dark)] font-semibold border border-[var(--border)] text-center">
                          {op.operation_type === "تشغيل" && op.trip_count != null ? num((op.trip_count || 0) * (op.cubic_capacity_used || 0)) : "—"}
                        </td>
                      )}
                      <td className="px-5 py-4 border border-[var(--border)] text-center">
                        {attCount > 0 ? (
                          <button
                            onClick={(e) => handleOpenAttachments(e, op.id)}
                            className="text-[var(--link)] hover:underline text-xs font-semibold"
                          >
                            📎 {attCount}
                          </button>
                        ) : (
                          <span className="text-[var(--border)]">—</span>
                        )}
                      </td>

                      {isManager && (
                        <>
                          <td className="px-5 py-4 text-[var(--muted)] whitespace-nowrap border border-[var(--border)] text-center">
                            {priceText(op)}
                          </td>
                          <td className="px-5 py-4 text-[var(--muted)] border border-[var(--border)] text-center">
                            {op.operation_value != null ? money(op.operation_value) : "—"}
                          </td>
                          <td className="px-5 py-4 text-[var(--muted)] border border-[var(--border)] text-center">
                            {op.tax_value != null ? money(op.tax_value) : "—"}
                          </td>
                          <td className="px-5 py-4 font-bold whitespace-nowrap border border-[var(--border)] text-center">
                            <span dir="ltr" className={op.net_amount < 0 ? "text-red-600" : "text-green-600"}>
                              {op.net_amount != null ? money(op.net_amount) : "—"}
                            </span>
                          </td>
                        </>
                      )}
                      <td
                        className="px-3 py-4 border border-[var(--border)] text-center whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {showDeleted ? (
                          isManager && (
                            <button
                              onClick={() => setActive([op.id], true)}
                              className="text-xs px-3 py-1.5 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--link)] font-semibold hover:bg-[var(--bg-light)]"
                            >
                              ↩ استرجاع
                            </button>
                          )
                        ) : (
                          canEditOperation(op, currentUser) && (
                            <button
                              onClick={() => handleQuickDelete(op.id)}
                              className={`text-xs px-3 py-1.5 rounded-md font-semibold transition-colors ${
                                pendingDeleteId === op.id
                                  ? "bg-red-600 text-white hover:bg-red-700"
                                  : "bg-[var(--surface)] border border-[var(--border)] text-red-600 hover:bg-red-50"
                              }`}
                            >
                              {pendingDeleteId === op.id ? "تأكيد الحذف؟" : "🗑"}
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {weekActive ? (
          <div className="flex items-center justify-center gap-4 py-5 border-t border-[var(--border)] flex-wrap">
            <button
              type="button"
              disabled={loading}
              onClick={() => { setWeekOffset(weekOffset + 1); topRef.current?.scrollIntoView({ block: "start" }); }}
              className="px-5 py-2 rounded-md text-sm font-bold border bg-[var(--surface)] text-[var(--text-dark)] border-[var(--border)] hover:bg-[var(--bg-light)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              التالي ‹
            </button>
            <div className="text-center min-w-[230px]">
              <div className="font-extrabold text-[var(--accent-text)]">
                {fmtDate(wk.from)} ← {fmtDate(wk.to)}
              </div>
              <div className="text-xs text-[var(--muted)] mt-0.5">
                {weekOffset === 0 ? "الأسبوع الحالي" : weekOffset === 1 ? "الأسبوع اللي فات" : weekOffset === 2 ? "قبل أسبوعين" : `قبل ${weekOffset.toLocaleString("en-US")} ${weekOffset <= 10 ? "أسابيع" : "أسبوعًا"}`}
                {!loading && ` · ${visibleOperations.length.toLocaleString("en-US")} عملية`}
              </div>
            </div>
            <button
              type="button"
              disabled={weekOffset <= 0 || loading}
              onClick={() => { setWeekOffset(weekOffset - 1); topRef.current?.scrollIntoView({ block: "start" }); }}
              className="px-5 py-2 rounded-md text-sm font-bold border bg-[var(--surface)] text-[var(--text-dark)] border-[var(--border)] hover:bg-[var(--bg-light)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              › السابق
            </button>
          </div>
        ) : (
          !loading && visibleOperations.length > shownCount && (
            <div className="flex items-center justify-center gap-3 py-4">
              <span className="text-sm text-[var(--muted)]">
                معروض {shownCount.toLocaleString("en-US")} من {visibleOperations.length.toLocaleString("en-US")}
              </span>
              <button
                onClick={() => setShownCount((n) => n + PAGE_SIZE)}
                className="text-sm px-4 py-1.5 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--text-dark)] font-semibold hover:bg-[var(--bg-light)] transition-colors"
              >
                عرض المزيد
              </button>
            </div>
          )
        )}
      </div>

      {purgeOpen && (
        <PurgeConfirm title={`حذف نهائي لـ ${selectedIds.size.toLocaleString("en-US")} عملية`} busy={purging} onConfirm={handlePurge} onClose={() => setPurgeOpen(false)}>
          <p>العمليات دي هتتمسح من السيستم تمامًا، كأنها عمر ما اتسجّلت.</p>
          <p>هيتمسح معاها: مرفقاتها (الصور والملفات) وسجل تعديلاتها.</p>
          <p>هيفضل سطر واحد في سجل الحذف النهائي فيه العدد وإنت ومتى، من غير أي تفاصيل.</p>
        </PurgeConfirm>
      )}

      {selectedOp && !editingOp && (
        <OperationDetail
          operation={selectedOp}
          currentUser={currentUser}
          onClose={() => setSelectedOp(null)}
          onEdit={() => setEditingOp(selectedOp)}
        />
      )}

      {editingOp && (
        <OperationEdit
          operation={editingOp}
          currentUser={currentUser}
          onClose={() => {
            setEditingOp(null);
            setSelectedOp(null);
          }}
          onSaved={() => {
            setEditingOp(null);
            setSelectedOp(null);
            loadOperations();
          }}
        />
      )}
    </div>
  );
}