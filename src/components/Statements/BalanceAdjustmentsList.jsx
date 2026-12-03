import { useState, useEffect } from "react";
import { usePersistentState } from '../../utils/usePersistentState'
import { supabase } from "../../lib/supabaseClient";
import { useToast } from "../common/Toast";
import {
  getAdjustments,
  addManualAdjustment,
  deleteAdjustment,
} from "../../utils/balances";
import { localDate, dateInCairo, fmtDate } from "../../utils/dates";

/**
 * شاشة تعديلات الأرصدة — الحقل الاحتياطي.
 * - إضافة مبلغ احتياطي/تعديل يدوي لعميل أو مورد (بسالب لو خصم)
 * - عرض كل التعديلات: اليدوية + فروق الأسعار الأوتوماتيك
 * - حذف التعديلات اليدوية بس
 */
export default function BalanceAdjustmentsList() {
  const showToast = useToast();

  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [filterType, setFilterType] = usePersistentState('eq_adjustments_filter', "");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [partyType, setPartyType] = useState("supplier");
  const [partyId, setPartyId] = useState("");
  const [amount, setAmount] = useState("");
  // المبلغ قيمة تشغيل (ساعات اتشالت/اتضافت): ضريبة الخصم بتتحسب عليه تلقائيًا بدل ما تحسبها بإيدك
  const [isOpValue, setIsOpValue] = useState(false);
  const [description, setDescription] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(localDate()); // التاريخ اللي التعديل بيتحسب فيه في المراجعة الأسبوعية والتقارير
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    load();
  }, [filterType]);

  useEffect(() => {
    (async () => {
      const [c, s] = await Promise.all([
        supabase.from("clients").select("id, name").order("name"),
        supabase.from("suppliers").select("id, name").order("name"),
      ]);
      setClients(c.data || []);
      setSuppliers(s.data || []);
    })();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const data = await getAdjustments(filterType ? { partyType: filterType } : {});
      setRows(data);
    } catch (e) {
      showToast("خطأ في التحميل: " + e.message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    if (!partyId || amount === "") {
      showToast("اختر الطرف واكتب المبلغ", "error");
      return;
    }
    setSaving(true);
    try {
      let finalAmount = parseFloat(amount);
      let finalDescription = description || "تعديل احتياطي";
      // قيمة تشغيل: الضريبة بتتخصم من العملية الأصلية، فلازم التعديل يشيل/يضيف الصافي (القيمة − الضريبة) مش القيمة كاملة
      if (partyType === "supplier" && isOpValue) {
        const { data: sup } = await supabase.from("suppliers").select("tax_exempt").eq("id", partyId).maybeSingle();
        if (!sup?.tax_exempt) {
          const { data: tr } = await supabase
            .from("tax_rates")
            .select("rate")
            .eq("tax_key", "supplier_withholding")
            .lte("effective_from", effectiveDate || localDate())
            .order("effective_from", { ascending: false })
            .limit(1);
          const wh = Number(tr?.[0]?.rate ?? 1);
          finalAmount = Math.round(finalAmount * (1 - wh / 100) * 100) / 100;
          finalDescription += ` — قيمة تشغيل ${Number(amount).toLocaleString('en-US')} صافي بعد ضريبة الخصم ${wh}%`;
        }
      }
      await addManualAdjustment({
        party_type: partyType,
        client_id: partyType === "client" ? partyId : null,
        supplier_id: partyType === "supplier" ? partyId : null,
        amount: finalAmount,
        description: finalDescription,
        // تاريخ السريان: بيحدد التعديل بيتحسب في أنهي فترة (مراجعة أسبوعية / تقرير). الرصيد الحالي مش بيتأثر.
        period_to: effectiveDate || null,
      });
      showToast("تم حفظ التعديل — هيظهر فوراً في الرصيد", "success");
      setShowForm(false);
      setAmount("");
      setIsOpValue(false);
      setDescription("");
      setEffectiveDate(localDate());
      setPartyId("");
      await load();
    } catch (e) {
      showToast("حدث خطأ: " + e.message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id) {
    if (!confirm("متأكد من حذف التعديل؟")) return;
    try {
      await deleteAdjustment(id);
      showToast("تم حذف التعديل", "success");
      await load();
    } catch (e) {
      showToast("حدث خطأ: " + e.message, "error");
    }
  }

  // أعمدة بتظهر بس لو فيها بيانات فعلًا — عشان الجدول يفضل نضيف
  const hasParty = rows.some((r) => r.clients?.name || r.suppliers?.name);
  const hasHours = rows.some((r) => r.total_hours && Number(r.total_hours) !== 0);
  const hasRate = rows.some((r) => r.old_rate != null);
  const colCount = 8 - (hasParty ? 0 : 1) - (hasHours ? 0 : 1) - (hasRate ? 0 : 1);
  const totalAmount = rows.reduce((sum, r) => sum + Number(r.amount || 0), 0);

  return (
    <div className="max-w-[1600px] mx-auto p-6">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-6">
          <div className="flex flex-wrap items-center gap-3 mb-5">
            <h2 className="masaha-original-title text-xl font-bold text-[var(--text-dark)]">تعديلات الأرصدة</h2>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            >
              <option value="">الكل</option>
              <option value="supplier">موردين</option>
              <option value="client">عملاء</option>
            </select>
            <button
              onClick={() => setShowForm((v) => !v)}
              className="mr-auto text-sm px-4 py-2 rounded-md bg-[var(--primary)] text-white font-bold hover:bg-[var(--primary-hover)] transition-colors"
            >
              {showForm ? "إلغاء" : "+ إضافة تعديل / رصيد احتياطي"}
            </button>
          </div>

          {showForm && (
            <div className="mb-6 p-5 bg-[var(--bg-light)] border border-[var(--border)] rounded-md space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <label className="block">
                  <span className="block text-sm font-semibold mb-1.5">النوع</span>
                  <select
                    value={partyType}
                    onChange={(e) => {
                      setPartyType(e.target.value);
                      setPartyId("");
                    }}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                  >
                    <option value="supplier">مورد</option>
                    <option value="client">عميل</option>
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="block text-sm font-semibold mb-1.5">
                    {partyType === "supplier" ? "المورد" : "العميل"}
                  </span>
                  <select
                    value={partyId}
                    onChange={(e) => setPartyId(e.target.value)}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                  >
                    <option value="">— اختر —</option>
                    {(partyType === "supplier" ? suppliers : clients).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-sm font-semibold mb-1.5">
                    المبلغ <span className="text-[var(--muted)] font-normal">(سالب للخصم)</span>
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0"
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                  />
                </label>
              </div>
              {partyType === "supplier" && (
                <label className="flex items-start gap-2 text-xs text-[var(--text-dark)] cursor-pointer select-none">
                  <input type="checkbox" className="mt-0.5" checked={isOpValue} onChange={(e) => setIsOpValue(e.target.checked)} />
                  <span>
                    المبلغ ده <b>قيمة تشغيل</b> (ساعات اتضافت أو اتشالت): ضريبة الخصم بتتحسب عليه تلقائيًا. اكتب القيمة الكاملة (مثلًا -6100) والصافي
                    اللي بيتسجّل بيبقى بعد الضريبة (-6039). سيبها فاضية لو المبلغ دفعة أو تعديل مالوش ضريبة.
                  </span>
                </label>
              )}
              <label className="block">
                <span className="block text-sm font-semibold mb-1.5">
                  تاريخ التعديل <span className="text-[var(--muted)] font-normal">(بيتحسب في الفترة اللي فيها التاريخ ده)</span>
                </span>
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
              </label>
              <label className="block">
                <span className="block text-sm font-semibold mb-1.5">البيان</span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="سبب التعديل..."
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
              </label>
              <button
                onClick={save}
                disabled={saving}
                className="px-5 py-2.5 rounded-md bg-green-600 text-white font-bold text-sm hover:bg-green-700 transition-colors disabled:bg-[var(--muted)]"
              >
                {saving ? "جارٍ الحفظ..." : "حفظ التعديل"}
              </button>
            </div>
          )}

          <div className="overflow-x-auto rounded-md border border-[var(--border)]">
            <table className="w-full text-sm border-collapse border border-[var(--border)]">
              <thead>
                <tr className="text-[var(--muted)] text-xs">
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">التاريخ</th>
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">النوع</th>
                  {hasParty && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الطرف</th>}
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">البيان</th>
                  {hasHours && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الساعات</th>}
                  {hasRate && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">من ← إلى سعر</th>}
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">المبلغ</th>
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]"></th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={colCount} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">
                      جارٍ التحميل...
                    </td>
                  </tr>
                )}
                {!loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={colCount} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">
                      مفيش تعديلات لسه
                    </td>
                  </tr>
                )}
                {!loading &&
                  rows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center whitespace-nowrap">
                        {fmtDate(dateInCairo(r.created_at))}
                        {r.adjustment_type === "manual" && r.period_to && r.period_to !== dateInCairo(r.created_at) && (
                          <div className="text-[13px] text-[var(--accent-text)]">سريان: {fmtDate(r.period_to)}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 border border-[var(--border)] text-center">
                        <span
                          className={`text-xs px-2.5 py-1 rounded-full border whitespace-nowrap ${
                            r.adjustment_type === "price_diff"
                              ? "bg-blue-50 text-blue-700 border-blue-200"
                              : "bg-[var(--accent)]/15 text-[var(--accent-text)] border-[var(--accent)]/40"
                          }`}
                        >
                          {r.adjustment_type === "price_diff" ? "فرق سعر" : "يدوي / احتياطي"}
                        </span>
                      </td>
                      {hasParty && (
                        <td className="px-4 py-3 text-[var(--text-dark)] font-medium border border-[var(--border)] text-center whitespace-nowrap">
                          {r.party_type === "client"
                            ? `👤 ${r.clients?.name || "—"}`
                            : `🚜 ${r.suppliers?.name || "—"}`}
                        </td>
                      )}
                      <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">
                        {r.description || "—"}
                      </td>
                      {hasHours && (
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">
                          {r.total_hours ? Number(r.total_hours).toLocaleString('en-US') : "—"}
                        </td>
                      )}
                      {hasRate && (
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center whitespace-nowrap">
                          {r.old_rate != null
                            ? `${Number(r.old_rate).toLocaleString('en-US')} ← ${Number(r.new_rate).toLocaleString('en-US')}`
                            : "—"}
                        </td>
                      )}
                      <td
                        className={`px-4 py-3 font-bold border border-[var(--border)] text-center ${
                          Number(r.amount) >= 0 ? "text-green-600" : "text-red-600"
                        }`}
                      >
                        {Number(r.amount).toLocaleString('en-US')}
                      </td>
                      <td className="px-4 py-3 border border-[var(--border)] text-center">
                        {r.adjustment_type === "manual" && (
                          <button
                            onClick={() => remove(r.id)}
                            className="text-xs text-red-600 hover:underline font-semibold"
                          >
                            حذف
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
              {!loading && rows.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-light)] font-bold text-[var(--text-dark)]">
                    <td colSpan={colCount - 2} className="px-4 py-3 border border-[var(--border)] text-right">
                      صافي التعديلات ({rows.length})
                    </td>
                    <td className={`px-4 py-3 border border-[var(--border)] text-center ${totalAmount >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {totalAmount.toLocaleString('en-US')}
                    </td>
                    <td className="border border-[var(--border)]"></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <p className="text-xs text-[var(--muted)] mt-4 leading-relaxed">
            التعديلات بتتحسب مباشرة في الرصيد الظاهر في الداشبورد وكشوف الحساب. فروق الأسعار الأوتوماتيك بتتسجل هنا
            لما تغير سعر معدة من صفحة المعدات.
          </p>
        </div>
      </div>
    </div>
  );
}
