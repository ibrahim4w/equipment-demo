import Attachments from '../common/Attachments';
import { money } from '../../utils/format'
import { canEditOperation, EDIT_WINDOW_DAYS } from '../../utils/editWindow';
import { fmtRate } from '../../utils/rates';
import { useBasisInfo, opBasisLabel } from '../../utils/equipmentBases';

export default function OperationDetail({
  operation,
  currentUser,
  onClose,
  onEdit,
}) {
  const basisInfo = useBasisInfo();
  if (!operation) return null;

  const isManager = currentUser.role === "manager";
  const canEdit = canEditOperation(operation, currentUser);
  // عملية بتاعته بس أقدم من الأسبوع: بنقوله ليه مفيش تعديل
  const lockedByAge = !isManager && operation.created_by === currentUser.id && !canEdit;

  // لو السعر اتعدّل بأثر رجعي بنوضّح السعر القديم جنب الجديد
  const withOld = (shown, current) =>
    operation.price_before_change != null && Number(operation.price_before_change) !== Number(current)
      ? `${shown} (كان ${fmtRate(operation.price_before_change)})`
      : shown;

  const allRows = [
    { label: "رقم العملية", value: operation.id, managerOnly: false },
    { label: "سجّلها", value: operation.creator_name || "—", managerOnly: false },
    { label: "التاريخ", value: operation.operation_date, managerOnly: false },
    { label: "نوع العملية", value: operation.operation_type, managerOnly: false },
    { label: "كود المورد", value: operation.suppliers?.code || "—", managerOnly: false },
    { label: "اسم المورد", value: operation.suppliers?.name || "—", managerOnly: false },
    { label: "كود العميل", value: operation.clients?.code || "—", managerOnly: false },
    { label: "اسم العميل", value: operation.clients?.name || "—", managerOnly: false },
    { label: "كود المعدة", value: operation.equipment?.code || "—", managerOnly: false },
    { label: "نوع المعدة", value: operation.equipment?.type ? `${operation.equipment.type}${opBasisLabel(operation, basisInfo) ? ` (${opBasisLabel(operation, basisInfo)})` : ""}` : "—", managerOnly: false },
    ...(operation.haul_routes?.name ? [{ label: "الوجهة", value: operation.haul_routes.name, managerOnly: false }] : []),
    { label: "عدد الساعات/النقلات", value: operation.hours ?? "—", managerOnly: false },
    { label: "عدد النقلات", value: operation.trip_count ?? "—", managerOnly: false },
    { label: "تكعيب النقلة (م³)", value: operation.cubic_capacity_used ?? "—", managerOnly: false },
    ...(operation.total_meters != null ? [{ label: "إجمالي الأمتار", value: operation.total_meters, managerOnly: false }] : []),
    { label: "سعر الساعة", value: operation.hourly_rate_used != null ? withOld(fmtRate(operation.hourly_rate_used), operation.hourly_rate_used) : "—", managerOnly: true },
    ...(operation.meter_price_used != null ? [{ label: "سعر المتر", value: withOld(operation.meter_price_used, operation.meter_price_used), managerOnly: true }] : []),
    { label: "قيمة التشغيل", value: operation.operation_value ?? "—", managerOnly: true },
    { label: "كمية السولار", value: operation.fuel_liters ?? "—", managerOnly: false },
    { label: "سعر اللتر", value: operation.fuel_price_used != null ? withOld(operation.fuel_price_used, operation.fuel_price_used) : "—", managerOnly: true },
    { label: "قيمة السولار", value: operation.fuel_value ?? "—", managerOnly: true },
    { label: "الدفعة", value: operation.advance_amount ?? "—", managerOnly: true },
    { label: "البيان", value: operation.notes || "—", managerOnly: false },
    // النسبة بتتغيّر من الإعدادات، فمش بنكتبها ثابتة في الاسم
    { label: "الضريبة المخصومة", value: operation.tax_value ?? "—", managerOnly: true },
    ...(operation.tax_exempt ? [{ label: "الضريبة", value: "معفى", managerOnly: true }] : []),
  ];

  const rows = allRows.filter((r) => !r.managerOnly || isManager);

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex justify-between items-center mb-5">
            <h3 className="text-lg font-bold text-[var(--text-dark)]">تفاصيل العملية</h3>
            <button
              onClick={onClose}
              className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none"
            >
              ×
            </button>
          </div>

          <div className="rounded-md border border-[var(--border)] overflow-hidden">
            <table className="w-full text-sm border-separate border-spacing-0">
              <tbody>
                {rows.map((r, i) => (
                  <tr
                    key={i}
                    className={
                      i % 2 === 0 ? "bg-[var(--bg-light)]/70" : "bg-transparent"
                    }
                  >
                    <td className="px-4 py-3 text-[var(--muted)] font-medium border-l border-[var(--border)] w-2/5">
                      {r.label}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-dark)] font-semibold">
                      {r.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isManager && (
            <div className="flex justify-between items-center mt-4 px-4 py-3.5 bg-[var(--bg-light)] border border-[var(--border)] rounded-md">
              <span className="text-[var(--muted)] font-semibold text-sm">
                صافي المستحق
              </span>
              {operation.net_amount < 0 ? (
                <span className="text-red-600 font-bold text-base">
                  {operation.net_amount != null ? money(operation.net_amount) : null}
                </span>
              ) : (
                <span className="text-green-600 font-bold text-base">
                  {operation.net_amount != null ? money(operation.net_amount) : null}
                </span>
              )}
            </div>
          )}

          <Attachments operationId={operation.id} currentUser={currentUser} />

          {lockedByAge && (
            <p className="mt-4 text-xs text-center text-[var(--muted)]">
              مينفعش تعدّل عملية أقدم من {EDIT_WINDOW_DAYS} يوم — كلّم مدير النظام لو محتاج تغيير.
            </p>
          )}
          {canEdit && (
            <button
              onClick={onEdit}
              className="w-full mt-4 py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors"
            >
              تعديل العملية
            </button>
          )}
        </div>
      </div>
    </div>
  );
}