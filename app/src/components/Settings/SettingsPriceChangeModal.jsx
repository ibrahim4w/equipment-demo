import { useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { useToast } from "../common/Toast";
import { fmtNum } from "../../utils/balances";
import { localDate } from "../../utils/dates";
import { fetchAll } from "../../utils/fetchAll";

/**
 * تغيير سعر عام (سولار / متر عربيات) بأثر رجعي.
 * kind = 'fuel_price'  → بيحسب على عمليات السولار: اللترات × فرق السعر
 * kind = 'meter_price' → بيحسب على عمليات التشغيل بالمتر: التكعيب × فرق السعر
 * العمليات المتأثرة بتتعدّل نفسها بالسعر الجديد، والفرق بيظهر في رصيد المورد تلقائي.
 */
export default function SettingsPriceChangeModal({ kind, label, currentPrice, onClose, onDone }) {
  const showToast = useToast();

  const isFuel = kind === "fuel_price";
  const unit = isFuel ? "لتر" : "م³";

  const [newPrice, setNewPrice] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(localDate());
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState(null);
  const [calcLoading, setCalcLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const oldPrice = Number(currentPrice || 0);
  const today = localDate();

  async function calcPreview() {
    if (!newPrice) {
      showToast("اكتب السعر الجديد الأول", "error");
      return;
    }
    setCalcLoading(true);
    try {
      const rate = Number(newPrice);

      // fetchAll: لو العمليات المتأثرة أكتر من 1000 لازم نجيبها كلها، وإلا فرق السعر يتحسب ناقص
      const buildQuery = () => {
        let q = supabase
          .from("operations")
          .select(
            `
            id, operation_date, fuel_liters, total_meters,
            fuel_price_used, meter_price_used, haul_route_id,
            supplier_id, suppliers ( name ),
            equipment ( meter_rate )
            `
          )
          .eq("is_active", true)
          .gte("operation_date", effectiveFrom)
          .lte("operation_date", today)
          .order("operation_date")
          .order("id");

        if (isFuel) {
          q = q.eq("operation_type", "سولار").not("fuel_liters", "is", null);
        } else {
          q = q.eq("operation_type", "تشغيل").not("trip_count", "is", null);
        }
        return q;
      };

      const ops = await fetchAll(buildQuery);

      const supplierMap = new Map();
      const affectedIds = [];

      for (const op of ops || []) {
        // سعر المتر الافتراضي بيأثر بس على العربيات اللي بتتسعّر بيه: من غير سعر متر خاص ومن غير وجهات
        // (نفس شرط الدالة في القاعدة اللي بتسجّل الفرق فعلًا، عشان المعاينة تطابق اللي هيتحفظ)
        if (!isFuel) {
          // السعر العام بيأثر بس على عمليات عربيات من غير سعر خاص، ومن غير وجهة ليها سعر (وده نفس شرط الدالة في القاعدة)
          // — العربية اللي ليها سعر خاص أو سعر على وجهة معينة مش بتتأثر.
          const usesDefault = !(Number(op.equipment?.meter_rate) > 0) && op.haul_route_id == null;
          if (!usesDefault) continue;
        }
        // الكمية: لترات السولار، أو إجمالي الأمتار (نقلات × تكعيب) للمتر
        const qty = isFuel ? Number(op.fuel_liters || 0) : Number(op.total_meters || 0);
        if (qty <= 0 || !op.supplier_id) continue;

        const opOldPrice = Number(
          (isFuel ? op.fuel_price_used : op.meter_price_used) ?? oldPrice
        );
        const diff = rate - opOldPrice;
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
    setSaving(true);
    try {
      // دالة واحدة في القاعدة بتعمل كل حاجة في معاملة واحدة: تحديث السعر + تعديل سعر العمليات المتأثرة.
      const { data, error } = await supabase.rpc("apply_global_price_change", {
        p_kind: kind,
        p_new_price: Number(newPrice),
        p_effective_from: effectiveFrom,
        p_as_of_date: today,
        p_note: note || null,
      });
      if (error) throw error;

      const row = Array.isArray(data) ? data[0] : data;
      const suppliers = row?.supplier_count ?? 0;
      showToast(
        suppliers > 0
          ? `تم تحديث السعر وتعديل ${row?.affected_count ?? 0} عملية (${suppliers} مورد)`
          : "تم تحديث السعر (مفيش عمليات قديمة محتاجة تعديل)",
        "success"
      );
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
              <h2 className="masaha-original-title text-lg font-bold text-[var(--text-dark)]">تغيير {label} بأثر رجعي</h2>
              <p className="text-[var(--muted)] text-sm mt-1">
                السعر الحالي: <span className="font-bold text-[var(--text-dark)]">{fmtNum(oldPrice)} جنيه</span>
              </p>
            </div>
            <button onClick={onClose} className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none">
              ✕
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-[var(--bg-light)] border border-[var(--border)] rounded-md">
            <label className="block">
              <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">السعر الجديد *</span>
              <input
                type="number"
                step="0.01"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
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
            العمليات {isFuel ? "(كميات السولار)" : "(تكعيب العربيات)"} المسجلة من تاريخ السريان لحد النهاردة هتتعدّل وتاخد السعر الجديد
            (في السجل وفي أي فترة قديمة)، والفرق بيظهر في رصيد كل مورد تلقائي. العمليات الجديدة بعد كده بتاخد السعر الجديد تلقائياً.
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
                عمليات اتسجلت بسعر مختلف: <span className="font-bold">{preview.affectedCount}</span> عملية — إجمالي
                الكمية: <span className="font-bold">{fmtNum(preview.totalQty)} {unit}</span>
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
                        <th className="px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)]">الكمية ({unit})</th>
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
                disabled={saving}
                className="w-full py-2.5 rounded-md bg-green-600 text-white font-bold text-sm hover:bg-green-700 transition-colors disabled:bg-[var(--muted)]"
              >
                {saving
                  ? "جارٍ التطبيق..."
                  : preview.affectedIds.length === 0
                    ? "تأكيد تحديث السعر"
                    : `تأكيد وتعديل سعر ${preview.affectedCount} عملية`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}