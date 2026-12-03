import html2canvas from 'html2canvas'
import jsPDF from 'jspdf'

// بياخد أي عنصر DOM (زي جدول الكشف) ويصوّره ويحوّله لملف PDF قابل للتحميل.
// بنستخدم لقطة شاشة (canvas) بدل رسم النص مباشرة عشان نتجنب مشاكل خطوط
// اللغة العربية والاتجاه (RTL) في مكتبات PDF العادية.
export async function exportElementToPdf(element, filename) {
  if (!element) return

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
  })

  const imgData = canvas.toDataURL('image/png')

  // A4 بالمليمتر
  const pageWidth = 210
  const pageHeight = 297
  const margin = 8
  const usableWidth = pageWidth - margin * 2

  const imgWidthMm = usableWidth
  const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width

  const pdf = new jsPDF('p', 'mm', 'a4')

  if (imgHeightMm <= pageHeight - margin * 2) {
    pdf.addImage(imgData, 'PNG', margin, margin, imgWidthMm, imgHeightMm)
  } else {
    // الصورة أطول من صفحة واحدة - نقسّمها على أكتر من صفحة
    let heightLeftMm = imgHeightMm
    let positionMm = margin
    const pageContentHeight = pageHeight - margin * 2

    // نحول ملم لبكسل في الصورة الأصلية عشان نقص الصورة صح لكل صفحة
    const pxPerMm = canvas.width / imgWidthMm

    let renderedHeightMm = 0
    while (heightLeftMm > 0) {
      const sliceHeightMm = Math.min(pageContentHeight, heightLeftMm)
      const sliceCanvas = document.createElement('canvas')
      sliceCanvas.width = canvas.width
      sliceCanvas.height = sliceHeightMm * pxPerMm
      const ctx = sliceCanvas.getContext('2d')
      ctx.drawImage(
        canvas,
        0,
        renderedHeightMm * pxPerMm,
        canvas.width,
        sliceCanvas.height,
        0,
        0,
        canvas.width,
        sliceCanvas.height
      )
      const sliceData = sliceCanvas.toDataURL('image/png')

      if (renderedHeightMm > 0) pdf.addPage()
      pdf.addImage(sliceData, 'PNG', margin, margin, imgWidthMm, sliceHeightMm)

      renderedHeightMm += sliceHeightMm
      heightLeftMm -= sliceHeightMm
    }
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`)
}
