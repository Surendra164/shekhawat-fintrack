import { getExpenseReportExportRows } from './expenseReportService.js';

export const EXPORT_COLUMNS = Object.freeze([
  ['Expense ID', (row) => row.expenseId, 'text'],
  ['Employee name', (row) => row.employee?.fullName, 'text'],
  ['Employee ID', (row) => row.employee?.employeeId, 'text'],
  ['Department', (row) => row.employee?.department, 'text'],
  ['Designation', (row) => row.employee?.designation, 'text'],
  ['Expense title', (row) => row.title, 'text'],
  ['Category', (row) => row.category, 'text'],
  ['Amount', (row) => row.amount, 'amount'],
  ['Expense date', (row) => row.expenseDate, 'date'],
  ['Vendor', (row) => row.vendor, 'text'],
  ['Payment method', (row) => row.paymentMethod, 'text'],
  ['Receipt number', (row) => row.receiptNumber, 'text'],
  ['Status', (row) => row.status, 'text'],
  ['Description', (row) => row.description, 'text'],
  ['Manager comment', (row) => row.managerComment, 'text'],
  ['Submitted date', (row) => row.submittedAt, 'date'],
  ['Reviewed date', (row) => row.reviewedAt, 'date'],
  ['Bill image URL', (row) => row.billImage?.secureUrl, 'text']
]);

function filenameDate(now) {
  return now.toISOString().slice(0, 10);
}

function csvSafe(value) {
  if (value === null || value === undefined) return '';
  const stringValue = value instanceof Date ? value.toISOString() : String(value);
  const safeValue = /^[\s]*[=+@-]/.test(stringValue) ? `'${stringValue}` : stringValue;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

export function serializeExpenseRowsToCsv(rows) {
  const header = EXPORT_COLUMNS.map(([name]) => csvSafe(name)).join(',');
  const records = rows.map((row) => EXPORT_COLUMNS.map(([, getValue]) => csvSafe(getValue(row))).join(','));
  return `\uFEFF${[header, ...records].join('\r\n')}\r\n`;
}

function xmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function columnName(number) {
  let name = '';
  while (number > 0) {
    const remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

function excelDateSerial(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  return value.getTime() / 86_400_000 + 25569;
}

function textCell(ref, value, style = 0) {
  const content = value === null || value === undefined ? '' : String(value);
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(content)}</t></is></c>`;
}

function cellXml(ref, value, type, header = false) {
  if (header) return textCell(ref, value, 1);
  if (type === 'amount' && typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}" s="2"><v>${value}</v></c>`;
  }
  if (type === 'date' && value instanceof Date) {
    const serial = excelDateSerial(value);
    if (serial !== null) return `<c r="${ref}" s="3"><v>${serial}</v></c>`;
  }
  return textCell(ref, value, 0);
}

function worksheetXml(rows) {
  const headerCells = EXPORT_COLUMNS.map(([name], index) => cellXml(`${columnName(index + 1)}1`, name, 'text', true)).join('');
  const dataRows = rows.map((row, rowIndex) => {
    const cells = EXPORT_COLUMNS.map(([, getValue, type], columnIndex) =>
      cellXml(`${columnName(columnIndex + 1)}${rowIndex + 2}`, getValue(row), type)
    ).join('');
    return `<row r="${rowIndex + 2}">${cells}</row>`;
  }).join('');
  const widths = [26, 24, 18, 20, 20, 32, 18, 16, 16, 24, 20, 20, 16, 40, 40, 22, 22, 48]
    .map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${widths}</cols><sheetData><row r="1">${headerCells}</row>${dataRows}</sheetData><autoFilter ref="A1:R${rows.length + 1}"/></worksheet>`;
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function zipStoredFiles(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const fileName = Buffer.from(name, 'utf8');
    const data = Buffer.from(content, 'utf8');
    const checksum = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034B50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    localParts.push(local, fileName, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014B50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, fileName);
    offset += local.length + fileName.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054B50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

export function createExpenseWorkbook(rows) {
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Expense Report" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml': worksheetXml(rows)
  };
  return zipStoredFiles(files);
}

export async function exportExpenseReportCsv(query, now = new Date()) {
  const rows = await getExpenseReportExportRows(query);
  return {
    filename: `shekhawat-expense-report-${filenameDate(now)}.csv`,
    contentType: 'text/csv; charset=utf-8',
    body: Buffer.from(serializeExpenseRowsToCsv(rows), 'utf8')
  };
}

export async function exportExpenseReportExcel(query, now = new Date()) {
  const rows = await getExpenseReportExportRows(query);
  return {
    filename: `shekhawat-expense-report-${filenameDate(now)}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    body: createExpenseWorkbook(rows)
  };
}
