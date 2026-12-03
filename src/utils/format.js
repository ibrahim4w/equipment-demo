// تنسيق الأرقام في كل الشاشات من مكان واحد (كان متكرر في 6 ملفات).

// رقم عادي: لحد digits كسور، من غير أصفار زيادة (1,250.5)
export const num = (n, digits = 2) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: digits })

// مبلغ: دايمًا كسرين (1,250.50)
export const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
