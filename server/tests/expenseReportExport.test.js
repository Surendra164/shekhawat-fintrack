import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import { ROLES } from '../src/constants/roles.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { expenseReportExportQuerySchema } from '../src/validators/expenseReportValidator.js';
import { exportExpenseReportCsvController, exportExpenseReportExcelController } from '../src/controllers/expenseReportController.js';
import {
  createExpenseWorkbook,
  exportExpenseReportCsv,
  exportExpenseReportExcel,
  serializeExpenseRowsToCsv
} from '../src/services/expenseReportExportService.js';

const originalAggregate = Expense.aggregate;
afterEach(() => { Expense.aggregate = originalAggregate; });

const exampleRow = {
  expenseId: 'expense-id-1',
  title: '=2+3, "quoted"\nnext line',
  category: 'TRAVEL',
  amount: 1250.5,
  expenseDate: new Date('2026-12-01T09:30:00.000Z'),
  description: '+cmd|danger',
  vendor: 'ACME, Inc.',
  paymentMethod: 'CARD',
  receiptNumber: '@receipt',
  status: 'REJECTED',
  submittedAt: new Date('2026-12-02T10:00:00.000Z'),
  reviewedAt: new Date('2026-12-03T11:00:00.000Z'),
  managerComment: '-review',
  billImage: { secureUrl: 'https://res.cloudinary.com/example/image/upload/bill.jpg', metadata: { format: 'jpg' }, publicId: 'must-not-export' },
  employee: { fullName: '=HYPERLINK("x")', employeeId: 'EMP-1', department: 'Finance', designation: 'Analyst', password: 'hidden' }
};

function mockAggregate(result) {
  let pipeline;
  Expense.aggregate = (value) => {
    pipeline = value;
    return Promise.resolve(result);
  };
  return () => pipeline;
}

function extractStoredZipEntries(buffer) {
  const entries = new Map();
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034B50) {
    const method = buffer.readUInt16LE(offset + 8);
    assert.equal(method, 0, 'the generated workbook uses valid stored ZIP entries');
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = buffer.toString('utf8', nameStart, nameStart + nameLength);
    const dataStart = nameStart + nameLength + extraLength;
    entries.set(name, buffer.toString('utf8', dataStart, dataStart + size));
    offset = dataStart + size;
  }
  return entries;
}

test('export authorization permits ADMIN and MANAGER, rejects USER, and requires authentication', () => {
  const middleware = authorizeRoles(ROLES.ADMIN, ROLES.MANAGER);
  for (const role of [ROLES.ADMIN, ROLES.MANAGER]) {
    let called = false;
    middleware({ user: { role } }, null, (error) => { assert.equal(error, undefined); called = true; });
    assert.equal(called, true);
  }
  let forbidden;
  middleware({ user: { role: ROLES.USER } }, null, (error) => { forbidden = error; });
  assert.equal(forbidden.statusCode, 403);
  let unauthenticated;
  middleware({}, null, (error) => { unauthenticated = error; });
  assert.equal(unauthenticated.statusCode, 401);
});

test('export query accepts shared filters, rejects pagination, invalid values and unknown keys', () => {
  const query = expenseReportExportQuerySchema.parse({
    startDate: '2026-12-01', endDate: '2026-12-07', employeeId: ' EMP-1 ', department: ' Finance ', category: 'TRAVEL', status: 'REJECTED'
  });
  assert.equal(query.employeeId, 'EMP-1');
  assert.equal(query.department, 'Finance');
  for (const invalid of [
    { startDate: '2026-02-30' }, { startDate: '2026-12-08', endDate: '2026-12-01' },
    { category: 'INVALID' }, { status: 'DONE' }, { page: '1' }, { userId: 'other' }, { $where: 'true' }
  ]) assert.equal(expenseReportExportQuerySchema.safeParse(invalid).success, false);
});

test('CSV contains the requested headers and values with correct headers and dated filename', async () => {
  mockAggregate([exampleRow]);
  const file = await exportExpenseReportCsv({}, new Date('2026-12-07T00:00:00Z'));
  assert.equal(file.contentType, 'text/csv; charset=utf-8');
  assert.equal(file.filename, 'shekhawat-expense-report-2026-12-07.csv');
  const csv = file.body.toString('utf8');
  for (const heading of ['Expense ID', 'Employee name', 'Employee ID', 'Department', 'Designation', 'Expense title', 'Category', 'Amount', 'Expense date', 'Vendor', 'Payment method', 'Receipt number', 'Status', 'Description', 'Manager comment', 'Submitted date', 'Reviewed date', 'Bill image URL']) {
    assert.ok(csv.includes(`"${heading}"`));
  }
  assert.ok(csv.includes('https://res.cloudinary.com/example/image/upload/bill.jpg'));
  assert.ok(!csv.includes('must-not-export'));
  assert.ok(!csv.includes('hidden'));
});

test('CSV safely quotes special characters and neutralizes formula-like untrusted text', () => {
  const csv = serializeExpenseRowsToCsv([exampleRow]);
  assert.ok(csv.includes('"\'=2+3, ""quoted""\nnext line"'));
  assert.ok(csv.includes('"\'+cmd|danger"'));
  assert.ok(csv.includes('"\'@receipt"'));
  assert.ok(csv.includes('"\'-review"'));
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'));
  assert.ok(csv.includes('"ACME, Inc."'));
});

test('CSV controller sends attachment headers and a complete unpaginated dataset', async () => {
  const rows = Array.from({ length: 105 }, (_, index) => ({ ...exampleRow, expenseId: `id-${index}` }));
  const getPipeline = mockAggregate(rows);
  let statusCode;
  let headers;
  let response;
  let failure;
  await exportExpenseReportCsvController(
    { validated: { query: { startDate: new Date('2026-12-01T00:00:00Z') } } },
    {
      set: (value) => { headers = value; },
      status: (value) => { statusCode = value; return { send: (body) => { response = body; } }; }
    },
    (error) => { failure = error; }
  );
  assert.equal(failure, undefined);
  assert.equal(statusCode, 200);
  assert.equal(headers['Content-Type'], 'text/csv; charset=utf-8');
  assert.match(headers['Content-Disposition'], /attachment; filename="shekhawat-expense-report-\d{4}-\d{2}-\d{2}\.csv"/);
  assert.ok(response.toString('utf8').includes('id-104'));
  assert.equal(getPipeline().at(-1).$limit, 10_001);
  assert.equal(getPipeline().some((stage) => stage.$skip || stage.$merge || stage.$out), false);
});

test('export pipeline applies the supported filters and safe employee and bill image projection', async () => {
  const getPipeline = mockAggregate([]);
  await exportExpenseReportCsv(expenseReportExportQuerySchema.parse({
    startDate: '2026-12-01', endDate: '2026-12-07', employeeId: 'EMP-1', department: 'Finance', category: 'TRAVEL', status: 'REJECTED'
  }));
  const pipeline = getPipeline();
  assert.equal(pipeline[0].$match.expenseDate.$gte.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(pipeline[0].$match.expenseDate.$lt.toISOString(), '2026-12-08T00:00:00.000Z');
  assert.equal(pipeline[0].$match.category, 'TRAVEL');
  assert.equal(pipeline[0].$match.status, 'REJECTED');
  const lookup = pipeline.find((stage) => stage.$lookup).$lookup;
  assert.equal(lookup.pipeline[1].$match.employeeId, 'EMP-1');
  assert.equal(lookup.pipeline[2].$match.department, 'Finance');
  assert.deepEqual(lookup.pipeline.at(-1).$project, { _id: 0, fullName: 1, employeeId: 1, department: 1, designation: 1 });
  const projection = pipeline.find((stage) => stage.$project).$project;
  assert.deepEqual(projection.billImage.$cond[1], {
    secureUrl: '$billImage.secureUrl', metadata: { $ifNull: ['$billImage.metadata', null] }
  });
});

test('Excel export returns a valid named workbook with formatted columns and formula-safe inline text', async () => {
  mockAggregate([exampleRow]);
  const file = await exportExpenseReportExcel({}, new Date('2026-12-07T00:00:00Z'));
  assert.equal(file.contentType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(file.filename, 'shekhawat-expense-report-2026-12-07.xlsx');
  assert.equal(file.body.readUInt32LE(0), 0x04034B50);
  const entries = extractStoredZipEntries(file.body);
  const workbook = entries.get('xl/workbook.xml');
  const sheet = entries.get('xl/worksheets/sheet1.xml');
  const styles = entries.get('xl/styles.xml');
  assert.ok(workbook.includes('name="Expense Report"'));
  for (const heading of ['Expense ID', 'Employee name', 'Employee ID', 'Department', 'Designation', 'Expense title', 'Category', 'Amount', 'Expense date', 'Vendor', 'Payment method', 'Receipt number', 'Status', 'Description', 'Manager comment', 'Submitted date', 'Reviewed date', 'Bill image URL']) {
    assert.ok(sheet.includes(heading));
  }
  assert.ok(sheet.includes('t="inlineStr"><is><t xml:space="preserve">=HYPERLINK'));
  assert.ok(sheet.includes('s="2"><v>1250.5</v>'));
  assert.ok(sheet.includes('s="3"><v>'));
  assert.ok(styles.includes('&quot;₹&quot;#,##0.00'));
  assert.ok(!sheet.includes('<f>'));
});

test('Excel controller returns XLSX download headers and empty exports retain headers', async () => {
  mockAggregate([]);
  let headers;
  let response;
  await exportExpenseReportExcelController(
    { validated: { query: {} } },
    { set: (value) => { headers = value; }, status: () => ({ send: (body) => { response = body; } }) },
    (error) => { throw error; }
  );
  assert.equal(headers['Content-Type'], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.match(headers['Content-Disposition'], /attachment; filename="shekhawat-expense-report-\d{4}-\d{2}-\d{2}\.xlsx"/);
  const sheet = extractStoredZipEntries(response).get('xl/worksheets/sheet1.xml');
  assert.ok(sheet.includes('<row r="1">'));
  assert.ok(!sheet.includes('<row r="2">'));

  mockAggregate([]);
  const csv = await exportExpenseReportCsv({}, new Date('2026-12-07T00:00:00Z'));
  assert.equal(csv.body.toString('utf8').split('\r\n').length, 2);
});

test('oversized exports fail instead of silently truncating, and pipelines perform no writes', async () => {
  const getPipeline = mockAggregate(Array.from({ length: 10_001 }, () => exampleRow));
  await assert.rejects(exportExpenseReportCsv({}), { statusCode: 413 });
  assert.equal(getPipeline().at(-1).$limit, 10_001);
  assert.equal(getPipeline().some((stage) => stage.$out || stage.$merge), false);
});

test('export generation failures are passed to centralized error middleware', async () => {
  mockAggregate(Array.from({ length: 10_001 }, () => exampleRow));
  let forwardedError;
  await exportExpenseReportCsvController(
    { validated: { query: {} } },
    { set() { throw new Error('response should not be written for an oversized export'); } },
    (error) => { forwardedError = error; }
  );
  assert.equal(forwardedError.statusCode, 413);
  assert.match(forwardedError.message, /10,000 row limit/);
});

test('Excel workbook generator can create an empty workbook with all column headings', () => {
  const sheet = extractStoredZipEntries(createExpenseWorkbook([])).get('xl/worksheets/sheet1.xml');
  assert.ok(sheet.includes('<row r="1">'));
  assert.ok(sheet.includes('Expense title'));
  assert.ok(sheet.includes('<autoFilter ref="A1:R1"/>'));
});
