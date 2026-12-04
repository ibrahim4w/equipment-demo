import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabaseClient";
import { handleSessionExpired } from "../../utils/authErrors";
import SearchableSelect from "../common/SearchableSelect";
import NumberField from "../common/NumberField";
import CurrencyField from "../common/CurrencyField";
import { useToast } from "../common/Toast";
import Attachments from '../common/Attachments';
import MasahaSummary from '../Shell/MasahaSummary';
import { fmtDate } from '../../utils/dates';
import { scopeClientsQuery } from '../../utils/siteScope';

function mergeById(seedList, fetchedList) {
  const map = new Map();
  seedList.forEach((item) => map.set(String(item.value), item));
  fetchedList.forEach((item) => {
    const key = String(item.value);
    if (!map.has(key) || map.get(key).isPlaceholder) {
      map.set(key, item);
    }
  });
  return Array.from(map.values());
}

export default function OperationEdit({
  operation,
  currentUser,
  onClose,
  onSaved,
}) {
  const showToast = useToast();
  const isManager = currentUser.role === "manager";
  const canEdit = isManager || operation.created_by === currentUser.id;

  const [operationType] = useState(operation.operation_type);
  const [date, setDate] = useState(operation.operation_date || "");

  const [supplierId, setSupplierId] = useState(
    operation.supplier_id ? String(operation.supplier_id) : ""
  );
  const [clientId, setClientId] = useState(
    operation.client_id ? String(operation.client_id) : ""
  );
  const [equipmentId, setEquipmentId] = useState(
    operation.equipment_id ? String(operation.equipment_id) : ""
  );

  const [extraBases, setExtraBases] = useState({});
  const [hours, setHours] = useState(operation.hours ?? "");
  const [tripCount, setTripCount] = useState(operation.trip_count ?? "");
  const [cubicCapacityUsed, setCubicCapacityUsed] = useState(operation.cubic_capacity_used ?? "");
  const [fuelLiters, setFuelLiters] = useState(operation.fuel_liters ?? "");
  const [advanceAmount, setAdvanceAmount] = useState(operation.advance_amount ?? "");
  const [notes, setNotes] = useState(operation.notes || "");

  const [suppliers, setSuppliers] = useState(() => {
    if (!operation.supplier_id) return [];
    const label = operation.suppliers?.name
      ? `${operation.suppliers.name} (${operation.suppliers.code || ""})`
      : `مورد محدد (جاري التحميل...)`;
    return [{ value: String(operation.supplier_id), label, isPlaceholder: !operation.suppliers?.name }];
  });

  const [clients, setClients] = useState(() => {
    if (!operation.client_id) return [];
    const label = operation.clients?.name
      ? `${operation.clients.name} (${operation.clients.code || ""})`
      : `عميل محدد (جاري التحميل...)`;
    return [{ value: String(operation.client_id), label, isPlaceholder: !operation.clients?.name }];
  });

  const [equipment, setEquipment] = useState(() => {
    if (!operation.equipment_id) return [];
    const label = operation.equipment?.type
      ? `${operation.equipment.type} (${operation.equipment.code || ""})`
      : `معدة محددة (جاري التحميل...)`;
    return [
      {
        value: String(operation.equipment_id),
        label,
        rate: operation.hourly_rate_used,
        pricingType: operation.trip_count != null ? "per_meter" : "hourly",
        category: operation.equipment?.category || "",
        isPlaceholder: !operation.equipment?.type,
      },
    ];
  });

  const [haulRouteId, setHaulRouteId] = useState(operation.haul_route_id ? String(operation.haul_route_id) : "");
  const [equipRouteOptions, setEquipRouteOptions] = useState([]);

  const [loading, setLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    loadReferenceData();
  }, []);

  async function loadReferenceData() {
    const { data: sup } = await supabase
      .from("suppliers")
      .select("id, name, code")
      .eq("status", "نشط");

    setSuppliers((prev) =>
      mergeById(prev, (sup || []).map((s) => ({ value: String(s.id), label: `${s.name} (${s.code || ""})` })))
    );

    let cliQuery = supabase
      .from("clients")
      .select("id, name, code")
      .eq("status", "نشط");
    cliQuery = scopeClientsQuery(cliQuery, currentUser);
    const { data: cli } = await cliQuery;

    setClients((prev) =>
      mergeById(prev, (cli || []).map((c) => ({ value: String(c.id), label: `${c.name} (${c.code || ""})` })))
    );

    const { data: eq } = await supabase
      .from("equipment")
      .select("id, type, code, hourly_rate, pricing_type, category")
      .eq("status", "نشط");

    setEquipment((prev) =>
      mergeById(
        prev,
        (eq || []).map((e) => ({
          value: String(e.id),
          label: `${e.type} (${e.code || ""})`,
          rate: e.hourly_rate,
          pricingType: e.pricing_type,
          category: e.category || "",
        }))
      )
    );

    // معدات ليها حسابين (باليومية وبالمتر مثلًا): بنحتاجها عشان عملية متسجّلة بالحساب التاني ما تتحوّلش وقت التعديل
    const { data: basesRows } = await supabase.rpc("equipment_extra_bases");
    const basesMap = {};
    (basesRows || []).forEach((b) => {
      const k = String(b.equipment_id);
      if (!basesMap[k]) basesMap[k] = [];
      basesMap[k].push(b.basis);
    });
    setExtraBases(basesMap);
  }

  const selectedEquipment = equipment.find((e) => String(e.value) === String(equipmentId));
  // معدة ليها حساب تاني غير الأساسي (أسعار إضافية) والعملية متسجّلة عليها بنفس المعدة: بنفضل على شكل العملية الأصلي
  // (يوم/ساعات أو نقلات) بدل ما نحوّلها لطريقة المعدة الأساسية. غير كده الوضع زي ما هو.
  const keepOwnShape =
    !!selectedEquipment &&
    String(selectedEquipment.value) === String(operation.equipment_id) &&
    (extraBases[String(selectedEquipment.value)] || []).includes(selectedEquipment.pricingType === "per_meter" ? "day" : "meter");
  const isPerMeter = keepOwnShape
    ? operation.trip_count != null
    : selectedEquipment
    ? selectedEquipment.pricingType === "per_meter"
    : operation.trip_count != null;
  // عربية مياه: الوجهة اختيارية (بدون وجهة = سعر العربية نفسها)
  const isRouteEquipment = isPerMeter && selectedEquipment?.category === "مياه";

  // لو العربية المختارة (الأصلية أو بعد التغيير) عربية وجهات، هات كل وجهاتها المتاحة
  useEffect(() => {
    let cancelled = false;
    async function loadRoutes() {
      if (!isRouteEquipment) {
        setEquipRouteOptions([]);
        return;
      }
      // كل الوجهات النشطة (السعر على الوجهة). الوجهة الحالية للعملية بتفضل ظاهرة حتى لو اتوقفت.
      const { data: routes } = await supabase.from("haul_routes").select("id, name, status").order("name");
      if (cancelled) return;
      const rows = (routes || [])
        .filter((r) => r.status === "نشط" || String(r.id) === String(operation.haul_route_id))
        .map((r) => ({ id: r.id, name: r.name }));
      setEquipRouteOptions(rows);
      // لو الوجهة الحالية مش من الوجهات المتاحة، نفضّيها (= بدون وجهة)
      if (haulRouteId && !rows.some((r) => String(r.id) === String(haulRouteId))) {
        setHaulRouteId("");
      }
    }
    loadRoutes();
    return () => { cancelled = true; };
  }, [equipmentId, selectedEquipment?.category]);

  // هل الكميات اتغيّرت عن اللي كانت متسجلة؟ (بنقارن أرقام مش نصوص)
  const sameNum = (a, b) => (a === "" || a == null ? null : Number(a)) === (b === "" || b == null ? null : Number(b));
  const qtyChanged =
    !sameNum(hours, operation.hours) ||
    !sameNum(tripCount, operation.trip_count) ||
    !sameNum(cubicCapacityUsed, operation.cubic_capacity_used) ||
    !sameNum(fuelLiters, operation.fuel_liters) ||
    !sameNum(advanceAmount, operation.advance_amount);

  async function handleSubmit(e) {
    e.preventDefault();

    if (!supplierId) {
      showToast("اختر المورد", "error");
      return;
    }

    // تاريخ في المستقبل (غالبًا غلطة كتابة زي سنة غلط)
    const tomorrow = new Date(Date.now() + 86400000);
    const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
    if (date > tomorrowStr) {
      showToast("التاريخ ده في المستقبل، راجع التاريخ", "error");
      return;
    }

    if (operationType === "تشغيل") {
      if (!clientId || !equipmentId) {
        showToast("اختر العميل والمعدة", "error");
        return;
      }
      if (isPerMeter && (!tripCount || !cubicCapacityUsed)) {
        showToast("أدخل عدد النقلات والتكعيب", "error");
        return;
      }
      if (!isPerMeter && !hours) {
        showToast("أدخل عدد الساعات/النقلات", "error");
        return;
      }
    }

    if (operationType === "سولار" && !fuelLiters) {
      showToast("أدخل كمية السولار", "error");
      return;
    }
    if (operationType === "سلفة" && !advanceAmount) {
      showToast("أدخل مبلغ الدفعة", "error");
      return;
    }

    setLoading(true);

    const payload = {
      operation_date: date,
      supplier_id: supplierId,
      client_id: operationType === "تشغيل" ? clientId || null : null,
      // equipment_id بنبعته لعمليات التشغيل بس. عملية السولار ليها معدة (اللي اتعبّت) بتتسجل من الفورم،
      // ومالهاش خانة هنا؛ فلو بعتناها null كانت المعدة بتتمسح، والقاعدة بتعتبر ده تغيير معدة
      // وتعيد تسعير اللتر بسعر السولار الحالي بدل سعر يوم العملية.
      ...(operationType === "تشغيل" ? { equipment_id: equipmentId || null } : {}),
      hours: operationType === "تشغيل" && !isPerMeter ? (hours !== "" ? parseFloat(hours) : null) : null,
      trip_count: operationType === "تشغيل" && isPerMeter ? (tripCount !== "" ? parseFloat(tripCount) : null) : null,
      cubic_capacity_used:
        operationType === "تشغيل" && isPerMeter ? (cubicCapacityUsed !== "" ? parseFloat(cubicCapacityUsed) : null) : null,
      haul_route_id: operationType === "تشغيل" && isRouteEquipment && haulRouteId ? Number(haulRouteId) : null,
      fuel_liters: operationType === "سولار" ? (fuelLiters !== "" ? parseFloat(fuelLiters) : null) : null,
      advance_amount: operationType === "سلفة" ? (advanceAmount !== "" ? parseFloat(advanceAmount) : null) : null,
      notes: notes || null,
    };

    if (operation.rate_adjusted && qtyChanged) {
      const ok = window.confirm(
        isManager
          ? "العملية دي اتعملها تصحيح سعر بأثر رجعي قبل كده. فرق السعر اللي اتسجّل للمورد اتحسب على الكمية القديمة ومش هيتعدّل أوتوماتيك لو غيّرت الكمية دلوقتي - راجعه من «تعديلات الرصيد». تكمل الحفظ؟"
          : "العملية دي دخلت في تصحيح أسعار من مدير النظام. لو غيّرت الكمية لازم تبلّغ مدير النظام عشان يراجع الحسابات. تكمل الحفظ؟"
      );
      if (!ok) {
        setLoading(false);
        return;
      }
    }

    const { data, error } = await supabase
      .from("operations")
      .update(payload)
      .eq("id", operation.id)
      .select();

    setLoading(false);

    if (error) {
      if (await handleSessionExpired(error)) return; // التطبيق هيرجّعك لشاشة الدخول برسالة
      showToast("حدث خطأ أثناء الحفظ: " + error.message, "error");
      return;
    }

    if (!data || data.length === 0) {
      showToast(
        "التعديل ما اتنفذش فعليًا - غالبًا صلاحيات الأمان (RLS) في قاعدة البيانات مسموح فيها لمدير النظام بس.",
        "error"
      );
      return;
    }

    showToast("تم حفظ التعديل بنجاح", "success");
    onSaved();
  }

  async function handleDelete() {
    setLoading(true);
    // بنطلب .select() بعد الحذف عشان نتأكد إن صف اتغير فعلًا -
    // لو صلاحيات الأمان (RLS) مانعة الحذف، Supabase بترجع نجاح من غير ما تغيّر حاجة فعليًا
    const { data, error } = await supabase
      .from("operations")
      .update({ is_active: false })
      .eq("id", operation.id)
      .select();

    setLoading(false);

    if (error) {
      showToast("حدث خطأ أثناء الحذف: " + error.message, "error");
      return;
    }

    if (!data || data.length === 0) {
      showToast(
        "الحذف ما اتنفذش - مسموح تحذف العمليات اللي إنت سجلتها بس.",
        "error"
      );
      return;
    }

    showToast("تم حذف العملية", "success");
    onSaved();
  }

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 overflow-y-auto">
          <div className="flex justify-between items-center mb-5">
            <h3 className="text-lg font-bold text-[var(--text-dark)]">تعديل عملية {operationType}</h3>
            <button onClick={onClose} className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none">
              ×
            </button>
          </div>

          {!canEdit && (
            <div className="px-3.5 py-2.5 rounded-md bg-yellow-50 border border-yellow-200 text-yellow-700 text-sm">
              لا تملك صلاحية تعديل هذه العملية — يمكنك العرض فقط.
            </div>
          )}

          {canEdit && (
            <div className="masaha-form-layout">
            <div>
              <form onSubmit={handleSubmit} className="masaha-fields space-y-4 mt-2">
                {operation.rate_adjusted && (
                  <div className="px-3.5 py-2.5 rounded-md bg-amber-50 border border-amber-300 text-amber-900 text-xs leading-relaxed">
                    ⚠️ العملية دي اتعملها تصحيح سعر بأثر رجعي. تغيير الكمية فيها مش هيعدّل فرق السعر المسجّل تلقائي.
                  </div>
                )}
              <div>
                <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">التاريخ</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>

              <SearchableSelect
                label="المورد"
                options={suppliers}
                value={supplierId}
                onChange={setSupplierId}
                placeholder="اختر المورد"
              />

              {operationType === "تشغيل" && (
                <>
                  <SearchableSelect
                    label="العميل"
                    options={clients}
                    value={clientId}
                    onChange={setClientId}
                    placeholder="اختر العميل"
                  />
                  <SearchableSelect
                    label="المعدة"
                    options={equipment}
                    value={equipmentId}
                    onChange={setEquipmentId}
                    placeholder="اختر المعدة"
                  />

                  {isRouteEquipment && (
                    <div>
                      <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                        وجهة التحميل (اختياري)
                      </label>
                      <select
                        value={haulRouteId}
                        onChange={(e) => setHaulRouteId(e.target.value)}
                        className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-sm outline-none focus:border-[var(--accent)]"
                      >
                        <option value="">بدون وجهة</option>
                        {equipRouteOptions.map((r) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {isManager && (
                    <div className="px-4 py-3 rounded-md bg-[var(--bg-light)] border border-[var(--border)] flex justify-between items-center">
                      <span className="text-[var(--muted)] text-sm font-semibold">
                        {isPerMeter ? "سعر المتر وقت العملية" : "سعر الساعة وقت العملية"}
                      </span>
                      <span className="text-[var(--text-dark)] font-bold">
                        {isPerMeter
                          ? operation.meter_price_used != null
                            ? `${Number(operation.meter_price_used).toLocaleString("en-US")} جنيه/م³`
                            : "—"
                          : operation.hourly_rate_used != null
                          ? `${Number(operation.hourly_rate_used).toLocaleString("en-US", { maximumFractionDigits: 2 })} جنيه/ساعة`
                          : "—"}
                      </span>
                    </div>
                  )}

                  {!isPerMeter && (
                    <NumberField label="عدد الساعات/النقلات" value={hours} onChange={setHours} />
                  )}

                  {isPerMeter && (
                    <>
                      <NumberField label="عدد النقلات" value={tripCount} onChange={setTripCount} />
                      <NumberField
                        label="التكعيب (متر مكعب)"
                        value={cubicCapacityUsed}
                        onChange={setCubicCapacityUsed}
                      />
                    </>
                  )}
                </>
              )}

              {operationType === "سولار" && (
                <NumberField label="كمية السولار (لتر)" value={fuelLiters} onChange={setFuelLiters} />
              )}

              {operationType === "سلفة" && (
                <CurrencyField label="مبلغ الدفعة" value={advanceAmount} onChange={setAdvanceAmount} />
              )}

              <div>
                <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">البيان</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors disabled:bg-[var(--border)]"
                >
                  {loading ? "جارٍ الحفظ..." : "حفظ التعديل"}
                </button>

                {canEdit && !confirmDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-5 py-3 rounded-md bg-red-50 border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-100 transition-colors"
                  >
                    حذف
                  </button>
                )}
              </div>

              {confirmDelete && (
                <div className="px-4 py-3 rounded-md bg-red-50 border border-red-200 space-y-2">
                  <p className="text-red-700 text-sm">متأكد إنك عايز تحذف العملية دي؟</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={loading}
                      className="px-4 py-2 rounded-md bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors"
                    >
                      نعم، احذف
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-4 py-2 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)] text-sm hover:bg-[var(--border)] transition-colors"
                    >
                      تراجع
                    </button>
                  </div>
                </div>
              )}
              </form>
              <Attachments operationId={operation.id} currentUser={currentUser} />
            </div>
            <MasahaSummary title="ملخص العملية" items={[
              ['التاريخ', fmtDate(date)],
              ['المورد', suppliers.find((x) => String(x.value) === String(supplierId))?.label],
              ...(operationType === 'تشغيل' ? [
                ['العميل', clients.find((x) => String(x.value) === String(clientId))?.label],
                ['المعدة', selectedEquipment?.label],
                ...(isManager ? [[isPerMeter ? 'سعر المتر وقت العملية' : 'سعر الساعة وقت العملية',
                  isPerMeter
                    ? (operation.meter_price_used != null ? Number(operation.meter_price_used).toLocaleString('en-US') + ' جنيه/م³' : '—')
                    : (operation.hourly_rate_used != null ? Number(operation.hourly_rate_used).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' جنيه/ساعة' : '—')]] : []),
                ...(isPerMeter ? [
                  ['النقلات', tripCount],
                  ['تكعيب النقلة', cubicCapacityUsed ? cubicCapacityUsed + ' م³' : '—'],
                ] : [['الساعات / النقلات', hours]]),
              ] : operationType === 'سولار' ? [
                ['كمية السولار', fuelLiters ? fuelLiters + ' لتر' : '—'],
              ] : [
                ['مبلغ الدفعة', advanceAmount ? Number(advanceAmount).toLocaleString('en-US') + ' ج.م' : '—'],
              ]),
            ]} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}