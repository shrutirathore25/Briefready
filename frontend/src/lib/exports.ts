import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx'
import { jsPDF } from 'jspdf'

/** Safe file name from a brief title. */
export const fileSafe = (s: string) =>
  (s || 'brief').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'brief'

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Remove the Markdown marks so the export reads cleanly. */
const clean = (s: string) =>
  s.replace(/\*\*/g, '').replace(/^>\s?/, '').replace(/^_(.*)_$/, '$1').replace(/_\(/g, '(').replace(/\)_/g, ')')

/** True when the text has letters the built-in PDF font cannot draw (for example Hindi). */
export const hasNonLatin = (s: string) => /[^\u0000-\u00FF\u2018-\u201D\u2013\u2014\u2022\u2026]/.test(s)

export async function makeDocx(md: string): Promise<Blob> {
  const kids: Paragraph[] = []
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim()) continue
    if (line.startsWith('# ')) {
      kids.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(clean(line.slice(2)))] }))
    } else if (line.startsWith('## ')) {
      kids.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 240 }, children: [new TextRun(clean(line.slice(3)))] }))
    } else if (/^[-*]\s/.test(line)) {
      kids.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun(clean(line.slice(2)))] }))
    } else {
      kids.push(new Paragraph({ children: [new TextRun(clean(line))] }))
    }
  }
  if (kids.length === 0) kids.push(new Paragraph({ children: [new TextRun('(empty brief)')] }))
  return Packer.toBlob(new Document({ sections: [{ children: kids }] }))
}

export async function makePdf(md: string): Promise<Blob> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = 180
  const left = 15
  let y = 20
  const room = (n: number) => { if (y + n > 282) { doc.addPage(); y = 20 } }
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim()) { y += 2; continue }
    const head = line.startsWith('## ') ? 2 : line.startsWith('# ') ? 1 : 0
    const body = head ? line.slice(head + 1) : /^[-*]\s/.test(line) ? '\u2022 ' + line.slice(2) : line
    const text = clean(body).replace(/[^\u0000-\u00FF\u2018-\u201D\u2013\u2014\u2022\u2026]/g, '?')
    doc.setFont('helvetica', head ? 'bold' : 'normal')
    doc.setFontSize(head === 1 ? 18 : head === 2 ? 13 : 10.5)
    const wrapped = doc.splitTextToSize(text, W) as string[]
    for (const w of wrapped) {
      room(7)
      doc.text(w, left, y)
      y += head === 1 ? 9 : head === 2 ? 7 : 5.5
    }
    if (head) y += 1
  }
  return doc.output('blob')
}