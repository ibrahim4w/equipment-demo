import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabaseClient";
import { useToast } from "../common/Toast";
import { fmtNum } from "../../utils/balances";
import { localDate } from "../../utils/dates";
import { parseRate } from "../../utils/rates";
import { fetchAll } from "../../utils/fetchAll";
import { resetBasisInfo } from "../../utils/equipmentBases";

/**
 * تغيير سعر معدة بأثر رجعي — للودرات (بالساعة) والعربيات (بالمتر).
 * العمليات من تاريخ السريان لحد النهاردة بتتعدّل نفسها بالسعر الجديد (القيمة والضريبة والصافي بيتحسبوا تلقائي)،
 * فأي فترة قديمة تتفتح بتطلع بالسعر الجديد.
 * للمعدة اللي ليها أسعار إضافية (حسب الموقع أو طريقة حساب تانية): بتختار طريقة الحساب (باليومية / بالمتر) والموقع،
 * والتغيير بيتطبّق على السعر ده بالذات وعلى العمليات اللي اتحسبت بيه. المعدة العادية النافذة بتفضل زي ما هي.
 */
function PriceChangeModalInner({ equipment, onClose, onDone }) {
  const showToast = useToast();

  const isMeter = equipment.pricing_type === "per_meter";
  // السعر على الوجهة دلوقتي (RoutePriceChangeModal)؛ عربية الوجهات ماتوصلش لهنا من الشاشة.
  const isRouteEquipment = false;

  const [newRate, setNewRate] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(localDate());
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState(null);
  const [calcLoading, setCalcLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [globalMeterPrice, setGlobalMeterPrice] = useState(0);
  // أسعار المعدة الإضافية (لو ليها): طريقة الحساب والموقع اللي هنغيّر سعرهم
  const [lines, setLines] = useState([]);
  const [sites, setSites] = useState([]);
  const [basis, setBasis] = useState(isMeter ? "meter" : "hour");
  const [siteId, setSiteId] = useState("");

  // لعربيات الوجهات: كل الوجهات المتاحة للعربية دي (الافتراضية + أي وجهات إضافية
  // اتسجل ليها سعر قبل كده)، والوجهة المختارة دلوقتي نغيّر سعرها
  const [equipRoutes, setEquipRoutes] = useState([]); // [{id, name, rate, isDefault}]
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [allRoutes, setAllRoutes] = useState([]); // كل الوجهات الموجودة في النظام (لإضافة وجهة جديدة)
  const [addingRoute, setAddingRoute] = useState(false);
  const [newRouteId, setNewRouteId] = useState("");
  const [newRouteRate, setNewRouteRate] = useState("");
  const [savingNewRoute, setSavingNewRoute] = useState(false);

  async function loadEquipRoutes() {
    if (!isRouteEquipment) return;
    const [{ data: defRoute }, { data: extraRates }] = await Promise.all([
      supabase.from("haul_routes").select("id, name").eq("id", equipment.default_haul_route_id).single(),
      supabase.from("equipment_route_rates").select("route_id, rate, haul_routes ( name )").eq("equipment_id", equipment.id),
    ]);
    const rows = [
      { id: equipment.default_haul_route_id, name: defRoute?.name || "—", rate: equipment.meter_rate, isDefault: true },
      ...((extraRates || []).map((r) => ({ id: r.route_id, name: r.haul_routes?.name || "—", rate: r.rate, isDefault: false }))),
    ];
    setEquipRoutes(rows);
  }

  useEffect(() => {
    loadEquipRoutes();
    if (isRouteEquipment) {
      supabase.from("haul_routes").select("id, name").eq("status", "نشط").order("name").then(({ data }) => setAllRoutes(data || []));
    }
  }, []);

  // للعربيات اللي ملهاش سعر خاص: بنجيب السعر العام من الإعدادات كخط أساس
  useEffect(() => {
    if (isMeter) {
      supabase
        .from("settings")
        .select("value")
        .eq("key", "meter_price")
        .single()
        .then(({ data }) => setGlobalMeterPrice(Number(data?.value || 0)));
    }
  }, [isMeter]);

  useEffect(() => {
    supabase
      .from("equipment_price_lines")
      .select("id, site_id, basis, price, effective_from")
      .eq("equipment_id", equipment.id)
      .then(({ data }) => setLines(data || []));
    supabase
      .from("sites")
      .select("id, name")
      .eq("status", "نشط")
      .order("id")
      .then(({ data }) => setSites(data || []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipment.id]);

  useEffect(() => {
    setPreview(null);
  }, [selectedRouteId, basis, siteId]);

  const currentRoute = equipRoutes.find((r) => r.id === selectedRouteId);
  const oldRate = Number(
    isRouteEquipment
      ? currentRoute?.rate ?? 0
      : (isMeter ? equipment.meter_rate ?? globalMeterPrice : equipment.hourly_rate) || 0
  );
  const today = localDate();

  // طريقة الحساب والموقع: بيظهروا بس للمعدة اللي ليها أسعار إضافية
  const primaryBasis = isMeter ? "meter" : "hour";
  const altBasis = isMeter ? "day" : "meter";
  const hasLines = lines.length > 0;
  const hasAlt = lines.some((l) => l.basis === altBasis);
  const basisOptions = hasAlt ? [primaryBasis, altBasis] : [primaryBasis];
  const BASIS_NAME = { hour: "باليومية", day: "باليومية", meter: "بالمتر" };
  const useNewMode = hasLines && (basis !== primaryBasis || siteId !== "");
  const meterShape = useNewMode ? basis === "meter" : isMeter;
  const unitLabel = meterShape ? "ج/م³" : "ج/ساعة";
  const qtyField = meterShape ? "الأمتار (م³)" : "الساعات";
  const scopeLine = lines
    .filter((l) => l.basis === basis && (siteId === "" ? l.site_id == null : String(l.site_id) === siteId) && l.effective_from <= today)
    .sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1))[0];
  const scopePrice = scopeLine ? Number(scopeLine.price) : siteId === "" && basis === primaryBasis ? oldRate : 0;
  const shownRate = useNewMode ? scopePrice : oldRate;
  const routesNotYetAdded = allRoutes.filter((r) => !equipRoutes.some((er) => er.id === r.id));

  async function addNewRoutePrice() {
    if (!newRouteId || newRouteRate === "") {
      showToast("اختار الوجهة واكتب السعر", "error");
      return;
    }
    setSavingNewRoute(true);
    try {
      const { error } = await supabase.rpc("add_equipment_route_rate", {
        p_equipment_id: equipment.id,
        p_route_id: Number(newRouteId),
        p_rate: Number(newRouteRate),
      });
      if (error) throw error;
      showToast("اتضافت الوجهة بسعرها", "success");
      setNewRouteId("");
      setNewRouteRate("");
      setAddingRoute(false);
      await loadEquipRoutes();
    } catch (e) {
      showToast("حدث خطأ: " + e.message, "error");
    } finally {
      setSavingNewRoute(false);
    }
  }

  async function calcPreview() {
    if (!newRate) {
      showToast("اكتب السعر الجديد الأول", "error");
      return;
    }
    setCalcLoading(true);
    try {
      const rate = parseRate(newRate);
      if (!Number.isFinite(rate) || rate < 0) {
        showToast("اكتب السعر صح (رقم عادي أو قسمة زي 6100/7)", "error");
        return;
      }

      // سعر طريقة حساب تانية أو موقع معين: المعاينة من القاعدة (نفس اختيار العمليات اللي هيتعدّل عليها التنفيذ)
      if (useNewMode) {
        const { data, error } = await supabase.rpc("preview_equipment_price_change", {
          p_equipment_id: equipment.id,
          p_basis: basis,
          p_site_id: siteId ? Number(siteId) : null,
          p_effective_from: effectiveFrom,
          p_as_of_date: today,
          p_new_rate: rate,
        });
        if (error) throw error;
        const rows = (data || []).map((r) => ({
          id: r.supplier_id,
          name: r.supplier_name || "—",
          count: Number(r.op_count || 0),
          qty: Number(r.qty || 0),
          amount: Number(r.amount || 0),
        }));
        const total = rows.reduce((a, r) => a + r.count, 0);
        setPreview({
          supplierRows: rows,
          affectedCount: total,
          affectedIds: new Array(total).fill(0),
          totalQty: rows.reduce((a, r) => a + r.qty, 0),
        });
        return;
      }

      // fetchAll: لو العمليات المتأثرة أكتر من 1000 لازم نجيبها كلها، وإلا فرق السعر يتحسب ناقص
      const buildQuery = () => {
        let q = supabase
          .from("operations")
          .select(
            `
            id, operation_date, hours, total_meters,
            hourly_rate_used, meter_price_used,
            supplier_id, suppliers ( name )
            `
          )
          .eq("equipment_id", equipment.id)
          .eq("is_active", true)
          .gte("operation_date", effectiveFrom)
          .lte("operation_date", today)
          .order("operation_date")
          .order("id");

        if (isRouteEquipment) {
          q = q.eq("haul_route_id", selectedRouteId);
        }

        if (isMeter) {
          q = q.eq("operation_type", "تشغيل").not("trip_count", "is", null);
        } else {
          q = q.eq("operation_type", "تشغيل").not("hours", "is", null);
        }
        return q;
      };

      const ops = await fetchAll(buildQuery);

      const supplierMap = new Map();
      const affectedIds = [];

      for (const op of ops || []) {
        // العمليات بالمتر: الكمية = إجمالي الأمتار (نقلات × تكعيب)، زي قيمة العملية نفسها
        const qty = isMeter ? Number(op.total_meters || 0) : Number(op.hours || 0);
        if (qty <= 0 || !op.supplier_id) continue;

        const opOldRate = Number(
          (isMeter ? op.meter_price_used : op.hourly_rate_used) ?? oldRate
        );
        const diff = rate - opOldRate;
        if (diff === 0) continue;

        affectedIds.push(op.id);
        const cur = supplierMap.get(op.supplier_id) || {
          name: op.suppliers?.name || "—",
          qty: 0,
          amount: 0,
        };
        cur.qty += qty;
        cur.amount += qty * diff;
        supplierMap.set(op.supplier_id, cur);
      }

      setPreview({
        supplierRows: [...supplierMap.entries()].map(([id, v]) => ({ id, ...v })),
        affectedCount: affectedIds.length,
        affectedIds,
        totalQty: [...supplierMap.values()].reduce((a, r) => a + r.qty, 0),
      });
    } catch (e) {
      showToast("خطأ في الحساب: " + e.message, "error");
    } finally {
      setCalcLoading(false);
    }
  }

  async function applyChange() {
    if (!preview || preview.affectedIds.length === 0) return;
    setSaving(true);
    try {
      const rate = parseRate(newRate);

      // استدعاء واحد لدالة apply_equipment_price_change في قاعدة البيانات بتنفّذ كل الخطوات
      // (تسجيل السعر الجديد + تحديث المعدة + تعديل سعر العمليات المتأثرة
      // كمتأثرة) جوه transaction واحدة - إما تتم كلها مع بعض أو محدش منها.
      const { data, error } = await supabase.rpc("apply_equipment_price_change", {
        p_equipment_id: equipment.id,
        p_new_rate: rate,
        p_effective_from: effectiveFrom,
        p_as_of_date: today,
        p_note: note || null,
        p_route_id: isRouteEquipment ? selectedRouteId : null,
        p_basis: useNewMode ? basis : null,
        p_site_id: useNewMode && siteId ? Number(siteId) : null,
      });

      if (error) throw error;

      const r = (data && data[0]) || {};
      showToast(
        (r.supplier_count || 0) > 0
          ? `تم تطبيق السعر الجديد وتعديل ${r.affected_count || 0} عملية (${r.supplier_count} مورد)`
          : "تم تغيير السعر - مفيش عمليات قديمة محتاجة تعديل",
        "success"
      );
      resetBasisInfo();
      onDone?.();
      onClose?.();
    } catch (e) {
      showToast("حدث خطأ: " + e.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[var(--surface)] rounded-2xl shadow-xl">
        <div
          className="h-1.5 w-full rounded-t-2xl"
          style={{
            background:
              "repeating-linear-gradient(-45deg, var(--accent), var(--accent) 12px, var(--surface) 12px, var(--surface) 24px)",
          }}
        ></div>

        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="masaha-original-title text-lg font-bold text-[var(--text-dark)]">تغيير سعر المعدة</h2>
              <p className="text-[var(--muted)] text-sm mt-1">
                {equipment.type} (كود {equipment.code}){isRouteEquipment && currentRoute ? ` — وجهة: ${currentRoute.name}` : ""} — السعر الحالي:{" "}
                <span className="font-bold text-[var(--text-dark)]">
                  {shownRate > 0 ? `${fmtNum(shownRate)} ${unitLabel}` : "—"}
                </span>
                {useNewMode && (
                  <span className="text-xs">
                    {" "}
                    ({BASIS_NAME[basis]} — {siteId ? sites.find((x) => String(x.id) === siteId)?.name || "موقع" : "كل المواقع"})
                  </span>
                )}
              </p>
            </div>
            <button onClick={onClose} className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none">
              ✕
            </button>
          </div>

          {isRouteEquipment && (
            <div className="p-4 bg-[var(--bg-light)] border border-[var(--border)] rounded-md space-y-3">
              <label className="block">
                <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                  الوجهة اللي هتغيّر سعرها
                </span>
                <select
                  value={selectedRouteId || ""}
                  onChange={(e) => setSelectedRouteId(Number(e.target.value))}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                >
                  {equipRoutes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} {r.isDefault ? "(الافتراضية)" : ""} — {fmtNum(r.rate)} {unitLabel}
                    </option>
                  ))}
                </select>
              </label>

              {!addingRoute ? (
                <button
                  onClick={() => setAddingRoute(true)}
                  className="text-xs text-[var(--link)] hover:underline font-semibold"
                >
                  + ضيف وجهة جديدة لنفس العربية بسعر مختلف
                </button>
              ) : (
                <div className="space-y-2 border-t border-[var(--border)] pt-3">
                  <select
                    value={newRouteId}
                    onChange={(e) => setNewRouteId(e.target.value)}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                  >
                    <option value="">اختار الوجهة الجديدة...</option>
                    {routesNotYetAdded.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    value={newRouteRate}
                    onChange={(e) => setNewRouteRate(e.target.value)}
                    placeholder={`السعر لهذه الوجهة (${unitLabel})`}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={addNewRoutePrice}
                      disabled={savingNewRoute}
                      className="flex-1 py-2 rounded-md bg-[var(--primary)] text-white text-xs font-bold disabled:bg-[var(--muted)]"
                    >
                      {savingNewRoute ? "جارٍ الإضافة..." : "إضافة"}
                    </button>
                    <button
                      onClick={() => { setAddingRoute(false); setNewRouteId(""); setNewRouteRate(""); }}
                      className="flex-1 py-2 rounded-md border border-[var(--border)] text-xs font-bold"
                    >
                      إلغاء
                    </button>
                  </div>
                  <p className="text-[12px] text-[var(--muted)]">
                    ده سعر جديد من الصفر (مفيش عمليات قديمة عليه لسه)، مش تصحيح بأثر رجعي.
                  </p>
                </div>
              )}
            </div>
          )}

          {hasLines && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-[var(--bg-light)] border border-[var(--border)] rounded-md">
              {basisOptions.length > 1 && (
                <label className="block">
                  <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">طريقة الحساب</span>
                  <select
                    value={basis}
                    onChange={(e) => setBasis(e.target.value)}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                  >
                    {basisOptions.map((b) => (
                      <option key={b} value={b}>
                        {BASIS_NAME[b]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block">
                <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">الموقع</span>
                <select
                  value={siteId}
                  onChange={(e) => setSiteId(e.target.value)}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                >
                  <option value="">كل المواقع</option>
                  {sites.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-[var(--muted)] sm:col-span-2">
                المعدة دي ليها أسعار حسب الموقع / طريقة الحساب. اختار السعر اللي عايز تغيّره: «كل المواقع» بيغيّر العمليات اللي اتحسبت بالسعر العام بس،
                واختيار موقع بيغيّر عمليات المستخدمين المربوطين بالموقع ده.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-[var(--bg-light)] border border-[var(--border)] rounded-md">
            <label className="block">
              <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">السعر الجديد *</span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="871.43 أو 6100/7"
                value={newRate}
                onChange={(e) => setNewRate(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              />
            </label>
            <label className="block">
              <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">يسري من تاريخ</span>
              <input
                type="date"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              />
            </label>
            <label className="block">
              <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">ملاحظة</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="سبب التغيير..."
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              />
            </label>
          </div>

          <p className="text-xs text-[var(--muted)]">
            العمليات المسجلة من تاريخ السريان لحد النهاردة هتتعدّل وتاخد السعر الجديد (في السجل وفي أي فترة قديمة تفتحها)،
            والفرق بيظهر في رصيد المورد تلقائي. العمليات الجديدة بعد كده بتاخد السعر الجديد.
          </p>

          <button
            onClick={calcPreview}
            disabled={calcLoading}
            className="w-full py-2.5 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors disabled:bg-[var(--muted)]"
          >
            {calcLoading ? "جارٍ الحساب..." : "احسب فرق الأسعار"}
          </button>

          {preview && (
            <div className="space-y-4 border border-[var(--border)] rounded-md p-4">
              <p className="text-sm text-[var(--text-dark)]">
                عمليات اتسجلت بسعر مختلف: <span className="font-bold">{preview.affectedCount}</span> عملية — إجمالي{" "}
                {qtyField}: <span className="font-bold">{fmtNum(preview.totalQty)}</span>
              </p>

              <div>
                <h3 className="mb-2 text-sm font-bold text-[var(--text-dark)]">الفرق المستحق لكل مورد</h3>
                {preview.supplierRows.length === 0 ? (
                  <p className="bg-[var(--bg-light)] border border-[var(--border)] rounded-md px-3 py-2 text-xs text-[var(--muted)]">
                    مفيش فروق على الموردين
                  </p>
                ) : (
                  <table className="w-full text-xs border-collapse border border-[var(--border)]">
                    <thead>
                      <tr className="text-[var(--muted)]">
                        <th className="px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)]">المورد</th>
                        <th className="px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)]">{qtyField}</th>
                        <th className="px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)]">قيمة الفرق</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.supplierRows.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2 text-[var(--text-dark)] font-medium border border-[var(--border)] text-center">
                            {r.name}
                          </td>
                          <td className="px-3 py-2 text-[var(--muted)] border border-[var(--border)] text-center">
                            {fmtNum(r.qty)}
                          </td>
                          <td
                            className={`px-3 py-2 font-bold border border-[var(--border)] text-center ${
                              r.amount >= 0 ? "text-green-600" : "text-red-600"
                            }`}
                          >
                            {fmtNum(r.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <button
                onClick={applyChange}
                disabled={saving || preview.affectedIds.length === 0}
                className="w-full py-2.5 rounded-md bg-green-600 text-white font-bold text-sm hover:bg-green-700 transition-colors disabled:bg-[var(--muted)]"
              >
                {saving
                  ? "جارٍ التطبيق..."
                  : preview.affectedIds.length === 0
                    ? "مفيش عمليات محتاجة تعديل"
                    : `تأكيد وتعديل سعر ${preview.affectedCount} عملية`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * معدة لسه ملهاش سعر (زي معدة ضافها مستخدم): الشاشة بتفتح على «تحديد السعر» — سعر واحد وخلاص.
 * مفيش تاريخ سريان ولا فروق أسعار، لأن مفيش عمليات قديمة اتحسبت بسعر غلط.
 */
function FirstPriceModal({ equipment, onClose, onDone }) {
  const showToast = useToast();
  const isMeter = equipment.pricing_type === "per_meter";
  const unitLabel = isMeter ? "ج/م³" : "ج/ساعة";
  const [rate, setRate] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    const value = parseRate(rate);
    if (!(value > 0)) {
      showToast("اكتب السعر (أكبر من صفر — رقم عادي أو قسمة زي 6100/7)", "error");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from("equipment")
        .update({ [isMeter ? "meter_rate" : "hourly_rate"]: value })
        .eq("id", equipment.id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("الصلاحيات منعت التعديل");

      // تاريخ الأسعار — لو فشل مايوقفش حفظ السعر نفسه
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        await supabase.from("equipment_rates").insert({
          equipment_id: equipment.id,
          client_rate: value,
          supplier_rate: null,
          effective_from: localDate(),
          note: note.trim() || "تحديد السعر الأول",
          created_by: user?.id ?? null,
        });
      } catch {
        /* تاريخ الأسعار اختياري */
      }

      showToast("تم حفظ سعر المعدة", "success");
      onDone?.();
      onClose?.();
    } catch (e) {
      showToast("حدث خطأ: " + (e.message || e), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md bg-[var(--surface)] rounded-2xl shadow-xl">
        <div
          className="h-1.5 w-full rounded-t-2xl"
          style={{
            background:
              "repeating-linear-gradient(-45deg, var(--accent), var(--accent) 12px, var(--surface) 12px, var(--surface) 24px)",
          }}
        ></div>
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[var(--text-dark)]">تحديد سعر المعدة</h2>
              <p className="text-[var(--muted)] text-sm mt-1">
                {equipment.type} (كود {equipment.code}) — لسه ملهاش سعر
              </p>
            </div>
            <button onClick={onClose} className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none" aria-label="إغلاق">
              ✕
            </button>
          </div>

          <label className="block">
            <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">السعر ({unitLabel}) *</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="مثلاً: 871.43 أو سعر اليوم ÷ 7 زي 6100/7"
              autoFocus
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") save();
              }}
              className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2.5 text-base outline-none focus:border-[var(--accent)]"
            />
          </label>

          <label className="block">
            <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">ملاحظة (اختياري)</span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
          </label>

          <p className="text-xs text-[var(--muted)] leading-relaxed">
            ده أول سعر للمعدة، وهيتطبّق على العمليات الجديدة من دلوقتي. مفيش فروق أسعار بتتحسب. لو عايز تغيّر سعر معدة ليها سعر بأثر رجعي، استخدم «تغيير سعر» بعد كده.
          </p>

          <button
            onClick={save}
            disabled={saving}
            className="w-full min-h-[44px] rounded-md bg-[var(--primary)] text-white font-bold hover:bg-[var(--primary-hover)] disabled:opacity-60 transition-colors"
          >
            {saving ? "جارٍ الحفظ..." : "حفظ السعر"}
          </button>
        </div>
      </div>
    </div>
  );
}

// المعدة من غير سعر خاص بيها → «تحديد السعر». غير كده → «تغيير السعر» بأثر رجعي زي ما كان.
export default function PriceChangeModal(props) {
  const eq = props.equipment;
  const ownRate = Number(eq.pricing_type === "per_meter" ? eq.meter_rate : eq.hourly_rate);
  if (!(ownRate > 0) && !eq.default_haul_route_id) return <FirstPriceModal {...props} />;
  return <PriceChangeModalInner {...props} />;
}
