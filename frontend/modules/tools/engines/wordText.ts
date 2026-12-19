import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="' + mime + '.main+xml"/></Types>'
const relationships = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'

function escapeText(text: string) {
  return text.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function wordTextFile(pages: string[]) {
  const paragraphs = pages.map((page, pageIndex) => page.split('\n').map((line, i) => {
    const pageBreak = pageIndex > 0 && i === 0 ? '<w:pPr><w:pageBreakBefore/></w:pPr>' : ''
    return '<w:p>' + pageBreak + '<w:r><w:t xml:space="preserve">' + escapeText(line) + '</w:t></w:r></w:p>'
  }).join('')).join('')
  const document = '<w:document xmlns:w="' + ns + '"><w:body>' + paragraphs + '<w:sectPr/></w:body></w:document>'
  const bytes = zipSync({
    '[Content_Types].xml': strToU8(types),
    '_rels/.rels': strToU8(relationships),
    'word/document.xml': strToU8(document),
  })
  const saved = unzipSync(bytes)
  const xml = new DOMParser().parseFromString(strFromU8(saved['word/document.xml']), 'application/xml')
  if (xml.documentElement.namespaceURI !== ns || xml.getElementsByTagNameNS(ns, 'pageBreakBefore').length !== pages.length - 1)
    throw new Error('Word document validation failed.')
  return new File([new Uint8Array(bytes)], 'editable-text.docx', { type: mime })
}
