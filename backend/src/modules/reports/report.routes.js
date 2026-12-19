import PDFDocument from 'pdfkit';
import { Router } from 'express';
import writeXlsx from 'write-excel-file/node';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessFor, orgClock } from '../../services/access.js';
import { toCsv } from '../../utils/csv.js';
import { forbidden } from '../../utils/errors.js';
import { objectId, ok } from '../../utils/http.js';
import { addDays, startOfDay } from '../../utils/time.js';
import { audit } from '../audit/audit.js';
import { Project } from '../projects/project.model.js';
import { TASK_STATUSES } from '../tasks/task.model.js';
import { REPORTS } from './report.service.js';
import mongoose from 'mongoose';

export const reportRoutes = Router();
reportRoutes.use(authenticate);
reportRoutes.get('/', requirePermission('reports.view'), (_req, res) => ok(res, Object.entries(REPORTS).map(([key, { title, group }]) => ({ key, title, group }))));

const asText = (value, type, timeZone) => {
  if (value == null) return '';
  if (type === 'date' || type === 'datetime') return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', ...(type === 'datetime' && { timeStyle: 'short' }), timeZone }).format(value);
  if (type === 'percent') return `${value}%`;
  if (type === 'status') { const s = String(value).replaceAll('_', ' '); return s[0].toUpperCase() + s.slice(1); }
  return String(value);
};

function writePdf(res, { title, note, columns, rows }, { org, now }) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true });
  doc.pipe(res);
  // The built-in PDF fonts only hold Western characters; others would print as symbols.
  const safe = (t) => t.replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
  doc.font('Helvetica-Bold').fontSize(16).text(safe(title)).font('Helvetica').fontSize(9).fillColor('#64748B').text(safe(`${org.name} · ${asText(now, 'datetime', org.timeZone)} · ${rows.length} rows`)).text(safe(note)).moveDown();
  const weight = columns.map((c) => (c.type === 'text' ? 2 : 1));
  const unit = (doc.page.width - 72) / weight.reduce((a, b) => a + b, 0);
  const line = (cells, bold) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor('#0F172A');
    const height = Math.max(...cells.map((t, i) => doc.heightOfString(t, { width: unit * weight[i] - 6 }))) + 6;
    if (doc.y + height > doc.page.height - 48) { doc.addPage(); if (!bold) line(columns.map((c) => safe(c.label)), true); doc.font('Helvetica'); }
    const y = doc.y;
    let x = 36;
    cells.forEach((t, i) => { doc.text(t, x, y + 3, { width: unit * weight[i] - 6 }); x += unit * weight[i]; });
    doc.moveTo(36, y + height).lineTo(doc.page.width - 36, y + height).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
    doc.y = y + height;
  };
  line(columns.map((c) => safe(c.label)), true);
  for (const r of rows.slice(0, 2000)) line(columns.map((c) => safe(asText(r[c.key], c.type, org.timeZone))));
  doc.end();
}

const query = z.object({ format: z.enum(['json', 'csv', 'xlsx', 'pdf']).default('json'), from: z.iso.date().optional(), to: z.iso.date().optional(), project: objectId.optional(), client: objectId.optional(), pod: objectId.optional(), assignee: objectId.optional(), workstream: z.string().max(200).optional(), status: z.enum(TASK_STATUSES).optional() });
reportRoutes.get('/:key', requirePermission('reports.view'), validate({ params: z.object({ key: z.enum(Object.keys(REPORTS)) }), query }), async (req, res) => {
  const { key } = req.valid.params;
  const { format, from, to, client, pod, ...rest } = req.valid.query;
  if (format !== 'json' && !req.permissions['reports.export']) throw forbidden('You cannot export reports.');
  const [access, clock] = await Promise.all([accessFor(req), orgClock(req.user.organization)]);
  const tz = clock.org.timeZone;
  const id = (v) => v && new mongoose.Types.ObjectId(v);
  const filters = { ...rest, project: id(rest.project), assignee: id(rest.assignee), from: from && startOfDay(from, tz), to: to && startOfDay(addDays(to, 1), tz) };
  if (client || pod) filters.projectIds = await Project.distinct('_id', { $and: [access.project, client ? { client } : {}, pod ? { pod } : {}] });
  const report = { key, title: REPORTS[key].title, ...(await REPORTS[key].run({ access, filters, clock, organization: req.user.organization })) };
  if (format === 'json') return ok(res, { ...report, rows: report.rows.slice(0, 1000), total: report.rows.length });

  await audit(req, { action: 'report.exported', module: 'reports', after: { report: key, format, rows: report.rows.length } });
  const { columns, rows } = report;
  res.attachment(`${key}-${clock.todayKey}.${format}`);
  if (format === 'csv') return res.type('text/csv').send(toCsv(columns.map((c) => c.label), rows.map((r) => columns.map((c) => (['number', 'percent'].includes(c.type) ? r[c.key] : asText(r[c.key], c.type, tz))))));
  if (format === 'pdf') { res.type('application/pdf'); return writePdf(res, report, clock); }
  const cell = (value, type) => (value == null ? null : type === 'number' || type === 'percent' ? { value: Number(value), type: Number } : type === 'date' || type === 'datetime' ? { value: new Date(value), type: Date, format: type === 'date' ? 'dd mmm yyyy' : 'dd mmm yyyy hh:mm' } : { value: asText(value, type, tz), type: String });
  const data = [columns.map((c) => ({ value: c.label + (c.type === 'percent' ? ' (%)' : ''), fontWeight: 'bold', type: String })), ...rows.map((r) => columns.map((c) => cell(r[c.key], c.type)))];
  const buffer = await writeXlsx(data, { columns: columns.map((c) => ({ width: c.type === 'text' ? 28 : 14 })), sheet: 'Report', stickyRowsCount: 1 }).toBuffer();
  return res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(buffer);
});
