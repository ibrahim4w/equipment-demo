import { useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { useToast } from "../common/Toast";
import { fmtNum } from "../../utils/balances";
import { localDate } from "../../utils/dates";
import { fetchAll } from "../../utils/fetchAll";

/**
 * تغيير سعر وجهة نقل بأثر رجعي. السعر على الوجهة نفسها (مش على العربية): أي عربية بتشتغل على الوجهة دي
 * بتتسعّر بسعرها. كل عمليات الوجهة (أي عربية) من تاريخ السريان بتتعدّل بالسعر الجديد
 * في معاملة واحدة في القاعدة (apply_route_price_change)، والفرق بيظهر في أرصدة الموردين تلقائي.
 */
export default function RoutePriceChangeModal({ route, onClose, onDone }) {
  const showToast = useToast();
  const today = localDate();
  const oldRate = Number(route.rate || 0);

  const [newRate, setNewRate] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  async function calcPreview() {
    const rate = Number(newRate);
    if (!(rate > 0)) {
      showToast("اكتب سعر أكبر من صفر", "error");
      return;
    }
    setLoading(true);
    try {
      const ops = await fetchAll(() =>
        supabase
          .from("operations")
          .select("id, total_meters, meter_price_used, supplier_id, suppliers ( name )")
          .eq("haul_route_id", route.id)
          .eq("operation_type", "تشغيل")
          .eq("is_active", true)
          .gte("operation_date", effectiveFrom)
          .lte("operation_date", today)
          .order("id")
      );
      const map = new Map();
      let count = 0;
      for (const op of ops) {
        const qty = Number(op.total_meters || 0);
        if (qty <= 0 || !op.supplier_id) continue;
        const diff = rate - Number(op.meter_price_used ?? oldRate);
        if (diff === 0) continue;
        count++;
        const cur = map.get(op.supplier_id) || { name: op.suppliers?.name || "—", qty: 0, amount: 0 };
        cur.qty += qty;
        cur.amount += qty * diff;
        map.set(op.supplier_id, cur);
      }
      setPreview({ rows: [...map.entries()].map(([id, v]) => ({ id, ...v })), count });
    } catch (e) {
      showToast("خطأ في الحساب: " + e.message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function apply() {
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("apply_route_price_change", {
        p_route_id: route.id,
        p_new_rate: Number(newRate),
        p_effective_from: effectiveFrom,
        p_as_of_date: today,
        p_note: note || null,
      });
      if (error) throw error;
      const r = (data && data[0]) || {};
      showToast(
        (r.supplier_count || 0) > 0
          ? `تم تغيير سعر الوجهة وتعديل ${r.affected_count || 0} عملية (${r.supplier_count} مورد)`
          : "تم تغيير سعر الوجهة — مفيش عمليات قديمة محتاجة تعديل",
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

  const input = "w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[var(--surface)] rounded-2xl shadow-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="masaha-original-title text-lg font-bold text-[var(--text-dark)]">تغيير سعر وجهة</h2>
            <p className="text-[var(--muted)] text-sm mt-1">
              {route.name} — السعر الحالي: <b className="text-[var(--text-dark)]">{fmtNum(oldRate)} ج/م³</b>
            </p>
          </div>
          <button onClick={onClose} className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none">✕</button>
        </div>

        <label className="block">
          <span className="block text-sm font-semibold text-[var(--text-dark)] mb-1.5">السعر الجديد (ج/م³)</span>
          <input type="number" step="0.01" value={newRate} onChange={(e) => { setNewRate(e.target.value); setPreview(null); }} className={input} />
        </label>
        <label className="block">
          <span className="block text-sm font-semibold text-[var(--text-dark)] mb-1.5">يسري من تاريخ</span>
          <input type="date" value={effectiveFrom} max={today} onChange={(e) => { setEffectiveFrom(e.target.value); setPreview(null); }} className={input} />
          <span className="block text-xs text-[var(--muted)] mt-1.5">السعر ده بيأثر بس على عربيات ملهاش سعر خاص بيها. التاريخ ده للعمليات القديمة اللي عايز تتعدّل بالسعر الجديد.</span>
        </label>
        <label className="block">
          <span className="block text-sm font-semibold text-[var(--text-dark)] mb-1.5">ملاحظة (اختياري)</span>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className={input} />
        </label>

        <button onClick={calcPreview} disabled={loading} className="w-full py-2.5 rounded-md border border-[var(--border)] text-sm font-bold text-[var(--text-dark)] hover:border-[var(--accent)] disabled:opacity-60">
          {loading ? "جارٍ الحساب..." : "معاينة الفروق على الموردين"}
        </button>

        {preview && (
          <div className="space-y-3">
            {preview.rows.length === 0 ? (
              <p className="text-sm text-[var(--muted)] text-center py-2">مفيش عمليات قديمة محتاجة فرق. السعر الجديد هيتطبق على العمليات الجاية.</p>
            ) : (
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="text-[var(--muted)]">
                    <th className="px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)]">المورد</th>
                    <th className="px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)]">الأمتار</th>
                    <th className="px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)]">قيمة الفرق</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 border border-[var(--border)] text-center text-[var(--text-dark)]">{r.name}</td>
                      <td className="px-3 py-2 border border-[var(--border)] text-center text-[var(--muted)]">{fmtNum(r.qty)}</td>
                      <td className={`px-3 py-2 border border-[var(--border)] text-center font-bold ${r.amount >= 0 ? "text-green-600" : "text-red-600"}`}>{fmtNum(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <button onClick={apply} disabled={saving} className="w-full py-2.5 rounded-md bg-[var(--accent)] text-[var(--on-accent)] font-bold text-sm hover:bg-[var(--accent-hover)] disabled:opacity-60">
              {saving ? "جارٍ التطبيق..." : preview.count === 0 ? "تغيير السعر فقط" : `تأكيد وتعديل سعر ${preview.count} عملية`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
