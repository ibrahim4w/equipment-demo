import { useState, useEffect, useRef } from "react";
import { usePersistentState } from '../../utils/usePersistentState'
import { supabase } from "../../lib/supabaseClient";
import { fetchAll } from "../../utils/fetchAll";
import { useToast } from "../common/Toast";
import PriceChangeModal from "./PriceChangeModal";
import SupplierRatesModal from "./SupplierRatesModal";
import EquipmentPricesTable from "./EquipmentPricesTable";
import PurgeConfirm from "../common/PurgeConfirm";
import { parseRate, fmtRate } from "../../utils/rates";
import { purgeMaster } from "../../utils/purge";
import RoutePriceChangeModal from "./RoutePriceChangeModal";

const ALL_TABS = [
  { key: "suppliers", label: "الموردين" },
  { key: "clients", label: "العملاء" },
  { key: "equipment", label: "المعدات" },
  { key: "supply_items", label: "بنود التوريد" },
  { key: "sites", label: "المواقع" },
  { key: "haul_routes", label: "وجهات النقل" },
];

export default function MasterData({ currentUser, initialPriceTargetId, initialFocus }) {
  const showToast = useToast();
  const isManager = currentUser.role === "manager";
  const isFuel = currentUser.role === "fuel";

  const TABS = isFuel
    ? ALL_TABS.filter((t) => t.key === "suppliers" || t.key === "equipment")
    // المواقع هيكلة إدارية (بتتحدد لمستخدمي التشغيل من شاشة إدارة المستخدمين) — للمدير بس
    // وجهات النقل كمان إعداد أسعار — للمدير بس
    : isManager
      ? ALL_TABS
      : ALL_TABS.filter((t) => t.key !== "sites" && t.key !== "haul_routes");

  const [activeTab, setActiveTab] = usePersistentState('eq_master_tab', "suppliers");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [priceTarget, setPriceTarget] = useState(null);
  const [purgeTarget, setPurgeTarget] = useState(null); // عنصر محذوف بنأكد حذفه النهائي (صاحب النظام بس)
  const [purging, setPurging] = useState(false);
  const [ratesTarget, setRatesTarget] = useState(null); // معدة بنعدّل أسعار الموردين بتاعتها
  const handledPriceTarget = useRef(null); // آخر طلب «تحديد سعر» اتنفّذ (عشان مايتكررش)
  const [searchQuery, setSearchQuery] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all"); // فلتر الحالة: الكل / نشط / غير نشط
  const [counts, setCounts] = useState({}); // عدد العناصر غير المحذوفة في كل تبويب
  const [rateCounts, setRateCounts] = useState({}); // { equipment_id: عدد الموردين اللي ليهم سعر خاص }
  const countsLoaded = useRef(false);
  const formRef = useRef(null);

  // لو جايين من البحث السريع بطلب تغيير سعر معدة — افتح تاب المعدات
  useEffect(() => {
    if (initialPriceTargetId) setActiveTab("equipment");
  }, [initialPriceTargetId]);

  // جاي من إشعار أو بحث: افتح التاب المطلوب على الاسم (ولو ده حذف نفتح «المحذوف»)
  const pendingSearch = useRef(null);
  useEffect(() => {
    if (!initialFocus?.tab) return;
    pendingSearch.current = initialFocus.search || "";
    setShowDeleted(!!initialFocus.showDeleted);
    if (activeTab === initialFocus.tab) {
      // نفس التاب مفتوح: التاب مش هيتغيّر، فنطبّق البحث مباشرة
      setSearchQuery(pendingSearch.current);
      pendingSearch.current = null;
    } else {
      setActiveTab(initialFocus.tab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFocus]);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState("نشط");
  const [taxExempt, setTaxExempt] = useState(false);
  const [hourlyRate, setHourlyRate] = useState("");
  const [meterRate, setMeterRate] = useState("");
  const [pricingType, setPricingType] = useState("hourly");
  const [openingBalance, setOpeningBalance] = useState("");
  const [siteId, setSiteId] = useState(""); // موقع العميل — المدير يختار أي موقع، وغير المدير يختار من المواقع اللي بيشوفها
  const [mySiteIds, setMySiteIds] = useState([]); // مواقع المستخدم الحالي: الأساسي + الإضافية (user_sites)
  const [sites, setSites] = useState([]);
  // عربية مياه: بتظهر في صفحة «تسجيل مياه»؛ وجهتها الافتراضية اختيارية (بتتحدد مسبقًا في كل عملية وتتغير)؛
  // وسعرها سعر العربية نفسها، مع إمكانية سعر خاص ليها على وجهة معينة (routeRates: { routeId: "سعر" }).
  const [isWater, setIsWater] = useState(false);
  const [defaultRouteId, setDefaultRouteId] = useState("");
  const [defaultCubic, setDefaultCubic] = useState(""); // تكعيب النقلة الثابت للعربية بالمتر (م³)
  const [routeRates, setRouteRates] = useState({});
  const [haulRoutes, setHaulRoutes] = useState([]);
  // مكان ظهور المعدة / البند في المستخلصات (فاضي = تلقائي)، ووحدة عرض المعدة، وطريقة حساب كمية البند
  const [extractSheet, setExtractSheet] = useState("");
  const [extractUnit, setExtractUnit] = useState("");
  const [extractQty, setExtractQty] = useState("meters");
  const [routeRate, setRouteRate] = useState(""); // سعر الوجهة (تاب وجهات النقل)
  const [routePriceTarget, setRoutePriceTarget] = useState(null);

  useEffect(() => {
    loadItems();
    loadRateCounts();
    resetForm();
    setShowForm(false);
    // لو جايين من إشعار/بحث بنفتح التاب على الاسم نفسه بدل ما نصفّر البحث
    setSearchQuery(pendingSearch.current ?? "");
    pendingSearch.current = null;
  }, [activeTab]);

  // الوجهات النشطة (لوجهة العربية الافتراضية وأسعارها الخاصة)
  useEffect(() => {
    supabase
      .from("haul_routes")
      .select("id, name, rate")
      .eq("status", "نشط")
      .order("name")
      .then(({ data }) => setHaulRoutes(data || []));
  }, []);

  // أعداد العناصر في كل تبويب (عرض بس) — بتتحمّل مرة واحدة، وبعدها بنحدّث تبويب المعدات من القايمة نفسها
  useEffect(() => {
    let cancelled = false;
    ;(async () => {
      const next = {};
      await Promise.all(
        TABS.map(async (t) => {
          const { count } = await supabase.from(t.key).select("id", { count: "exact", head: true }).neq("status", "محذوف");
          if (typeof count === "number") next[t.key] = count;
        })
      );
      if (!cancelled) {
        setCounts(next);
        countsLoaded.current = true;
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // أسعار الموردين لكل معدة (عرض بس): بنعرف أي معدة ليها أسعار خاصة عشان تبان من غير ما تفتح حاجة
  const loadRateCounts = () => {
    supabase
      .from("supplier_equipment_rates")
      .select("equipment_id")
      .then(({ data, error }) => {
        if (error) return;
        const map = {};
        for (const r of data || []) map[r.equipment_id] = (map[r.equipment_id] || 0) + 1;
        setRateCounts(map);
      });
  };

  // قايمة المواقع لاختيار موقع العميل (تُحمَّل مرة واحدة بس)
  useEffect(() => {
    supabase
      .from("sites")
      .select("id, name")
      .order("name")
      .then(({ data, error }) => {
        if (!error) setSites(data || []);
      });
  }, []);

  // مواقع المستخدم الحالي: موقعه الأساسي + المواقع الإضافية من user_sites.
  // لو معاه أكتر من موقع، بيختار هو العميل الجديد يتسجل في أنهي واحد فيهم.
  useEffect(() => {
    if (isManager || !currentUser?.id) {
      setMySiteIds(currentUser?.site_id != null ? [String(currentUser.site_id)] : []);
      return;
    }
    supabase
      .from("user_sites")
      .select("site_id")
      .eq("user_id", currentUser.id)
      .then(({ data }) => {
        const ids = [currentUser.site_id, ...(data || []).map((r) => r.site_id)]
          .filter((v) => v != null)
          .map(String);
        setMySiteIds([...new Set(ids)]);
      });
  }, [isManager, currentUser?.id, currentUser?.site_id]);


  // فلترة القايمة حسب البحث (بيدور في الاسم/النوع، الكود، الهاتف)
  const filteredItems = items.filter((item) => {
    if (item.status === "محذوف" && !showDeleted) return false;
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    const haystack = [item.name, item.type, item.code, item.phone, item.address]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  // تحذير قبل الإيقاف/الحذف لو العنصر ليه أثر شغّال (رصيد مورد مش صفر، وجهة/موقع مستخدمين)
  async function usageNote(item) {
    try {
      if (activeTab === "suppliers") {
        const { data } = await supabase.from("supplier_balances").select("current_balance").eq("id", item.id).maybeSingle();
        const bal = Number(data?.current_balance || 0);
        if (Math.abs(bal) > 0.005) {
          return `\n\n⚠️ رصيد المورد ده دلوقتي ${bal.toLocaleString('en-US')} جنيه (مش صفر). المورد هيختفي من الداشبورد ومن إجمالي المستحق (هيظهر سطر تنبيه بإجمالي أرصدة المحذوفين)، ومش هيظهر في الاختيارات الجديدة. لو لسه ليه حساب الأحسن تصفّيه الأول أو تسترجعه بعدين.`;
        }
      }
      if (activeTab === "haul_routes") {
        const { count } = await supabase.from("operations").select("id", { count: "exact", head: true }).eq("haul_route_id", item.id).eq("is_active", true);
        if ((count || 0) > 0) {
          return `\n\n⚠️ الوجهة دي مسجّل عليها ${count} عملية. هتفضل ظاهرة في العمليات القديمة، بس مش هتتاح لعمليات جديدة.`;
        }
      }
      if (activeTab === "sites") {
        const [a, b] = await Promise.all([
          supabase.from("clients").select("id", { count: "exact", head: true }).eq("site_id", item.id).neq("status", "محذوف"),
          supabase.from("profiles").select("id", { count: "exact", head: true }).eq("site_id", item.id),
        ]);
        if ((a.count || 0) + (b.count || 0) > 0) {
          return `\n\n⚠️ الموقع ده مربوط بـ ${a.count || 0} عميل و${b.count || 0} مستخدم. غيّر موقعهم الأول، وإلا هيفضلوا مربوطين بموقع موقوف.`;
        }
      }
    } catch {
      /* التحذير اختياري — لو فشل نكمل عادي */
    }
    return "";
  }

  async function handleQuickDeactivate(item) {
    const label = item.name || item.type || "العنصر ده";
    const note = await usageNote(item);
    const confirmed = window.confirm(
      `متأكد إنك عايز توقف "${label}"؟ هيختفي من كل الاختيارات الجديدة، بس هيفضل ظاهر في القايمة دي وتاريخه القديم (العمليات المسجّلة عليه) هيفضل زي ما هو.${note}`
    );
    if (!confirmed) return;

    const { error } = await supabase.from(activeTab).update({ status: "غير نشط" }).eq("id", item.id);
    if (error) {
      showToast("حدث خطأ أثناء الإيقاف: " + error.message, "error");
      return;
    }
    loadItems();
  }

  // حذف نهائي (صاحب النظام بس) لمورد/عميل/معدة/صنف محذوف ومالوش أي عمليات أو توريدات عليه.
  // لو عليه عمليات، القاعدة بترفض وبتقول كام عملية — احذفها نهائيًا الأول من «سجل العمليات ← المحذوفات».
  async function handlePurge() {
    if (!purgeTarget) return;
    setPurging(true);
    const { deleted, error } = await purgeMaster(activeTab, purgeTarget.id);
    setPurging(false);
    if (error) {
      showToast(error.message || "تعذّر الحذف النهائي", "error");
      return;
    }
    if (deleted > 0) showToast("تم الحذف النهائي", "success");
    setPurgeTarget(null);
    await loadItems();
  }

  async function handleDelete(item) {
    const label = item.name || item.type || "العنصر ده";
    const note = await usageNote(item);
    const confirmed = window.confirm(
      `متأكد إنك عايز تمسح "${label}"؟ هيختفي من القايمة دي تمامًا (مش هتشوفه غير لو فعّلت "إظهار المحذوف")، بس العمليات القديمة المسجّلة عليه مش هتتأثر خالص وهتفضل زي ما هي في الكشوفات والتقارير.${note}`
    );
    if (!confirmed) return;

    const { error } = await supabase.from(activeTab).update({ status: "محذوف" }).eq("id", item.id);
    if (error) {
      showToast("حدث خطأ أثناء الحذف: " + error.message, "error");
      return;
    }
    loadItems();
  }

  async function handleRestore(item) {
    const { error } = await supabase.from(activeTab).update({ status: "نشط" }).eq("id", item.id);
    if (error) {
      showToast("حدث خطأ أثناء الاسترجاع: " + error.message, "error");
      return;
    }
    loadItems();
  }

  // رقم آخر تحميل: لو بدّلت التاب بسرعة، رد التاب القديم ماينفعش يكتب فوق التاب الحالي
  const loadToken = useRef(0);

  async function loadItems() {
    const token = ++loadToken.current;
    const tab = activeTab;
    setLoading(true);
    let data = [];
    try {
      // fetchAll: Supabase بترجّع 1000 صف بس في الاستعلام الواحد (وبتسكت)، والعملاء/الموردين هيكتروا مع الوقت
      data = await fetchAll(() => supabase.from(tab).select("*").order("id", { ascending: false }));
    } catch (error) {
      if (token === loadToken.current) {
        showToast("تعذّر تحميل البيانات: " + (error.message || error), "error");
        setLoading(false);
      }
      return;
    }
    if (token !== loadToken.current) return;
    setItems(data);

    // لو جايين من البحث السريع بطلب "تغيير سعر معدة" — افتح المودال على طول
    // مرة واحدة بس لكل طلب: قبل كده المودال كان بيرجع يفتح مع كل تحميل للقايمة (بعد الحفظ أو الحذف...)
    // لأن الطلب فضل موجود. والمعدة المحذوفة مايتفتحش ليها مودال أصلًا.
    if (initialPriceTargetId && tab === "equipment" && handledPriceTarget.current !== initialPriceTargetId) {
      handledPriceTarget.current = initialPriceTargetId;
      const target = data.find((x) => x.id === initialPriceTargetId);
      if (target && isManager && target.status !== "محذوف") {
        setPriceTarget(target);
      }
    }

    setLoading(false);
  }

  function resetForm() {
    setName("");
    setPhone("");
    setAddress("");
    setNotes("");
    setStatus("نشط");
    setHourlyRate("");
    setMeterRate("");
    setPricingType("hourly");
    setOpeningBalance("");
    setTaxExempt(false);
    setSiteId(!isManager && currentUser?.site_id != null ? String(currentUser.site_id) : "");
    setIsWater(false);
    setDefaultRouteId("");
    setDefaultCubic("");
    setExtractSheet("");
    setExtractUnit("");
    setExtractQty("meters");
    setRouteRates({});
    setRouteRate("");
    setEditingItem(null);
  }

  function openEdit(item) {
    setEditingItem(item);
    setName(item.name || item.type || "");
    setPhone(item.phone || "");
    setAddress(item.address || "");
    setNotes(item.notes || "");
    setStatus(item.status || "نشط");
    setHourlyRate(item.hourly_rate ?? "");
    setMeterRate(item.meter_rate ?? "");
    setPricingType(item.pricing_type || "hourly");
    setOpeningBalance(item.opening_balance ?? "");
    setTaxExempt(item.tax_exempt || false);
    setSiteId(item.site_id != null ? String(item.site_id) : "");
    setIsWater(item.category === "مياه");
    setDefaultRouteId(item.default_haul_route_id != null ? String(item.default_haul_route_id) : "");
    setDefaultCubic(item.default_cubic_capacity != null ? String(item.default_cubic_capacity) : "");
    setExtractSheet(item.extract_sheet || "");
    setExtractUnit(item.extract_unit || "");
    setExtractQty(item.extract_qty || "meters");
    setRouteRates({});
    if (item.pricing_type === "per_meter" && activeTab === "equipment") {
      supabase
        .from("equipment_route_rates")
        .select("route_id, rate")
        .eq("equipment_id", item.id)
        .then(({ data }) => {
          const m = {};
          (data || []).forEach((r) => (m[r.route_id] = String(r.rate)));
          setRouteRates(m);
        });
    }
    setRouteRate(item.rate ?? "");
    setShowForm(true);
    // نستنى الفورم يترسم قبل ما نعمل سكرول ليه
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }

  function openNew() {
    resetForm();
    setShowForm(true);
  }

  // الحقل اللي بيمثل "الاسم" يختلف حسب التاب (name أو type)
  function nameColumn() {
    return activeTab === "equipment" ? "type" : "name";
  }

  // بيرجّع الصف المكرر (لو فيه) عشان نعرف لو هو محذوف ونقول للمستخدم يسترجعه بدل ما يضيفه تاني
  async function checkDuplicate(trimmedName) {
    const col = nameColumn();
    // ilike بيعتبر % و _ رموز بحث (مثلًا "ا_ب" كان هيطابق "اxب")؛ بنهربهم عشان الاسم يتقارن زي ما هو
    const escaped = trimmedName.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
    let query = supabase
      .from(activeTab)
      .select("id, status")
      .ilike(col, escaped); // ilike = بدون حساسية لحالة الأحرف

    // لو بنعدّل، لازم نستثني نفس السجل من فحص التكرار
    if (editingItem) {
      query = query.neq("id", editingItem.id);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data || [])[0] || null;
  }

  async function handleSubmit(e) {
    e.preventDefault();

    const trimmedName = name.trim();
    if (!trimmedName) {
      showToast("الاسم مطلوب", "error");
      return;
    }

    // ---- تكعيب العربية بالمتر (م³ للنقلة): لازم عند الإضافة، وأي قيمة لازم تكون أكبر من صفر ----
    if (activeTab === "equipment" && pricingType === "per_meter") {
      if (defaultCubic === "" && !editingItem) {
        showToast("اكتب تكعيب العربية (م³ للنقلة) — بيظهر تلقائي وقت التسجيل وتقدر تغيّره في العملية", "error");
        return;
      }
      if (defaultCubic !== "" && !(parseFloat(defaultCubic) > 0)) {
        showToast("تكعيب العربية لازم يكون رقم أكبر من صفر", "error");
        return;
      }
    }

    // ---- تحقق من الأسعار والأرصدة قبل الحفظ ----
    if (activeTab === "equipment" && isManager) {
      if (pricingType === "hourly" && !(parseRate(hourlyRate) > 0)) {
        showToast("سعر الساعة لازم يكون رقم أكبر من صفر", "error");
        return;
      }
      if (pricingType === "per_meter") {
        if (meterRate !== "" && !(parseFloat(meterRate) > 0)) {
          showToast("سعر المتر لازم يكون رقم أكبر من صفر (أو سيبه فاضي عشان ياخد السعر العام)", "error");
          return;
        }
      }
    }
    if (activeTab === "equipment" && isManager && pricingType === "per_meter" && isWater) {
      const bad = Object.entries(routeRates).find(([, v]) => v !== "" && !(parseFloat(v) > 0));
      if (bad) {
        showToast("الأسعار الخاصة بالوجهات لازم تكون أرقام أكبر من صفر (أو سيبها فاضية)", "error");
        return;
      }
    }
    if (activeTab === "haul_routes" && isManager && !(parseFloat(routeRate) > 0)) {
      showToast("اكتب سعر المتر للوجهة (رقم أكبر من صفر)", "error");
      return;
    }
    if (activeTab === "suppliers" && isManager && openingBalance !== "" && !Number.isFinite(parseFloat(openingBalance))) {
      showToast("الرصيد السابق لازم يكون رقم", "error");
      return;
    }

    // تغيير الرصيد السابق أو الإعفاء الضريبي لمورد بيأثر على الحسابات: لازم تأكيد صريح
    if (editingItem && activeTab === "suppliers" && isManager) {
      const oldOb = Number(editingItem.opening_balance || 0);
      const newOb = openingBalance !== "" ? parseFloat(openingBalance) : 0;
      const msgs = [];
      if (Math.abs(newOb - oldOb) > 0.004) {
        msgs.push(
          `الرصيد السابق هيتغيّر من ${oldOb.toLocaleString('en-US')} إلى ${newOb.toLocaleString('en-US')}، ورصيد المورد الحالي هيتغيّر بنفس الفرق (${(newOb - oldOb).toLocaleString('en-US')} جنيه).`
        );
      }
      if (!!editingItem.tax_exempt !== taxExempt) {
        msgs.push(
          taxExempt
            ? "هيتفعّل الإعفاء الضريبي — على العمليات الجديدة بس."
            : "هيتلغي الإعفاء الضريبي — على العمليات الجديدة بس (القديمة تفضل زي ما هي)."
        );
      }
      if (msgs.length > 0 && !window.confirm(msgs.join("\n\n") + "\n\nالتغيير ده بيتسجّل في سجل التعديلات. تكمل؟")) {
        return;
      }
    }

    setSubmitting(true);

    // معدة عليها عمليات: مينفعش نغيّر نوع التسعير (ساعة ↔ متر)، وتغيير الوجهة الافتراضية يستاهل تحذير
    if (editingItem && activeTab === "equipment" && isManager) {
      const oldType = editingItem.pricing_type || "hourly";
      const pricingChanged = oldType !== pricingType;
      const routeChanged = false;
      if (pricingChanged || routeChanged) {
        const { count, error: cErr } = await supabase
          .from("operations")
          .select("id", { count: "exact", head: true })
          .eq("equipment_id", editingItem.id);
        if (cErr) {
          setSubmitting(false);
          showToast("تعذّر التحقق من عمليات المعدة: " + cErr.message, "error");
          return;
        }
        if ((count || 0) > 0) {
          if (pricingChanged) {
            setSubmitting(false);
            showToast(
              `المعدة دي عليها ${count} عملية مسجّلة، مينفعش تغيّر نوع التسعير. ضيف معدة جديدة بدلها وأوقف دي.`,
              "error"
            );
            return;
          }
          if (!window.confirm(`المعدة دي عليها ${count} عملية مسجّلة. تغيير طريقة تسعيرها (وجهات ↔ سعر ثابت) بيأثر على العمليات الجديدة بس، والقديمة بتفضل بسعرها. وتغيير الأسعار بأثر رجعي هيتم من مكان تاني (الوجهة بدل العربية). تكمل؟`)) {
            setSubmitting(false);
            return;
          }
        }
      }
    }

    let duplicate = null;
    try {
      duplicate = await checkDuplicate(trimmedName);
    } catch (err) {
      setSubmitting(false);
      showToast("تعذّر فحص التكرار: " + (err.message || err), "error");
      return;
    }
    if (duplicate) {
      setSubmitting(false);
      showToast(
        duplicate.status === "محذوف"
          ? `${trimmedName} موجود في المحذوفات — فعّل «إظهار المحذوف» واسترجعه بدل ما تضيفه تاني`
          : `${trimmedName} موجود بالفعل في القائمة — لا يمكن إضافته مرتين`,
        "error"
      );
      return;
    }

    let payload = { status };

    if (activeTab === "equipment") {
      payload.type = trimmedName;
      payload.pricing_type = pricingType;
      payload.notes = notes || null;
      if (isManager && pricingType === "hourly") {
        payload.hourly_rate = parseRate(hourlyRate);
        payload.meter_rate = null;
        payload.category = null;
        payload.default_haul_route_id = null;
        payload.default_cubic_capacity = null;
        payload.extract_sheet = extractSheet || null;
        payload.extract_unit = extractUnit || null;
      } else if (isManager && pricingType === "per_meter") {
        payload.hourly_rate = null;
        payload.meter_rate = meterRate !== "" ? parseFloat(meterRate) : null;
        payload.category = isWater ? "مياه" : null;
        payload.default_haul_route_id = isWater && defaultRouteId !== "" ? Number(defaultRouteId) : null;
        payload.default_cubic_capacity = defaultCubic !== "" ? Number(defaultCubic) : null;
        payload.extract_sheet = extractSheet || null;
        payload.extract_unit = extractUnit || null;
      } else if (!isManager) {
        // مستخدم التشغيل بيحدد نوع المعدة/العربية (مياه ولا لأ، ووجهتها الافتراضية)، والسعر بس يحدده المدير
        if (pricingType === "per_meter") {
          payload.category = isWater ? "مياه" : null;
          payload.default_haul_route_id = isWater && defaultRouteId !== "" ? Number(defaultRouteId) : null;
          payload.default_cubic_capacity = defaultCubic !== "" ? Number(defaultCubic) : null;
        } else {
          payload.category = null;
          payload.default_haul_route_id = null;
          payload.default_cubic_capacity = null;
        }
      }
    } else if (activeTab === "supply_items") {
      payload.name = trimmedName;
      if (isManager) {
        payload.extract_sheet = extractSheet || null;
        payload.extract_qty = extractQty;
      }
    } else if (activeTab === "suppliers") {
      payload.name = trimmedName;
      payload.phone = phone || null;
      payload.address = address || null;
      payload.notes = notes || null;
      if (isManager) {
        payload.opening_balance = openingBalance !== "" ? parseFloat(openingBalance) : 0;
        payload.tax_exempt = taxExempt;
      }
    } else if (activeTab === "haul_routes") {
      payload.name = trimmedName;
      if (isManager) payload.rate = parseFloat(routeRate);
    } else if (activeTab === "sites") {
      payload.name = trimmedName;
    } else {
      payload.name = trimmedName;
      payload.phone = phone || null;
      payload.address = address || null;
      payload.notes = notes || null;
      // موقع العميل: المدير يحدد أي موقع، وغير المدير يحدد من المواقع اللي بيشوفها (لو معاه أكتر من موقع)
      if (activeTab === "clients" && (isManager || mySiteIds.length > 1)) {
        payload.site_id = siteId === "" ? null : Number(siteId);
      }
    }

    if (editingItem) {
      const { data: updated, error } = await supabase
        .from(activeTab)
        .update(payload)
        .eq("id", editingItem.id)
        .select("id");
      setSubmitting(false);
      if (error) {
        showToast("حدث خطأ: " + error.message, "error");
        return;
      }
      if (!updated || updated.length === 0) {
        showToast("التعديل ما اتحفظش - مفيش صلاحية تعديل", "error");
        return;
      }
      if (activeTab === "equipment" && isManager && pricingType === "per_meter") await saveRouteRates(editingItem.id);
      showToast("تم تعديل البيانات بنجاح", "success");
    } else {
      const { data: inserted, error } = await supabase.from(activeTab).insert(payload).select("id");
      setSubmitting(false);
      if (error) {
        showToast("حدث خطأ: " + error.message, "error");
        return;
      }
      if (activeTab === "equipment" && isManager && pricingType === "per_meter" && inserted?.[0]?.id) await saveRouteRates(inserted[0].id);
      showToast(
        activeTab === "equipment" && !isManager
          ? "تمت إضافة المعدة، وستحتاج لتحديد السعر من عند مدير النظام"
          : "تمت الإضافة بنجاح",
        "success"
      );
    }

    setShowForm(false);
    resetForm();
    loadItems();
  }

  // أسعار العربية الخاصة على الوجهات: بتتحفظ بعد حفظ العربية (للمدير). فاضي = العربية بتاخد سعرها العادي على الوجهة دي.
  async function saveRouteRates(equipmentId) {
    const keep = [];
    const remove = [];
    for (const r of haulRoutes) {
      const v = isWater ? routeRates[r.id] : "";
      if (v !== undefined && v !== "" && parseFloat(v) > 0) keep.push({ equipment_id: equipmentId, route_id: r.id, rate: parseFloat(v) });
      else remove.push(r.id);
    }
    if (keep.length > 0) {
      const { error } = await supabase.from("equipment_route_rates").upsert(keep, { onConflict: "equipment_id,route_id" });
      if (error) showToast("اتحفظت العربية، لكن أسعار الوجهات ما اتحفظتش: " + error.message, "error");
    }
    if (remove.length > 0) await supabase.from("equipment_route_rates").delete().eq("equipment_id", equipmentId).in("route_id", remove);
  }

  const currentTabLabel = TABS.find((t) => t.key === activeTab)?.label;

  function newItemLabel() {
    if (currentTabLabel === "الموردين") return "مورد";
    if (currentTabLabel === "العملاء") return "عميل";
    if (currentTabLabel === "المعدات") return "معدة";
    if (currentTabLabel === "المواقع") return "موقع";
    return "بند";
  }

  return (
    <div className="max-w-[1600px] mx-auto p-6">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-6">
          <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
            <div className="flex gap-2 flex-wrap">
              {TABS.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-4 py-2 rounded-md text-sm font-semibold transition-all duration-200 border ${
                    activeTab === tab.key
                      ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                      : "bg-[var(--bg-light)] text-[var(--muted)] border-[var(--border)] hover:border-[var(--accent)]/60"
                  }`}
                >
                  {tab.label}
                  {counts[tab.key] != null && (
                    <span className={`mr-1.5 text-[11px] font-bold print:hidden ${activeTab === tab.key ? "text-white/70" : "text-[var(--muted)]"}`}>
                      {counts[tab.key]}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => window.print()}
                className="text-sm px-4 py-2 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)] font-semibold hover:bg-[var(--border)] transition-colors"
              >
                طباعة
              </button>
              <button
                onClick={openNew}
                className="text-sm px-4 py-2 rounded-md bg-[var(--primary)] text-white font-bold hover:bg-[var(--primary-hover)] transition-colors"
              >
                + إضافة {newItemLabel()}
              </button>
            </div>
          </div>

          {showForm && (
            <form
              ref={formRef}
              onSubmit={handleSubmit}
              className="mb-6 p-5 bg-[var(--bg-light)] border border-[var(--border)] rounded-md space-y-4"
            >
              <h3 className="text-sm font-bold text-[var(--text-dark)]">
                {editingItem ? "تعديل" : "إضافة"} {newItemLabel()}
              </h3>

              <div>
                <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                  {activeTab === "equipment"
                    ? "نوع المعدة"
                    : activeTab === "supply_items"
                      ? "اسم البند"
                      : activeTab === "sites"
                        ? "اسم الموقع"
                        : activeTab === "haul_routes"
                          ? "اسم الوجهة (مثال: غراب - صلة دهشور)"
                          : "الاسم"}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>

              {activeTab === "supply_items" && isManager && (
                <>
                  <div>
                    <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">يظهر في مستخلص</label>
                    <select
                      value={extractSheet}
                      onChange={(e) => setExtractSheet(e.target.value)}
                      className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                    >
                      <option value="">مستخلص التوريدات (الوضع العادي)</option>
                      <option value="equipment">مستخلص المعدات</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">كمية البند بتتحسب</label>
                    <select
                      value={extractQty}
                      onChange={(e) => setExtractQty(e.target.value)}
                      className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                    >
                      <option value="meters">بالأمتار (م³)</option>
                      <option value="trips">بعدد النقلات</option>
                    </select>
                  </div>
                </>
              )}

              {activeTab === "haul_routes" && isManager && (
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">سعر الوجهة الاحتياطي (جنيه/م³)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={routeRate}
                    onChange={(e) => setRouteRate(e.target.value)}
                    required
                    placeholder="مثلاً: 38 أو 48"
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                  />
                  <p className="text-xs text-[var(--muted)] mt-1.5">
                    ده السعر الاحتياطي للوجهة: بيتحسب بس لعربية ملهاش سعر خاص بيها ولا سعر خاص على الوجهة دي. العربية اللي ليها سعر بتتسعّر بسعرها. تغييره هنا بيأثر على العمليات الجديدة بس؛ لتغييره بأثر رجعي استخدم زر «💰 تغيير سعر» في القايمة.
                  </p>
                </div>
              )}

              {activeTab === "equipment" && (
                <>
                  <div>
                    <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                      نوع التسعير
                    </label>
                    <select
                      value={pricingType}
                      onChange={(e) => setPricingType(e.target.value)}
                      className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                    >
                      <option value="hourly">بالساعة (لودر)</option>
                      <option value="per_meter">بالمتر (عربية)</option>
                    </select>
                  </div>

                  {pricingType === "hourly" && isManager && (
                    <div>
                      <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                        سعر الساعة
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={hourlyRate}
                        onChange={(e) => setHourlyRate(e.target.value)}
                        placeholder="مثلاً: 871.43 أو سعر اليوم ÷ 7 زي 6100/7"
                        required
                        className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                      />
                      <p className="text-xs text-[var(--muted)] mt-1.5">
                        تغيير السعر هنا يؤثر على العمليات الجديدة فقط. لتغيير
                        السعر بأثر رجعي استخدم زر «تغيير سعر».
                      </p>
                    </div>
                  )}

                  {pricingType === "per_meter" && (
                    <div>
                      <label className="block text-sm font-semibold text-[var(--text-dark)] mb-1.5">
                        تكعيب العربية (م³ للنقلة) {!editingItem && <span className="text-red-600">*</span>}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={defaultCubic}
                        onChange={(e) => setDefaultCubic(e.target.value)}
                        placeholder="مثلاً: 18"
                        className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                      />
                      <p className="text-xs text-[var(--muted)] mt-1">ثابت للعربية: بيظهر تلقائي وقت تسجيل العملية، وتقدر تغيّره في أي عملية.</p>
                    </div>
                  )}

                  {pricingType === "per_meter" && isManager && (
                    <div>
                      <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">سعر المتر لهذه العربية (جنيه)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={meterRate}
                        onChange={(e) => setMeterRate(e.target.value)}
                        placeholder="مثلاً: 12 أو 38 أو 48"
                        className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                      />
                      <p className="text-xs text-[var(--muted)] mt-1.5">
                        لو سبتها فاضية هتتحسب بالسعر العام من شاشة الإعدادات. لتغيير السعر بأثر رجعي استخدم زر «تغيير سعر».
                      </p>
                    </div>
                  )}

                  {pricingType === "per_meter" && (
                    <label className="flex items-start gap-2.5 p-3.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)] cursor-pointer">
                      <input type="checkbox" checked={isWater} onChange={(e) => setIsWater(e.target.checked)} className="mt-1" />
                      <span>
                        <span className="block text-sm font-semibold text-[var(--text-dark)]">عربية مياه (تظهر في صفحة «تسجيل مياه»)</span>
                        <span className="block text-xs text-[var(--muted)] mt-1">
                          بتتسجل بسعرها العادي فوق. الوجهة اختيارية: تقدر تحدد وجهة افتراضية (زي دهشور) وتغيّرها في أي عملية.
                          بتختفي من «تسجيل عملية» العام.
                        </span>
                      </span>
                    </label>
                  )}

                  {pricingType === "per_meter" && isWater && (
                    <div className="p-3.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)] space-y-3">
                      <div>
                        <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">وجهة التحميل الافتراضية (اختياري)</label>
                        <select
                          value={defaultRouteId}
                          onChange={(e) => setDefaultRouteId(e.target.value)}
                          className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                        >
                          <option value="">من غير وجهة</option>
                          {haulRoutes.map((r) => (
                            <option key={r.id} value={r.id}>{r.name}</option>
                          ))}
                        </select>
                      </div>

                      {isManager && haulRoutes.length > 0 && (
                        <div>
                          <span className="block text-sm font-semibold text-[var(--text-dark)] mb-1">سعر خاص للعربية دي على وجهة معينة (اختياري)</span>
                          <p className="text-xs text-[var(--muted)] mb-2">
                            لو سبت الخانة فاضية، العربية بتتحسب بسعرها العادي على الوجهة دي.
                          </p>
                          <div className="space-y-2">
                            {haulRoutes.map((r) => (
                              <label key={r.id} className="flex items-center gap-3">
                                <span className="flex-1 text-sm text-[var(--text-dark)]">{r.name}</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={routeRates[r.id] ?? ""}
                                  onChange={(e) => setRouteRates((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                  placeholder={meterRate ? `سعر العربية (${meterRate})` : "سعر العربية"}
                                  className="w-40 bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {isManager && (
                    <>
                      <div>
                        <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">يظهر في مستخلص</label>
                        <select
                          value={extractSheet}
                          onChange={(e) => setExtractSheet(e.target.value)}
                          className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                        >
                          <option value="">تلقائي (عربيات المياه ← التوريدات، والباقي ← المعدات)</option>
                          <option value="equipment">مستخلص المعدات</option>
                          <option value="supplies">مستخلص التوريدات</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">وحدة العرض في المستخلص</label>
                        <select
                          value={extractUnit}
                          onChange={(e) => setExtractUnit(e.target.value)}
                          className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                        >
                          <option value="">تلقائي (بالساعة أو بالنقلة حسب التسعير)</option>
                          <option value="الساعة">الساعة</option>
                          <option value="النقلة">النقلة</option>
                          <option value="م³">م³</option>
                        </select>
                        <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">
                          ده بيغيّر الاسم اللي بيظهر بس. الكمية بتفضل زي ما هي مسجّلة (ساعات أو نقلات). ولو عاوز أكتر من معدة على سطر واحد في المستخلص، اكتب لهم نفس «اسم البند في المستخلص».
                        </p>
                      </div>
                    </>
                  )}

                  {isManager && !(pricingType === "per_meter" && isWater) && (
                    editingItem ? (
                      <EquipmentPricesTable key={editingItem.id} equipment={editingItem} />
                    ) : (
                      <p className="text-xs text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5">
                        بعد ما تحفظ المعدة هتقدر تضيف لها أسعار حسب الموقع وطريقة الحساب (باليومية / بالمتر) من تعديل المعدة.
                      </p>
                    )
                  )}

                  {pricingType === "hourly" && !isManager && (
                    <p className="text-xs text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5">
                      السعر يحدده مدير النظام. المعدة ستُضاف بدون سعر مبدئيًا.
                    </p>
                  )}

                  {pricingType === "per_meter" && !isManager && (
                    <p className="text-xs text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5">
                      اختار نوع العربية (مياه ولا لأ)، وسعر المتر يحدده مدير النظام. العربية ستُضاف بدون سعر مبدئيًا وهيتم تنبيهه.
                    </p>
                  )}
                </>
              )}

              {activeTab !== "equipment" && activeTab !== "supply_items" && activeTab !== "sites" && activeTab !== "haul_routes" && (
                <>
                  <div>
                    <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                      رقم الهاتف
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                      العنوان
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </>
              )}

              {activeTab === "clients" && isManager && (
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                    الموقع
                  </label>
                  <select
                    value={siteId}
                    onChange={(e) => setSiteId(e.target.value)}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                  >
                    <option value="">بدون موقع (يبان لمدير النظام بس)</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <p className="text-xs text-[var(--muted)] mt-1.5">
                    مسؤولي التشغيل بتوع الموقع ده هما بس اللي يشوفوا العميل ده.
                  </p>
                </div>
              )}

              {activeTab === "clients" && !isManager && !editingItem && (
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                    الموقع
                  </label>
                  {mySiteIds.length > 1 ? (
                    <>
                      <select
                        value={siteId}
                        onChange={(e) => setSiteId(e.target.value)}
                        className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                      >
                        {mySiteIds.map((id) => (
                          <option key={id} value={id}>
                            {sites.find((s) => String(s.id) === String(id))?.name || id}
                          </option>
                        ))}
                      </select>
                      <p className="text-xs text-[var(--muted)] mt-1.5">
                        العميل هيتسجل في الموقع اللي تختاره، من المواقع اللي بتشوفها.
                      </p>
                    </>
                  ) : currentUser?.site_id ? (
                    <p className="text-sm bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5">
                      هيتربط أوتوماتيك بموقعك: <b>{sites.find((s) => s.id === currentUser.site_id)?.name || "..."}</b>
                    </p>
                  ) : (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2.5">
                      لسه محددلكش موقع - كلّم مدير النظام يحدده، وإلا العميل هيتسجل من غير موقع.
                    </p>
                  )}
                </div>
              )}

              {activeTab === "suppliers" && isManager && (
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                    الرصيد السابق (قبل بدء التسجيل في النظام)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    placeholder="0"
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                  />
                  <p className="text-xs text-[var(--muted)] mt-1.5">
                    مبلغ موجب = مستحق للمورد. مبلغ سالب = المورد مديون للشركة.
                  </p>
                </div>
              )}

              {activeTab === "suppliers" && isManager && (
                <label className="flex items-center gap-2 text-sm text-[var(--text-dark)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={taxExempt}
                    onChange={(e) => setTaxExempt(e.target.checked)}
                  />
                  معفى من ضريبة الخصم — العمليات الجديدة على هذا المورد هتتحسب من غير ضريبة
                </label>
              )}

              {activeTab !== "supply_items" && activeTab !== "sites" && activeTab !== "haul_routes" && (
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                    ملاحظات
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}

              <div>
                <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                  الحالة
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                >
                  <option value="نشط">نشط</option>
                  <option value="غير نشط">غير نشط</option>
                </select>
              </div>

              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors disabled:bg-[var(--muted)]"
                >
                  {submitting ? "جارٍ التحقق..." : "حفظ"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    resetForm();
                  }}
                  className="px-5 py-2.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)] font-semibold text-sm hover:bg-[var(--border)] transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => resetForm()}
                  className="px-5 py-2.5 rounded-md bg-transparent border border-[var(--border)] text-[var(--muted)] font-semibold text-sm hover:border-[var(--accent)] hover:text-[var(--text-dark)] transition-colors"
                >
                  مسح البيانات
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 print:hidden">
            <div className="border border-[var(--border)] rounded-xl px-4 py-3 bg-[var(--surface)]">
              <div className="text-xs text-[var(--muted)] font-semibold">إجمالي {currentTabLabel}</div>
              <div className="text-xl font-bold text-[var(--text-dark)] mt-1">{items.filter((i) => i.status !== "محذوف").length}</div>
            </div>
            <div className="border border-[var(--border)] rounded-xl px-4 py-3 bg-[var(--surface)]">
              <div className="text-xs text-[var(--muted)] font-semibold">نشط</div>
              <div className="text-xl font-bold text-green-700 mt-1">{items.filter((i) => i.status === "نشط").length}</div>
            </div>
            <div className="border border-[var(--border)] rounded-xl px-4 py-3 bg-[var(--surface)]">
              <div className="text-xs text-[var(--muted)] font-semibold">غير نشط</div>
              <div className="text-xl font-bold text-[var(--muted)] mt-1">{items.filter((i) => i.status === "غير نشط").length}</div>
            </div>
            {activeTab === "equipment" ? (
              <div className="border border-[var(--border)] rounded-xl px-4 py-3 bg-[var(--surface)]">
                <div className="text-xs text-[var(--muted)] font-semibold">ليها أسعار موردين خاصة</div>
                <div className="text-xl font-bold text-[var(--accent-text)] mt-1">{Object.keys(rateCounts).length}</div>
              </div>
            ) : (
              <div className="border border-[var(--border)] rounded-xl px-4 py-3 bg-[var(--surface)]">
                <div className="text-xs text-[var(--muted)] font-semibold">محذوف</div>
                <div className="text-xl font-bold text-red-600 mt-1">{items.filter((i) => i.status === "محذوف").length}</div>
              </div>
            )}
          </div>

          <div className="mb-4 flex items-center gap-3 flex-wrap">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`ابحث في ${currentTabLabel}...`}
              className="w-full max-w-sm bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
            />
            <div className="flex gap-1.5 print:hidden">
              {[
                { key: "all", label: "الكل" },
                { key: "نشط", label: "نشط" },
                { key: "غير نشط", label: "غير نشط" },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setStatusFilter(f.key)}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold border transition-colors ${
                    statusFilter === f.key
                      ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                      : "bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:border-[var(--accent)]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-[var(--muted)] print:hidden">
              {filteredItems.length} عنصر
            </span>
            {isManager && (
              <label className="flex items-center gap-1.5 text-xs text-[var(--muted)] cursor-pointer select-none">
                <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} />
                إظهار المحذوف
              </label>
            )}
          </div>

          <div className="print-area overflow-x-auto rounded-md border border-[var(--border)]">
            <table className="w-full text-sm border-collapse border border-[var(--border)]">
              <thead>
                <tr className="text-[var(--muted)] text-xs">
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">#</th>
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الكود</th>
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">
                    {activeTab === "equipment"
                      ? "النوع"
                      : activeTab === "supply_items"
                        ? "اسم البند"
                        : "الاسم"}
                  </th>
                  {activeTab === "clients" && isManager && (
                    <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الموقع</th>
                  )}
                  {activeTab === "haul_routes" && isManager && (
                    <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">سعر المتر</th>
                  )}
                  {activeTab === "equipment" && (
                    <>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">طريقة الحساب</th>
                      {isManager && (
                        <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">السعر العام</th>
                      )}
                      {isManager && (
                        <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)] print:hidden">أسعار الموردين</th>
                      )}
                    </>
                  )}
                  {activeTab !== "equipment" && activeTab !== "supply_items" && activeTab !== "sites" && activeTab !== "haul_routes" && (
                    <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الهاتف</th>
                  )}
                  {activeTab === "suppliers" && isManager && (
                    <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الرصيد السابق</th>
                  )}
                  {activeTab === "suppliers" && isManager && (
                    <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الضريبة</th>
                  )}
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الحالة</th>
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]"></th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">
                      جارٍ التحميل...
                    </td>
                  </tr>
                )}
                {!loading && filteredItems.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">
                      {items.length === 0 ? "لا توجد بيانات" : "لا توجد نتائج مطابقة للبحث"}
                    </td>
                  </tr>
                )}
                {!loading &&
                  filteredItems.map((item, idx) => (
                    <tr key={item.id} className={idx % 2 === 0 ? "bg-transparent" : "bg-[var(--bg-light)]/60"}>
                      <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{idx + 1}</td>
                      <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{item.code}</td>
                      <td className="px-4 py-3 text-[var(--text-dark)] font-medium border border-[var(--border)] text-center">
                        {item.name || item.type}
                        {(activeTab === "equipment" || activeTab === "supply_items") && item.extract_sheet && (
                          <span className="block text-[13px] font-semibold text-[var(--accent-text)] mt-0.5">
                            {item.extract_sheet === "supplies" ? "في مستخلص التوريدات" : "في مستخلص المعدات"}
                          </span>
                        )}
                        {activeTab === "supply_items" && item.extract_qty === "trips" && (
                          <span className="block text-[13px] font-semibold text-[var(--accent-text)] mt-0.5">بعدد النقلات</span>
                        )}
                      </td>
                      {activeTab === "clients" && isManager && (
                        <td className="px-4 py-3 border border-[var(--border)] text-center">
                          {item.site_id ? (
                            <span className="text-xs px-2.5 py-1 rounded-full border bg-[var(--accent)]/15 text-[var(--accent-text)] border-[var(--accent)]/40">
                              {sites.find((s) => s.id === item.site_id)?.name || item.site_id}
                            </span>
                          ) : (
                            <span className="text-xs text-[var(--muted)]">بدون موقع</span>
                          )}
                        </td>
                      )}
                      {activeTab === "haul_routes" && isManager && (
                        <td className="px-4 py-3 border border-[var(--border)] text-center">
                          {item.rate ? (
                            <span className="text-[var(--text-dark)] font-semibold">{item.rate} ج/م³</span>
                          ) : (
                            <span className="text-xs px-2 py-1 rounded-full bg-red-50 text-red-600 border border-red-200 font-semibold">بدون سعر</span>
                          )}
                        </td>
                      )}
                      {activeTab === "equipment" && (
                        <>
                          <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">
                            {item.pricing_type === "per_meter" ? (item.category === "مياه" ? "بالمتر — مياه" : "بالمتر (عربية)") : "بالساعة (لودر)"}
                          </td>
                          {isManager && (
                            <td className="px-4 py-3 border border-[var(--border)] text-center">
                              {item.pricing_type === "per_meter" ? (
                                item.meter_rate ? (
                                  <span className="text-[var(--text-dark)]">{item.meter_rate} ج/م³</span>
                                ) : (
                                  <span className="text-xs px-2 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                                    سعر عام
                                  </span>
                                )
                              ) : item.hourly_rate ? (
                                <span className="text-[var(--text-dark)]">{fmtRate(item.hourly_rate)} ج/ساعة</span>
                              ) : (
                                <span className="text-xs px-2 py-1 rounded-full bg-red-50 text-red-600 border border-red-200 font-semibold">
                                  بدون سعر
                                </span>
                              )}
                            </td>
                          )}
                        </>
                      )}
                      {activeTab === "equipment" && isManager && (
                        <td className="px-4 py-3 border border-[var(--border)] text-center print:hidden">
                          {rateCounts[item.id] ? (
                            <span className="text-xs px-2.5 py-1 rounded-full border bg-[var(--accent)]/15 text-[var(--accent-text)] border-[var(--accent)]/40 font-semibold">
                              {rateCounts[item.id] === 1 ? "مورد واحد بسعر خاص" : `${rateCounts[item.id]} موردين بأسعار خاصة`}
                            </span>
                          ) : (
                            <span className="text-xs text-[var(--muted)]">السعر العام لكل الموردين</span>
                          )}
                        </td>
                      )}
                      {activeTab !== "equipment" && activeTab !== "supply_items" && activeTab !== "sites" && activeTab !== "haul_routes" && (
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">
                          {item.phone || "—"}
                        </td>
                      )}
                      {activeTab === "suppliers" && isManager && (
                        <td
                          className={`px-4 py-3 border border-[var(--border)] text-center font-semibold ${
                            item.opening_balance < 0 ? "text-red-600" : "text-[var(--text-dark)]"
                          }`}
                        >
                          {item.opening_balance ? Number(item.opening_balance).toLocaleString('en-US') : "—"}
                        </td>
                      )}
                      {activeTab === "suppliers" && isManager && (
                        <td className="px-4 py-3 border border-[var(--border)] text-center">
                          {item.tax_exempt ? (
                            <span className="text-xs px-2 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                              معفى
                            </span>
                          ) : (
                            <span className="text-xs text-[var(--muted)]">عادي</span>
                          )}
                        </td>
                      )}
                      <td className="px-4 py-3 border border-[var(--border)] text-center">
                        <span
                          className={`text-xs px-2.5 py-1 rounded-full border ${
                            item.status === "نشط"
                              ? "bg-green-50 text-green-700 border-green-200"
                              : item.status === "محذوف"
                                ? "bg-red-50 text-red-700 border-red-200"
                                : "bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]"
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 border border-[var(--border)] text-center">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          {isManager && activeTab === "haul_routes" && item.status === "نشط" && (
                            <button
                              onClick={() => setRoutePriceTarget(item)}
                              className="text-xs px-2.5 py-1.5 rounded-md border border-[var(--border)] text-[var(--accent-text)] font-semibold hover:border-[var(--accent)] transition-colors whitespace-nowrap"
                            >
                              تغيير سعر
                            </button>
                          )}
                          {isManager && activeTab === "equipment" && item.status === "نشط" && (
                            <button
                              onClick={() => setPriceTarget(item)}
                              className="text-xs px-2.5 py-1.5 rounded-md border border-[var(--border)] text-[var(--accent-text)] font-semibold hover:border-[var(--accent)] transition-colors whitespace-nowrap"
                            >
                              تغيير سعر
                            </button>
                          )}
                          {isManager && activeTab === "equipment" && item.status === "نشط" && (
                            <button
                              onClick={() => setRatesTarget(item)}
                              title="نفس المعدة بسعر مختلف لكل مورد"
                              className="text-xs px-2.5 py-1.5 rounded-md border border-[var(--border)] text-[var(--text-dark)] font-semibold hover:border-[var(--accent)] transition-colors whitespace-nowrap"
                            >
                              أسعار الموردين
                            </button>
                          )}

                          {isManager && (
                            <button
                              onClick={() => openEdit(item)}
                              className="text-xs px-2.5 py-1.5 rounded-md border border-[var(--border)] text-[var(--link)] font-semibold hover:border-[var(--accent)] transition-colors whitespace-nowrap"
                            >
                              تعديل
                            </button>
                          )}
                          {isManager && item.status === "نشط" && (
                            <>
                              <button
                                onClick={() => handleQuickDeactivate(item)}
                                className="text-xs px-2.5 py-1.5 rounded-md border border-[var(--border)] text-[var(--muted)] font-semibold hover:border-[var(--accent)] transition-colors whitespace-nowrap"
                              >
                                غير نشط
                              </button>
                              <button
                                onClick={() => handleDelete(item)}
                                className="text-xs px-2.5 py-1.5 rounded-md border border-red-200 text-red-600 font-semibold hover:border-red-400 transition-colors whitespace-nowrap"
                              >
                                حذف
                              </button>
                            </>
                          )}
                          {isManager && item.status === "غير نشط" && (
                            <>
                              <button
                                onClick={() => handleRestore(item)}
                                className="text-xs px-2.5 py-1.5 rounded-md border border-green-200 text-green-700 font-semibold hover:border-green-400 transition-colors whitespace-nowrap"
                              >
                                تفعيل
                              </button>
                              <button
                                onClick={() => handleDelete(item)}
                                className="text-xs px-2.5 py-1.5 rounded-md border border-red-200 text-red-600 font-semibold hover:border-red-400 transition-colors whitespace-nowrap"
                              >
                                حذف
                              </button>
                            </>
                          )}
                          {isManager && item.status === "محذوف" && (
                            <button
                              onClick={() => handleRestore(item)}
                              className="text-xs px-2.5 py-1.5 rounded-md border border-green-200 text-green-700 font-semibold hover:border-green-400 transition-colors whitespace-nowrap"
                            >
                              استرجاع
                            </button>
                          )}
                          {isManager && currentUser.is_owner && item.status === "محذوف" && ["suppliers", "clients", "equipment", "supply_items"].includes(activeTab) && (
                            <button
                              onClick={() => setPurgeTarget(item)}
                              className="text-xs px-2.5 py-1.5 rounded-md border border-red-300 text-red-700 font-bold hover:border-red-500 transition-colors whitespace-nowrap"
                            >
                              حذف نهائي
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {routePriceTarget && (
        <RoutePriceChangeModal
          route={routePriceTarget}
          onClose={() => setRoutePriceTarget(null)}
          onDone={loadItems}
        />
      )}

      {purgeTarget && (
        <PurgeConfirm title={`حذف نهائي: ${purgeTarget.name || purgeTarget.type || ""}`} busy={purging} onConfirm={handlePurge} onClose={() => setPurgeTarget(null)}>
          <p>هيتمسح من السيستم تمامًا، كأنه عمره ما اتسجّل (مع أسعاره وإعداداته وسجل تعديلاته).</p>
          <p>لو عليه أي عمليات أو توريدات (حتى المحذوفة)، السيستم هيرفض ويقولك كام واحدة — احذفها نهائيًا الأول.</p>
        </PurgeConfirm>
      )}

      {ratesTarget && (
        <SupplierRatesModal
          equipment={ratesTarget}
          onClose={() => {
            setRatesTarget(null);
            loadRateCounts();
          }}
        />
      )}

      {priceTarget && (
        <PriceChangeModal
          equipment={priceTarget}
          onClose={() => setPriceTarget(null)}
          onDone={loadItems}
        />
      )}
    </div>
  );
}