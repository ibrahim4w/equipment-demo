import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabaseClient";
import { useToast } from "../common/Toast";
import SearchableSelect from "../common/SearchableSelect";
import { fmtNum } from "../../utils/balances";
import { parseRate } from "../../utils/rates";

/**
 * أسعار الموردين على معدة واحدة: نفس المعدة ممكن تتحسب لمورد بسعر ولمورد تاني بسعر مختلف.
 * - المورد اللي مذكور هنا بياخد سعره الخاص، وأي مورد تاني بياخد السعر العام للمعدة.
 * - السعر الخاص بيتطبّق على العمليات الجديدة (وعلى العملية لو غيّرت مورّدها). العمليات القديمة مابتتغيّرش.
 * - تغيير السعر العام للمعدة (تغيير سعر بأثر رجعي) مابيلمسش عمليات الموردين اللي ليهم سعر خاص.
 */
export default function SupplierRatesModal({ equipment, onClose }) {
  const showToast = useToast();
  const isMeter = equipment.pricing_type === "per_meter";
  const field = isMeter ? "meter_rate" : "hourly_rate";
  const unit = isMeter ? "ج/م³" : "ج/ساعة";
  const generalRate = Number(isMeter ? equipment.meter_rate : equipment.hourly_rate) || 0;

  const [rows, setRows] = useState([]); // [{id, supplier_id, name, rate, draft}]
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [newSupplier, setNewSupplier] = useState("");
  const [newRate, setNewRate] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const [ratesRes, supRes] = await Promise.all([
      supabase
        .from("supplier_equipment_rates")
        .select("id, supplier_id, hourly_rate, meter_rate, suppliers ( name )")
        .eq("equipment_id", equipment.id)
        .order("id"),
      supabase.from("suppliers").select("id, name, code").eq("status", "نشط").order("name"),
    ]);
    if (ratesRes.error) {
      showToast("تعذّر تحميل الأسعار: " + ratesRes.error.message, "error");
    }
    setRows(
      (ratesRes.data || []).map((r) => ({
        id: r.id,
        supplier_id: r.supplier_id,
        name: r.suppliers?.name || "—",
        rate: Number(r[field]) || 0,
        draft: String(Number(r[field]) || ""),
      }))
    );
    setSuppliers((supRes.data || []).map((s) => ({ value: s.id, label: `${s.name} (${s.code})` })));
    setLoading(false);
  }

  async function saveRow(row) {
    const value = parseRate(row.draft);
    if (!(value > 0)) {
      showToast("اكتب سعر أكبر من صفر (أو امسح السعر الخاص)", "error");
      return;
    }
    setBusyId(row.id);
    try {
      const { error } = await supabase
        .from("supplier_equipment_rates")
        .update({ [field]: value })
        .eq("id", row.id);
      if (error) throw error;
      showToast("تم حفظ السعر", "success");
      await load();
    } catch (e) {
      showToast("حدث خطأ: " + (e.message || e), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function removeRow(row) {
    if (!confirm(`مسح السعر الخاص لـ ${row.name}؟ هياخد السعر العام للمعدة في العمليات الجديدة.`)) return;
    setBusyId(row.id);
    try {
      const { error } = await supabase.from("supplier_equipment_rates").delete().eq("id", row.id);
      if (error) throw error;
      showToast("تم مسح السعر الخاص", "success");
      await load();
    } catch (e) {
      showToast("حدث خطأ: " + (e.message || e), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function addRow() {
    const value = parseRate(newRate);
    if (!newSupplier) {
      showToast("اختر المورد", "error");
      return;
    }
    if (!(value > 0)) {
      showToast("اكتب السعر (أكبر من صفر)", "error");
      return;
    }
    setAdding(true);
    try {
      const { error } = await supabase
        .from("supplier_equipment_rates")
        .insert({ supplier_id: newSupplier, equipment_id: equipment.id, [field]: value });
      if (error) throw error;
      showToast("تم إضافة السعر الخاص", "success");
      setNewSupplier("");
      setNewRate("");
      await load();
    } catch (e) {
      showToast("حدث خطأ: " + (e.message || e), "error");
    } finally {
      setAdding(false);
    }
  }

  const usedIds = new Set(rows.map((r) => r.supplier_id));
  const availableSuppliers = suppliers.filter((s) => !usedIds.has(s.value));

  return (
    <div className="fixed inset-0 z-50 bg-black/50" onClick={onClose}>
      <div
        className="absolute inset-y-0 left-0 w-full max-w-xl bg-[var(--surface)] shadow-2xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="h-1.5 w-full"
          style={{
            background:
              "repeating-linear-gradient(-45deg, var(--accent), var(--accent) 12px, var(--surface) 12px, var(--surface) 24px)",
          }}
        ></div>
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="masaha-original-title text-lg font-bold text-[var(--text-dark)]">أسعار الموردين على المعدة</h2>
              <p className="text-[var(--muted)] text-sm mt-1">
                {equipment.type} (كود {equipment.code})
              </p>
            </div>
            <button onClick={onClose} className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none" aria-label="إغلاق">
              ✕
            </button>
          </div>

          <div className="border border-[var(--border)] rounded-xl px-4 py-3 bg-[var(--bg-light)]/60 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--muted)]">السعر العام للمعدة (لكل مورد مش مذكور تحت)</span>
            <span className="font-bold text-[var(--text-dark)]">
              {generalRate > 0 ? `${fmtNum(generalRate)} ${unit}` : "مش محدد"}
            </span>
          </div>

          <p className="text-xs text-[var(--muted)] leading-relaxed bg-[var(--bg-light)] border border-[var(--border)] rounded-md px-3 py-2.5">
            أي مورد مذكور هنا بيتحسب له سعره الخاص على المعدة دي، وأي مورد تاني بياخد السعر العام. السعر الخاص بيتطبّق على العمليات الجديدة بس،
            والعمليات القديمة مابتتغيّرش. تغيير السعر العام مابيلمسش عمليات الموردين اللي ليهم سعر خاص.
          </p>

          {loading ? (
            <p className="text-center text-sm text-[var(--muted)] py-6">جارٍ التحميل...</p>
          ) : rows.length === 0 ? (
            <p className="text-center text-sm text-[var(--muted)] py-4">مفيش أسعار خاصة لسه — كل الموردين بياخدوا السعر العام.</p>
          ) : (
            <div className="rounded-md border border-[var(--border)] divide-y divide-[var(--border)]">
              {rows.map((row) => {
                const changed = parseRate(row.draft) !== row.rate;
                return (
                  <div key={row.id} className="flex items-center gap-2 px-3 py-2.5">
                    <span className="flex-1 min-w-0 text-sm font-semibold text-[var(--text-dark)] break-words">{row.name}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.draft}
                      onChange={(e) => setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, draft: e.target.value } : r)))}
                      className="w-28 bg-[var(--surface)] border border-[var(--border)] rounded-md px-2.5 py-1.5 text-sm outline-none focus:border-[var(--accent)]"
                      aria-label={`سعر ${row.name}`}
                    />
                    <span className="text-xs text-[var(--muted)] w-12">{unit}</span>
                    <button
                      onClick={() => saveRow(row)}
                      disabled={!changed || busyId === row.id}
                      className="text-xs px-2.5 py-1.5 rounded-md bg-[var(--primary)] text-white font-semibold disabled:opacity-40"
                    >
                      حفظ
                    </button>
                    <button
                      onClick={() => removeRow(row)}
                      disabled={busyId === row.id}
                      className="text-xs text-red-600 hover:underline font-semibold"
                    >
                      مسح
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="rounded-md border border-[var(--border)] p-3 space-y-3">
            <p className="text-sm font-bold text-[var(--text-dark)]">إضافة سعر خاص لمورد</p>
            <SearchableSelect
              label="المورد"
              options={availableSuppliers}
              value={newSupplier}
              onChange={setNewSupplier}
              placeholder="اختر المورد"
            />
            <div className="flex items-end gap-2">
              <label className="flex-1 block">
                <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">السعر ({unit})</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="871.43 أو 6100/7"
                  value={newRate}
                  onChange={(e) => setNewRate(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addRow();
                  }}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
              </label>
              <button
                onClick={addRow}
                disabled={adding}
                className="min-h-[42px] px-4 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] disabled:opacity-60"
              >
                {adding ? "..." : "إضافة"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
