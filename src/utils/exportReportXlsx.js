// تصدير جدول التقرير لملف Excel بسيط (RTL): عنوان + الفترة + الجدول + صف الإجمالي.
// بنفصل بناء الملف (buildReportWorkbook) عن التحميل (exportReportXlsx) عشان يتجرّب لوحده.

const NAVY = 'FF0B1E3D'
const LIGHT = 'FFF4F6FA'
const TOTAL = 'FFFFE9DC'
const BORDER = { style: 'thin', color: { argb: 'FFC5CCDA' } }
const ALL_BORDERS = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER }
const MONEY = '#,##0.00;[Red]-#,##0.00'
const MONEY_DASH = '#,##0.00;[Red]-#,##0.00;"-"'
const INT = '#,##0'

/**
 * columns: [{ header, key, width, type: 'text' | 'money' | 'detail' }]
 *   money  = رقم بصفر ظاهر (الأرصدة)    detail = رقم بشرطة بدل الصفر (الحركة)    int = رقم صحيح (عدد أيام / نقلات)
 * rows:    [{ [key]: value }]
 * totals:  { [key]: number } (اختياري) — صف إجمالي في الآخر
 * opts:    { title, subtitle, sheetName }
 */
function addReportSheet(wb, columns, rows, totals, opts = {}) {
  const ws = wb.addWorksheet(opts.sheetName || 'التقرير', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  })
  ws.columns = columns.map((c) => ({ key: c.key, width: c.width || 14 }))
  const lastCol = columns.length

  // عنوان + فترة
  const title = ws.addRow([opts.title || 'التقرير'])
  ws.mergeCells(1, 1, 1, lastCol)
  title.height = 26
  title.getCell(1).font = { name: 'Arial', size: 15, bold: true, color: { argb: NAVY } }
  title.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' }

  const sub = ws.addRow([opts.subtitle || ''])
  ws.mergeCells(2, 1, 2, lastCol)
  sub.getCell(1).font = { name: 'Arial', size: 11, color: { argb: 'FF566079' } }
  sub.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' }

  // رأس الجدول
  const header = ws.addRow(columns.map((c) => c.header))
  header.height = 30
  header.eachCell((c) => {
    c.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    c.border = ALL_BORDERS
  })

  rows.forEach((r, i) => {
    const row = ws.addRow(columns.map((c) => (r[c.key] === undefined ? null : r[c.key])))
    row.height = 22
    row.eachCell({ includeEmpty: true }, (c, col) => {
      const def = columns[col - 1]
      c.font = { name: 'Arial', size: 11, bold: def.key === 'name' || def.key === 'end' }
      c.alignment = { horizontal: def.type === 'text' && def.key !== 'name' ? 'right' : 'center', vertical: 'middle', wrapText: def.type === 'text' }
      c.border = ALL_BORDERS
      if (i % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } }
      if (def.type === 'money') c.numFmt = MONEY
      if (def.type === 'detail') c.numFmt = MONEY_DASH
      if (def.type === 'int') c.numFmt = INT
    })
  })

  if (totals) {
    const row = ws.addRow(columns.map((c, idx) => (idx === 0 ? 'الإجمالي' : totals[c.key] === undefined ? null : totals[c.key])))
    row.height = 24
    row.eachCell({ includeEmpty: true }, (c, col) => {
      const def = columns[col - 1]
      c.font = { name: 'Arial', size: 11, bold: true }
      c.alignment = { horizontal: 'center', vertical: 'middle' }
      c.border = ALL_BORDERS
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL } }
      if (def.type === 'money' || def.type === 'detail') c.numFmt = MONEY
      if (def.type === 'int') c.numFmt = INT
    })
  }
  return ws
}

/**
 * opts.extraSheets (اختياري): شيتات زيادة في نفس الملف — [{ columns, rows, totals, title, subtitle, sheetName }]
 */
export async function buildReportWorkbook(columns, rows, totals, opts = {}) {
  const mod = await import('exceljs')
  const ExcelJS = mod.default || mod

  const wb = new ExcelJS.Workbook()
  wb.creator = 'نظام إدارة المقاولات المتكامل'
  addReportSheet(wb, columns, rows, totals, opts)
  ;(opts.extraSheets || []).forEach((sh) => addReportSheet(wb, sh.columns, sh.rows, sh.totals, sh))

  return wb.xlsx.writeBuffer()
}

export async function exportReportXlsx(columns, rows, totals, opts = {}) {
  const buffer = await buildReportWorkbook(columns, rows, totals, opts)
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = opts.filename || 'التقرير.xlsx'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
