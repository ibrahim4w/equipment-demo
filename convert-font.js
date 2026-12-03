import fs from 'fs'

const fontBuffer = fs.readFileSync('./src/fonts/Amiri-Regular.ttf')
const base64 = fontBuffer.toString('base64')

const output = `export const AmiriRegularBase64 = "${base64}";\n`

fs.writeFileSync('./src/lib/amiriFont.js', output)
console.log('تم إنشاء ملف الخط بنجاح')