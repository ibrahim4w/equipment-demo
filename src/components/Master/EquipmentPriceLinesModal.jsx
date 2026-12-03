import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabaseClient";
import { useToast } from "../common/Toast";
import { fmtNum } from "../../utils/balances";
import { parseRate } from "../../utils/rates";
import { localDate, fmtDate } from "../../utils/dates";

/**
 * أسعار إضافية للمعدة: حسب الموقع، وحسب طريقة الحساب (باليومية / بالمتر).
 * - السعر الأساسي للمعدة (السعر العام) بيفضل زي ما هو وبيتعدّل من «تغيير سعر».
 * - هنا بتضيف: سعر مختلف لموقع معين، أو طريقة حساب تانية للمعدة (باليومية لمعدة بالمتر، أو بالمتر لمعدة بالساعة).
 * - وقت تسجيل العملية السيستم بيختار السعر لوحده حسب موقع المستخدم اللي بيسجّل: سعر موقعه الأول، وبعدين «كل المواقع»، وبعدين السعر الأساسي.
 * - أحدث سعر سريانه لحد تاريخ العملية هو اللي بيتاخد. العمليات القديمة مابتتغيّرش.
 */
// «باليومية» عندنا = حساب بعدد الساعات (والسعر لكل ساعة)، و«بالمتر» = نقلات × تكعيب
const BASIS_LABEL = { hour: "باليومية", day: "باليومية", meter: "بالمتر" };
const BASIS_UNIT = { hour: "ج/ساعة", day: "ج/ساعة", meter: "ج/م³" };

export default function EquipmentPriceLinesModal({ equipment, onClose }) {
  const showToast = useToast();
  const isMeter = equipment.pricing_type === "per_meter";
  const primaryBasis = isMeter ? "meter" : "hour";
  const basisOptions = isMeter ? ["meter", "day"] : ["hour", "meter"];
  const generalRate = Number(isMeter ? equipment.meter_rate : equipment.hourly_rate) || 0;

  const [lines, setLines] = useState([]);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [siteId, setSiteId] = useState("");
  const [basis, setBasis] = useState(basisOptions[1]);
  const [price, setPrice] = useState("");
  const [from, setFrom] = useState(localDate());

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const [linesRes, sitesRes] = await Promise.all([
      supabase
        .from("equipment_price_lines")
        .select("id, site_id, basis, price, effective_from, sites ( name )")
        .eq("equipment_id", equipment.id)
        .order("basis")
        .order("site_id", { nullsFirst: true })
        .order("effective_from", { ascending: false }),
      supabase.from("sites").select("id, name").eq("status", "نشط").order("id"),
    ]);
    if (linesRes.error) showToast("تعذّر تحميل الأسعار: " + linesRes.error.message, "error");
    setLines(linesRes.data || []);
    setSites(sitesRes.data || []);
    setLoading(false);
  }

  // السعر العام (كل المواقع) لطريقة الحساب الأساسية بيتعدّل من «تغيير سعر»، فهنا لازم موقع
  const siteRequired = basis === primaryBasis;

  async function addLine() {
    const value = parseRate(price);
    if (siteRequired && !siteId) {
      showToast("اختار الموقع — السعر العام للمعدة بيتعدّل من «تغيير سعر»", "error");
      return;
    }
    if (!(value > 0)) {
      showToast("اكتب السعر (أكبر من صفر)", "error");
      return;
    }
    if (!from) {
      showToast("اختار تاريخ بداية السعر", "error");
      return;
    }
    setAdding(true);
    try {
      const { error } = await supabase.from("equipment_price_lines").insert({
        equipment_id: equipment.id,
        site_id: siteId ? Number(siteId) : null,
        basis,
        price: value,
        effective_from: from,
      });
      if (error) {
        if (error.code === "23505") throw new Error("فيه سعر بنفس الموقع وطريقة الحساب والتاريخ ده");
        throw error;
      }
      showToast("تم إضافة السعر", "success");
      setPrice("");
      await load();
    } catch (e) {
      showToast("حدث خطأ: " + (e.message || e), "error");
    } finally {
      setAdding(false);
    }
  }

  async function removeLine(line) {
    const where = line.sites?.name ? `موقع ${line.sites.name}` : "كل المواقع";
    if (!confirm(`مسح سعر ${BASIS_LABEL[line.basis]} (${where}) من ${fmtDate(line.effective_from)}؟ العمليات القديمة مش هتتغيّر.`)) return;
    setBusyId(line.id);
    try {
      const { error } = await supabase.from("equipment_price_lines").delete().eq("id", line.id);
      if (error) throw error;
      showToast("تم مسح السعر", "success");
      await load();
    } catch (e) {
      showToast("حدث خطأ: " + (e.message || e), "error");
    } finally {
      setBusyId(null);
    }
  }

  const inputCls =
    "w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[var(--surface)] rounded-2xl shadow-xl">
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
              <h2 className="masaha-original-title text-lg font-bold text-[var(--text-dark)]">أسعار حسب الموقع / طريقة الحساب</h2>
              <p className="text-[var(--muted)] text-sm mt-1">
                {equipment.type} (كود {equipment.code}) — السعر الأساسي ({BASIS_LABEL[primaryBasis]}):{" "}
                <span className="font-bold text-[var(--text-dark)]">
                  {generalRate > 0 ? `${fmtNum(generalRate)} ${BASIS_UNIT[primaryBasis]}` : "مش محدد"}
                </span>
              </p>
            </div>
            <button onClick={onClose} className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none" aria-label="إغلاق">
              ✕
            </button>
          </div>

          <p className="text-xs text-[var(--muted)] leading-relaxed bg-[var(--bg-light)] border border-[var(--border)] rounded-md px-3 py-2.5">
            السعر الأساسي للمعدة بيفضل زي ما هو (بيتعدّل من «تغيير سعر»). من هنا بتضيف سعر مختلف لموقع معين، أو طريقة حساب تانية
            ({isMeter ? "باليومية" : "بالمتر"}). وقت تسجيل العملية السيستم بيختار السعر لوحده حسب موقع المستخدم اللي بيسجّل (الموقع المربوط بيه في إعدادات المستخدمين): سعر موقعه الأول،
            وبعدين «كل المواقع»، وبعدين السعر الأساسي. مدير النظام (مالوش موقع) بيتاخد بموقع العميل. لو المعدة ليها {isMeter ? "سعر يومية" : "سعر متر"}، بتظهر في تسجيل العملية خانة «طريقة الحساب».
            الأسعار دي بتتطبّق على العمليات الجديدة، والقديمة مابتتغيّرش. السعر الخاص للمورد (من «أسعار الموردين») ليه الأولوية.
          </p>

          {loading ? (
            <p className="text-center text-sm text-[var(--muted)] py-6">جارٍ التحميل...</p>
          ) : lines.length === 0 ? (
            <p className="text-center text-sm text-[var(--muted)] py-4">مفيش أسعار إضافية — المعدة بتتحسب بسعرها الأساسي في كل المواقع.</p>
          ) : (
            <div className="rounded-md border border-[var(--border)] overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="text-[var(--muted)] text-xs bg-[var(--bg-light)]">
                    <th className="text-right px-3 py-2 font-semibold">الموقع</th>
                    <th className="text-right px-3 py-2 font-semibold">الحساب</th>
                    <th className="text-right px-3 py-2 font-semibold">السعر</th>
                    <th className="text-right px-3 py-2 font-semibold">من تاريخ</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.id} className="border-t border-[var(--border)]">
                      <td className="px-3 py-2.5 font-medium text-[var(--text-dark)]">{l.sites?.name || "كل المواقع"}</td>
                      <td className="px-3 py-2.5 text-[var(--text-dark)]">{BASIS_LABEL[l.basis]}</td>
                      <td className="px-3 py-2.5 text-[var(--text-dark)] whitespace-nowrap">
                        {fmtNum(Number(l.price))} <span className="text-xs text-[var(--muted)]">{BASIS_UNIT[l.basis]}</span>
                      </td>
                      <td className="px-3 py-2.5 text-[var(--text-dark)] whitespace-nowrap">{fmtDate(l.effective_from)}</td>
                      <td className="px-3 py-2.5 text-left">
                        <button
                          onClick={() => removeLine(l)}
                          disabled={busyId === l.id}
                          className="text-xs text-red-600 hover:underline font-semibold disabled:opacity-40"
                        >
                          مسح
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="rounded-md border border-[var(--border)] p-3 space-y-3">
            <p className="text-sm font-bold text-[var(--text-dark)]">إضافة سعر</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1">طريقة الحساب</label>
                <select
                  value={basis}
                  onChange={(e) => {
                    setBasis(e.target.value);
                    if (e.target.value === primaryBasis && !siteId && sites[0]) setSiteId("");
                  }}
                  className={inputCls}
                >
                  {basisOptions.map((b) => (
                    <option key={b} value={b}>
                      {BASIS_LABEL[b]}
                      {b === primaryBasis ? " (الأساسي — لموقع معين)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1">الموقع</label>
                <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className={inputCls}>
                  <option value="" disabled={siteRequired}>
                    {siteRequired ? "اختر الموقع" : "كل المواقع"}
                  </option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1">السعر ({BASIS_UNIT[basis]})</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className={inputCls}
                  placeholder={basis === "meter" ? "سعر المتر" : "سعر الساعة"}
                />
              </div>
              <div>
                <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1">من تاريخ</label>
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
              </div>
            </div>
            <button
              onClick={addLine}
              disabled={adding}
              className="w-full text-sm px-4 py-2.5 rounded-md bg-[var(--primary)] text-white font-semibold disabled:opacity-50"
            >
              {adding ? "جارٍ الإضافة..." : "إضافة السعر"}
            </button>
          </div>

          <div className="flex justify-end">
            <button onClick={onClose} className="text-sm px-4 py-2 rounded-md border border-[var(--border)] text-[var(--text-dark)] font-semibold">
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
