// بيحوّل رقم مصري محلي (01xxxxxxxxx) لصيغة دولية (2011xxxxxxxx) اللي واتساب محتاجها.
// لو الرقم مكتوب بصيغة دولية بالفعل أو فاضي، بيسيبه زي ما هو (أو يرجع فاضي).
function normalizePhone(phone) {
  if (!phone) return ''
  const digits = phone.replace(/[^\d]/g, '')
  if (digits.startsWith('01') && digits.length === 11) return '2' + digits
  if (digits.startsWith('201')) return digits
  return digits
}

// بيبني لينك واتساب فيه رسالة جاهزة. لو الرقم مش متوفر، بيرجع لينك عام
// (واتساب هيطلب من المستخدم يختار جهة الاتصال بنفسه بدل ما يكون محدد مسبقًا).
export function buildWhatsappLink(phone, message) {
  const normalized = normalizePhone(phone)
  const encodedMessage = encodeURIComponent(message)
  return normalized
    ? `https://wa.me/${normalized}?text=${encodedMessage}`
    : `https://wa.me/?text=${encodedMessage}`
}
