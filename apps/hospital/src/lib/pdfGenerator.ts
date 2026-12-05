import type { ClinicalReport } from '@dht/types';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import { resolvePatientIdType } from '@/lib/clinicalHelpers';
import {
  translateCondition,
  translateFrequency,
  translateGender,
  translateRiskLevel,
} from '@/i18n/messages';
import { DEMO_STAFF_HINTS, buildLocalClinicalReport, type ExtendedPatient } from './demoData';

/**
 * Pure TypeScript PDF 1.4 Generator (Zero external network/package dependencies).
 * - Synchronous Type1 Helvetica vector builder for ASCII English reports & Node verification.
 * - Browser HiDPI 2x HTML5 <canvas> -> DCTDecode JPEG -> valid multi-page %PDF-1.4 builder
 *   for true Arabic Unicode / RTL rendering using IBM Plex Sans Arabic.
 */

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 42;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

const CANVAS_SCALE = 2;
const CANVAS_W = Math.round(PAGE_W * CANVAS_SCALE); // 1191
const CANVAS_H = Math.round(PAGE_H * CANVAS_SCALE); // 1684

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function sanitizeAscii(input: unknown): string {
  const str = String(input ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2022\u25CF]/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return str || '-';
}

function pdfEscape(text: string): string {
  return sanitizeAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizeAscii(text);
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    if (!line) {
      line = w;
    } else if (line.length + 1 + w.length <= maxChars) {
      line += ' ' + w;
    } else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

class PdfDocBuilder {
  private pages: string[][] = [[]];
  private y = PAGE_H - 42;
  private patientName: string;
  private reportId: string;

  constructor(patientName: string, reportId: string) {
    this.patientName = patientName;
    this.reportId = reportId;
  }

  private get cmds(): string[] {
    return this.pages[this.pages.length - 1];
  }

  ensureSpace(neededHeight: number) {
    if (this.y - neededHeight < 52) {
      this.pages.push([]);
      this.y = PAGE_H - 52;
      this.drawTopMiniHeader();
    }
  }

  private drawTopMiniHeader() {
    this.cmds.push(`0.89 0.91 0.94 RG 0.8 w ${MARGIN_X} ${PAGE_H - 36} m ${PAGE_W - MARGIN_X} ${PAGE_H - 36} l S`);
    this.drawRawText(MARGIN_X, PAGE_H - 28, `DHT CLINICAL REPORT - ${this.patientName}`, 'F2', 8.5, [0.39, 0.45, 0.55]);
    this.drawRawText(PAGE_W - 155, PAGE_H - 28, `Ref: ${this.reportId}`, 'F1', 8.5, [0.39, 0.45, 0.55]);
    this.y = PAGE_H - 56;
  }

  drawBanner(report: ClinicalReport) {
    const bannerH = 68;
    const topY = PAGE_H - 30;
    const bottomY = topY - bannerH;
    this.cmds.push(`0.08 0.50 0.24 rg ${MARGIN_X} ${bottomY} ${CONTENT_W} ${bannerH} re f`);
    this.drawRawText(MARGIN_X + 16, topY - 24, 'DHT DIGITAL HEALTH TWIN', 'F2', 16, [1, 1, 1]);
    this.drawRawText(
      MARGIN_X + 16,
      topY - 40,
      `${report.hospitalName} | AI Clinical Assessment & Patient Summary`,
      'F1',
      9.5,
      [0.86, 0.99, 0.91]
    );
    this.drawRawText(
      MARGIN_X + 16,
      topY - 56,
      `Report ID: ${report.id}   |   Generated: ${new Date(report.generatedAt).toLocaleString()}   |   Clinician: ${report.generatedBy}`,
      'F1',
      8.2,
      [0.86, 0.99, 0.91]
    );
    this.y = bottomY - 18;
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(28);
    this.cmds.push(`0.94 0.99 0.96 rg ${MARGIN_X} ${this.y - 16} ${CONTENT_W} 20 re f`);
    this.cmds.push(`0.13 0.77 0.37 rg ${MARGIN_X} ${this.y - 16} 4 20 re f`);
    this.drawRawText(MARGIN_X + 10, this.y - 10, title.toUpperCase(), 'F2', 9.5, [0.08, 0.42, 0.2]);
    this.y -= 28;
  }

  drawKeyValueGrid(pairs: [string, string][]) {
    const colW = CONTENT_W / 2;
    for (let i = 0; i < pairs.length; i += 2) {
      this.ensureSpace(18);
      const [k1, v1] = pairs[i];
      this.drawRawText(MARGIN_X + 4, this.y, `${k1}:`, 'F2', 9, [0.28, 0.33, 0.41]);
      this.drawRawText(MARGIN_X + 96, this.y, v1, 'F1', 9, [0.06, 0.09, 0.16]);

      if (pairs[i + 1]) {
        const [k2, v2] = pairs[i + 1];
        this.drawRawText(MARGIN_X + colW + 4, this.y, `${k2}:`, 'F2', 9, [0.28, 0.33, 0.41]);
        this.drawRawText(MARGIN_X + colW + 96, this.y, v2, 'F1', 9, [0.06, 0.09, 0.16]);
      }
      this.y -= 15;
    }
    this.y -= 6;
  }

  drawRiskBox(report: ClinicalReport) {
    this.ensureSpace(48);
    const boxH = 40;
    const isCrit = report.riskLevel === 'critical' || report.riskLevel === 'high';
    const bg: [number, number, number] = isCrit ? [0.99, 0.95, 0.95] : [0.94, 0.99, 0.96];
    const accent: [number, number, number] = isCrit ? [0.86, 0.15, 0.15] : [0.08, 0.50, 0.24];

    this.cmds.push(`${bg[0]} ${bg[1]} ${bg[2]} rg ${MARGIN_X} ${this.y - boxH + 10} ${CONTENT_W} ${boxH} re f`);
    this.cmds.push(`${accent[0]} ${accent[1]} ${accent[2]} rg ${MARGIN_X} ${this.y - boxH + 10} 5 ${boxH} re f`);

    this.drawRawText(
      MARGIN_X + 14,
      this.y - 6,
      `OVERALL CLINICAL RISK: ${report.riskLevel.toUpperCase()} (${Math.round(report.overallRiskScore * 100)}%)   |   HEALTH SCORE: ${report.healthScore}/100`,
      'F2',
      10,
      accent
    );
    this.drawRawText(
      MARGIN_X + 14,
      this.y - 21,
      `Engine: ${report.sourceModel}`,
      'F1',
      8.5,
      [0.28, 0.33, 0.41]
    );
    this.y -= boxH + 8;
  }

  drawParagraph(text: string, fontSize = 9.3, color: [number, number, number] = [0.12, 0.16, 0.23]) {
    const lines = wrapText(text, 92);
    for (const line of lines) {
      this.ensureSpace(14);
      this.drawRawText(MARGIN_X + 4, this.y, line, 'F1', fontSize, color);
      this.y -= 13.5;
    }
    this.y -= 5;
  }

  drawBullets(items: string[]) {
    for (const item of items) {
      const lines = wrapText(item, 86);
      lines.forEach((line, idx) => {
        this.ensureSpace(14);
        const prefix = idx === 0 ? '* ' : '  ';
        this.drawRawText(MARGIN_X + 8, this.y, `${prefix}${line}`, 'F1', 9.2, [0.12, 0.16, 0.23]);
        this.y -= 13.5;
      });
    }
    this.y -= 6;
  }

  drawTable(headers: string[], colWidths: number[], rows: string[][]) {
    this.ensureSpace(34);
    this.cmds.push(`0.95 0.96 0.98 rg ${MARGIN_X} ${this.y - 14} ${CONTENT_W} 18 re f`);
    let cx = MARGIN_X + 4;
    headers.forEach((h, i) => {
      this.drawRawText(cx, this.y - 8, h, 'F2', 8.3, [0.2, 0.25, 0.33]);
      cx += colWidths[i];
    });
    this.y -= 20;

    for (const row of rows) {
      this.ensureSpace(16);
      cx = MARGIN_X + 4;
      row.forEach((cell, i) => {
        const truncated = sanitizeAscii(cell).slice(0, Math.max(8, Math.floor(colWidths[i] / 4.8)));
        this.drawRawText(cx, this.y, truncated, 'F1', 8.3, [0.09, 0.13, 0.2]);
        cx += colWidths[i];
      });
      this.cmds.push(`0.93 0.94 0.96 RG 0.5 w ${MARGIN_X} ${this.y - 4} m ${PAGE_W - MARGIN_X} ${this.y - 4} l S`);
      this.y -= 14;
    }
    this.y -= 8;
  }

  private drawRawText(
    x: number,
    y: number,
    text: string,
    font: 'F1' | 'F2',
    size: number,
    rgb: [number, number, number]
  ) {
    this.cmds.push(
      `BT ${rgb[0]} ${rgb[1]} ${rgb[2]} rg /${font} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfEscape(text)}) Tj ET`
    );
  }

  buildBytes(): Uint8Array {
    const totalPages = this.pages.length;
    this.pages.forEach((cmds, idx) => {
      cmds.push(`0.89 0.91 0.94 RG 0.7 w ${MARGIN_X} 36 m ${PAGE_W - MARGIN_X} 36 l S`);
      cmds.push(
        `BT 0.45 0.50 0.58 rg /F1 8 Tf ${MARGIN_X} 24 Td (${pdfEscape(
          `CONFIDENTIAL MEDICAL RECORD - DHT Digital Health Twin`
        )}) Tj ET`
      );
      cmds.push(
        `BT 0.45 0.50 0.58 rg /F1 8 Tf ${(PAGE_W - 96).toFixed(2)} 24 Td (Page ${idx + 1} of ${totalPages}) Tj ET`
      );
    });

    const objects: string[] = [];
    const pageObjNums: number[] = [];

    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    const pagesPlaceholderIdx = objects.length;
    objects.push('');
    objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');
    objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n');

    let nextObjNum = 5;
    for (const cmds of this.pages) {
      const pageObjNum = nextObjNum++;
      const streamObjNum = nextObjNum++;
      pageObjNums.push(pageObjNum);

      const contentStr = cmds.join('\n');
      objects.push(
        `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamObjNum} 0 R >>\nendobj\n`
      );
      objects.push(
        `${streamObjNum} 0 obj\n<< /Length ${contentStr.length} >>\nstream\n${contentStr}\nendstream\nendobj\n`
      );
    }

    objects[pagesPlaceholderIdx] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums
      .map((n) => `${n} 0 R`)
      .join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`;

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    for (const obj of objects) {
      offsets.push(pdf.length);
      pdf += obj;
    }

    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) {
      bytes[i] = pdf.charCodeAt(i) & 0xff;
    }
    return bytes;
  }
}

export function generateClinicalReportPdfBlob(
  inputReport: ClinicalReport,
  patient: ExtendedPatient
): Blob {
  const hasArabicText = ARABIC_CHAR_RE.test(
    `${inputReport.executiveSummary} ${inputReport.summaryTitle} ${inputReport.patientName}`
  );
  const staffEn =
    DEMO_STAFF_HINTS.find((s) => localizeText(s.name, 'ar') === inputReport.generatedBy)?.name ||
    (ARABIC_CHAR_RE.test(inputReport.generatedBy) ? 'Attending Physician' : inputReport.generatedBy);
  const report = hasArabicText
    ? buildLocalClinicalReport(patient, staffEn, inputReport.scope, 'en')
    : inputReport;

  const doc = new PdfDocBuilder(patient.name, report.id);
  doc.drawBanner(report);
  doc.drawRiskBox(report);

  doc.drawSectionTitle('1. Patient Demographics & Contact Profile');
  doc.drawKeyValueGrid([
    ['Patient Name', patient.name],
    ['MRN', patient.mrn || patient.userId],
    ['Phone', patient.phone || '-'],
    ['WhatsApp', patient.whatsapp || patient.phone || '-'],
    ['Age / Gender', `${patient.age}y / ${patient.gender ? patient.gender.toUpperCase() : '-'}`],
    ['Blood Type', patient.bloodType || '-'],
    [
      resolvePatientIdType(patient) === 'iqama' ? 'Iqama Number' : 'National ID',
      patient.nationalId || '-',
    ],
    ['City', patient.city || '-'],
    ['Conditions', patient.conditions.map((c) => c.replace('_', ' ')).join(', ') || 'None'],
    ['Allergies', (patient.allergies || []).join(', ') || 'None known'],
    ['Physician', patient.primaryPhysician || report.generatedBy],
    ['Insurance', patient.insuranceProvider || 'Self-Pay / Standard'],
  ]);

  doc.drawSectionTitle('2. Latest Telemetry & Vitals Snapshot');
  doc.drawKeyValueGrid([
    ['Blood Pressure', report.vitalsSnapshot.bp || '--'],
    ['Resting HR', report.vitalsSnapshot.restingBpm ? `${report.vitalsSnapshot.restingBpm} bpm` : '--'],
    ['Blood Glucose', report.vitalsSnapshot.glucoseMgDl ? `${report.vitalsSnapshot.glucoseMgDl} mg/dL` : '--'],
    ['SpO2', report.vitalsSnapshot.spo2 ? `${report.vitalsSnapshot.spo2}%` : '--'],
    ['Last Sleep', report.vitalsSnapshot.sleepHours ? `${report.vitalsSnapshot.sleepHours} (Score ${report.vitalsSnapshot.sleepScore ?? '--'})` : '--'],
    ['Daily Steps', report.vitalsSnapshot.steps !== undefined ? `${report.vitalsSnapshot.steps.toLocaleString()} steps` : '--'],
    ['Active Calories', patient.lastReading?.activeCaloriesKcal !== undefined ? `${patient.lastReading.activeCaloriesKcal.toLocaleString()} kcal` : '--'],
    ['Walking Distance', patient.lastReading?.distanceKm !== undefined ? `${patient.lastReading.distanceKm} km` : '--'],
  ]);

  doc.drawSectionTitle('3. AI Clinical Assessment & Narrative');
  doc.drawParagraph(report.executiveSummary);

  doc.drawSectionTitle('4. Key Risk Drivers & Clinical Trends');
  doc.drawBullets(report.keyTrends);

  doc.drawSectionTitle('5. Sleep, Nutrition & Ramadan Safety Evaluation');
  doc.drawParagraph(`Sleep Recovery: ${report.sleepAnalysis}`);
  doc.drawParagraph(`Nutrition Telemetry: ${report.nutritionAnalysis}`);
  doc.drawParagraph(`Ramadan Assessment: ${report.ramadanAssessment}`);

  if ((patient.medications || []).length > 0) {
    doc.drawSectionTitle('6. Active Medications Schedule');
    doc.drawTable(
      ['Medication', 'Dosage', 'Frequency', 'Timings'],
      [145, 95, 130, 140],
      (patient.medications || []).map((m) => [
        m.name,
        m.dosage,
        m.frequency.replace(/_/g, ' '),
        m.timings.join(', '),
      ])
    );
  }

  if ((patient.emergencyContacts || []).length > 0) {
    doc.drawSectionTitle('7. Emergency Family Contacts (WhatsApp / Email)');
    doc.drawTable(
      ['Contact Name', 'Relation', 'Phone / WhatsApp / Email', 'Escalation Tiers'],
      [145, 95, 145, 125],
      (patient.emergencyContacts || []).map((c) => [
        c.name,
        c.relation,
        [c.whatsapp || c.phone, c.email].filter(Boolean).join(' / '),
        c.notifyOn.join(', '),
      ])
    );
  }

  if (patient.timeline.length > 0) {
    doc.drawSectionTitle('8. Multi-Metric Trajectory History');
    doc.drawTable(
      ['Date', 'BP (mmHg)', 'Glucose', 'Resting HR', 'Sleep (h)', 'Steps', 'AI Risk'],
      [75, 80, 70, 75, 65, 75, 70],
      patient.timeline.map((t) => [
        t.day,
        `${t.bpSystolic}/${t.bpDiastolic}`,
        `${t.glucose}`,
        `${t.restingBpm} bpm`,
        `${t.sleepHours}h`,
        `${t.steps}`,
        `${t.riskPercent}%`,
      ])
    );
  }

  doc.drawSectionTitle('9. Recommended Clinical Plan & Physician Sign-Off');
  doc.drawBullets(report.recommendations);
  doc.drawParagraph(`Recorded Chart Notes: ${report.physicianNotesSummary}`);
  doc.drawParagraph(`Electronically Signed By: ${report.generatedBy} (${report.hospitalName})`);

  const pdfBytes = doc.buildBytes();
  const safeBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength
  ) as ArrayBuffer;
  return new Blob([safeBuffer], { type: 'application/pdf' });
}

// ─── Arabic Unicode HiDPI Canvas -> Multi-page JPEG %PDF-1.4 Builder ───────────

function hasArabicReportContent(report: ClinicalReport, patient: ExtendedPatient, locale?: 'en' | 'ar'): boolean {
  if (locale === 'ar') return true;
  const sample = [
    report.summaryTitle,
    report.patientName,
    report.hospitalName,
    report.generatedBy,
    report.executiveSummary,
    report.sleepAnalysis,
    report.nutritionAnalysis,
    report.ramadanAssessment,
    report.physicianNotesSummary,
    ...report.keyTrends,
    ...report.recommendations,
    patient.name,
    ...patient.notes.map((n) => `${n.author} ${n.text}`),
  ].join(' ');
  return ARABIC_CHAR_RE.test(sample);
}

async function resolveArabicFontStack(): Promise<string> {
  if (typeof document === 'undefined') {
    return '"IBM Plex Sans Arabic", Tahoma, Arial, sans-serif';
  }
  try {
    await document.fonts.ready;
  } catch {
    // proceed with available fonts
  }

  const familySet = new Set<string>();
  try {
    const bodyFont = getComputedStyle(document.body).fontFamily;
    if (bodyFont && !bodyFont.includes('var(')) {
      familySet.add(bodyFont);
    }
    document.fonts.forEach((face) => {
      if (face.status === 'loaded' && /ibm|arabic/i.test(face.family)) {
        familySet.add(face.family);
      }
    });
  } catch {
    // ignore font enumeration errors
  }

  familySet.add('"IBM Plex Sans Arabic"');
  familySet.add('Tahoma');
  familySet.add('Arial');
  familySet.add('sans-serif');
  return Array.from(familySet).join(', ');
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = String(text ?? '-').replace(/\s+/g, ' ').trim();
  if (!clean) return ['-'];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        // Long single token fallback
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

class ArabicCanvasPdfRenderer {
  private pages: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }[] = [];
  private y = 30;
  private readonly fontStack: string;
  private readonly patientDisplayName: string;
  private readonly reportId: string;

  constructor(fontStack: string, patientDisplayName: string, reportId: string) {
    this.fontStack = fontStack;
    this.patientDisplayName = patientDisplayName;
    this.reportId = reportId;
    this.startPage(false);
  }

  private get ctx(): CanvasRenderingContext2D {
    return this.pages[this.pages.length - 1].ctx;
  }

  private font(weight: 400 | 600 | 700, size: number): string {
    return `${weight} ${size}px ${this.fontStack}`;
  }

  private startPage(withMiniHeader: boolean) {
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to initialize 2D canvas context for Arabic PDF rendering');
    }
    ctx.scale(CANVAS_SCALE, CANVAS_SCALE);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.textBaseline = 'top';
    this.pages.push({ canvas, ctx });

    if (withMiniHeader) {
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, 34);
      ctx.lineTo(PAGE_W - MARGIN_X, 34);
      ctx.stroke();

      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.font = this.font(700, 8.5);
      ctx.fillStyle = '#475569';
      ctx.fillText(`تقرير التوأم الصحي الرقمي — ${this.patientDisplayName}`, PAGE_W - MARGIN_X, 20);

      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.font = this.font(400, 8.2);
      ctx.fillStyle = '#64748B';
      ctx.fillText(`Ref: ${this.reportId}`, MARGIN_X, 20);
      this.y = 46;
    } else {
      this.y = 28;
    }
  }

  ensureSpace(neededHeight: number) {
    if (this.y + neededHeight > PAGE_H - 48) {
      this.startPage(true);
    }
  }

  drawBanner(report: ClinicalReport) {
    const bannerH = 82;
    this.ensureSpace(bannerH + 12);
    const ctx = this.ctx;
    fillRoundRect(ctx, MARGIN_X, this.y, CONTENT_W, bannerH, 10, '#15803D');

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#DCFCE7';
    ctx.font = this.font(600, 9.5);
    ctx.fillText(localizeText(report.hospitalName, 'ar'), PAGE_W - MARGIN_X - 16, this.y + 12);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = this.font(700, 14);
    const titleLines = wrapCanvasLines(ctx, report.summaryTitle, CONTENT_W - 140);
    ctx.fillText(titleLines[0] || report.summaryTitle, PAGE_W - MARGIN_X - 16, this.y + 28);

    ctx.fillStyle = '#DCFCE7';
    ctx.font = this.font(400, 8.5);
    const formattedDate = (() => {
      try {
        return new Intl.DateTimeFormat('ar-SA', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(report.generatedAt));
      } catch {
        return report.generatedAt;
      }
    })();
    ctx.fillText(
      `رقم التقرير: \u2066${report.id}\u2069   •   تاريخ الإنشاء: ${formattedDate}`,
      PAGE_W - MARGIN_X - 16,
      this.y + 52
    );

    // Clinician badge on left side
    fillRoundRect(ctx, MARGIN_X + 12, this.y + 16, 128, 48, 8, 'rgba(255,255,255,0.16)');
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#DCFCE7';
    ctx.font = this.font(400, 8);
    ctx.fillText('الطبيب المعالج', MARGIN_X + 76, this.y + 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = this.font(700, 9.5);
    ctx.fillText(localizeText(report.generatedBy, 'ar'), MARGIN_X + 76, this.y + 39, 118);

    this.y += bannerH + 12;
  }

  drawRiskBox(report: ClinicalReport) {
    const boxH = 44;
    this.ensureSpace(boxH + 10);
    const ctx = this.ctx;
    const isCrit = report.riskLevel === 'critical' || report.riskLevel === 'high';
    const bg = isCrit ? '#FEF2F2' : '#ECFDF5';
    const border = isCrit ? '#FECACA' : '#BBF7D0';
    const accent = isCrit ? '#DC2626' : '#15803D';

    fillRoundRect(ctx, MARGIN_X, this.y, CONTENT_W, boxH, 8, bg, border);
    ctx.fillStyle = accent;
    ctx.fillRect(PAGE_W - MARGIN_X - 5, this.y, 5, boxH);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.font = this.font(700, 10.5);
    ctx.fillText(
      `مستوى الخطورة السريرية: ${translateRiskLevel(report.riskLevel, 'ar')} (${Math.round(report.overallRiskScore * 100)}%)   •   مؤشر التوأم الصحي: ${report.healthScore}/100`,
      PAGE_W - MARGIN_X - 14,
      this.y + 8
    );

    ctx.fillStyle = '#475569';
    ctx.font = this.font(400, 8.2);
    ctx.fillText(`المحرك التحليلي: ${report.sourceModel}`, PAGE_W - MARGIN_X - 14, this.y + 25);

    this.y += boxH + 12;
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(32);
    const ctx = this.ctx;
    fillRoundRect(ctx, MARGIN_X, this.y, CONTENT_W, 22, 5, '#F0FDF4');
    ctx.fillStyle = '#22C55E';
    ctx.fillRect(PAGE_W - MARGIN_X - 4, this.y, 4, 22);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#14532D';
    ctx.font = this.font(700, 9.8);
    ctx.fillText(title, PAGE_W - MARGIN_X - 11, this.y + 5);
    this.y += 28;
  }

  drawKeyValueGrid(pairs: [string, string][]) {
    const ctx = this.ctx;
    const colW = (CONTENT_W - 10) / 2;

    for (let i = 0; i < pairs.length; i += 2) {
      this.ensureSpace(22);
      const rowY = this.y;

      const drawCell = (cellX: number, label: string, value: string) => {
        fillRoundRect(ctx, cellX, rowY, colW, 19, 4, '#F8FAFC', '#E2E8F0');
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#64748B';
        ctx.font = this.font(600, 8.4);
        ctx.fillText(`${label}:`, cellX + colW - 8, rowY + 4.5);

        ctx.fillStyle = '#0F172A';
        ctx.font = this.font(700, 8.6);
        const labelW = ctx.measureText(`${label}: `).width;
        ctx.fillText(value || '—', cellX + colW - 12 - labelW, rowY + 4.5, colW - labelW - 20);
      };

      // Right column first in RTL
      drawCell(MARGIN_X + colW + 10, pairs[i][0], pairs[i][1]);
      if (pairs[i + 1]) {
        drawCell(MARGIN_X, pairs[i + 1][0], pairs[i + 1][1]);
      }

      this.y += 23;
    }
    this.y += 6;
  }

  drawParagraph(text: string, bgFill = '#F8FAFC') {
    const ctx = this.ctx;
    ctx.font = this.font(400, 9.2);
    const lines = wrapCanvasLines(ctx, text, CONTENT_W - 24);
    const blockH = lines.length * 14.5 + 14;

    if (blockH < PAGE_H - 140) {
      this.ensureSpace(blockH + 8);
      fillRoundRect(ctx, MARGIN_X, this.y, CONTENT_W, blockH, 6, bgFill, '#E2E8F0');
      let ly = this.y + 8;
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#1E293B';
      ctx.font = this.font(400, 9.2);
      for (const line of lines) {
        ctx.fillText(line, PAGE_W - MARGIN_X - 12, ly);
        ly += 14.5;
      }
      this.y += blockH + 8;
      return;
    }

    for (const line of lines) {
      this.ensureSpace(16);
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#1E293B';
      ctx.font = this.font(400, 9.2);
      ctx.fillText(line, PAGE_W - MARGIN_X - 8, this.y);
      this.y += 14.5;
    }
    this.y += 6;
  }

  drawBullets(items: string[]) {
    const ctx = this.ctx;
    for (const item of items) {
      ctx.font = this.font(400, 9.1);
      const lines = wrapCanvasLines(ctx, item, CONTENT_W - 30);
      this.ensureSpace(lines.length * 14 + 4);
      lines.forEach((line, idx) => {
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = idx === 0 ? '#15803D' : '#1E293B';
        ctx.font = this.font(idx === 0 ? 700 : 400, 9.1);
        if (idx === 0) {
          ctx.fillText('•', PAGE_W - MARGIN_X - 8, this.y);
        }
        ctx.fillStyle = '#1E293B';
        ctx.font = this.font(400, 9.1);
        ctx.fillText(line, PAGE_W - MARGIN_X - 20, this.y);
        this.y += 14;
      });
    }
    this.y += 6;
  }

  drawTable(headers: string[], colWidths: number[], rows: string[][]) {
    this.ensureSpace(40);
    const ctx = this.ctx;

    const drawHeader = () => {
      fillRoundRect(ctx, MARGIN_X, this.y, CONTENT_W, 20, 4, '#F1F5F9', '#CBD5E1');
      // Lay columns from right to left for RTL alignment
      let rx = PAGE_W - MARGIN_X;
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#334155';
      ctx.font = this.font(700, 8.3);
      headers.forEach((h, i) => {
        const w = colWidths[i];
        ctx.fillText(h, rx - 6, this.y + 5, w - 10);
        rx -= w;
      });
      this.y += 22;
    };

    drawHeader();

    for (const row of rows) {
      if (this.y + 19 > PAGE_H - 48) {
        this.startPage(true);
        drawHeader();
      }
      let rx = PAGE_W - MARGIN_X;
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F172A';
      ctx.font = this.font(400, 8.2);
      row.forEach((cell, i) => {
        const w = colWidths[i];
        ctx.fillText(cell || '—', rx - 6, this.y + 3, w - 10);
        rx -= w;
      });
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, this.y + 17);
      ctx.lineTo(PAGE_W - MARGIN_X, this.y + 17);
      ctx.stroke();
      this.y += 18;
    }
    this.y += 8;
  }

  buildJpegPdfBytes(): Uint8Array {
    const totalPages = this.pages.length;
    const jpegPages: Uint8Array[] = [];

    this.pages.forEach(({ canvas, ctx }, idx) => {
      // Stamp footer on each page canvas
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, PAGE_H - 34);
      ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 34);
      ctx.stroke();

      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748B';
      ctx.font = this.font(400, 8);
      ctx.fillText(
        'وثيقة طبية سرّية — نظام التوأم الصحي الرقمي DHT',
        PAGE_W - MARGIN_X,
        PAGE_H - 24
      );

      ctx.textAlign = 'left';
      ctx.fillText(
        `صفحة ${idx + 1} من ${totalPages}`,
        MARGIN_X,
        PAGE_H - 24
      );

      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const base64 = dataUrl.split(',')[1] || '';
      const binaryStr = atob(base64);
      const jpgBytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        jpgBytes[i] = binaryStr.charCodeAt(i);
      }
      jpegPages.push(jpgBytes);
    });

    const encoder = new TextEncoder();
    const chunks: Uint8Array[] = [];
    let byteCursor = 0;

    const pushBytes = (bytes: Uint8Array) => {
      chunks.push(bytes);
      byteCursor += bytes.length;
    };
    const pushStr = (str: string) => {
      pushBytes(encoder.encode(str));
    };

    // Binary PDF header
    pushStr('%PDF-1.4\n');
    pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const objCount = 2 + jpegPages.length * 3;
    const offsets: number[] = new Array(objCount + 1).fill(0);

    // 1 0 obj: Catalog
    offsets[1] = byteCursor;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Reserve 2 0 obj (Pages) offset after kids are known? No, PDF allows object 2 at end too!
    // Put Pages object at object #2 with predictable kids numbers:
    // For page index i (0-based): pageObj = 3 + i*3, imgObj = 4 + i*3, contentObj = 5 + i*3
    const pageObjNums = jpegPages.map((_, i) => 3 + i * 3);
    offsets[2] = byteCursor;
    pushStr(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`
    );

    jpegPages.forEach((jpgBytes, i) => {
      const pageObj = 3 + i * 3;
      const imgObj = 4 + i * 3;
      const contentObj = 5 + i * 3;

      const contentCmd = `q ${PAGE_W.toFixed(2)} 0 0 ${PAGE_H.toFixed(2)} 0 0 cm /Im1 Do Q\n`;
      const contentBytes = encoder.encode(contentCmd);

      offsets[pageObj] = byteCursor;
      pushStr(
        `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources << /XObject << /Im1 ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
      );

      offsets[imgObj] = byteCursor;
      pushStr(
        `${imgObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${CANVAS_W} /Height ${CANVAS_H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`
      );
      pushBytes(jpgBytes);
      pushStr('\nendstream\nendobj\n');

      offsets[contentObj] = byteCursor;
      pushStr(`${contentObj} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
      pushBytes(contentBytes);
      pushStr('endstream\nendobj\n');
    });

    const xrefOffset = byteCursor;
    pushStr(`xref\n0 ${objCount + 1}\n`);
    pushStr('0000000000 65535 f \n');
    for (let i = 1; i <= objCount; i++) {
      pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${objCount + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

    const output = new Uint8Array(byteCursor);
    let writePos = 0;
    for (const chunk of chunks) {
      output.set(chunk, writePos);
      writePos += chunk.length;
    }
    return output;
  }
}

async function generateArabicCanvasPdfBlob(
  report: ClinicalReport,
  patient: ExtendedPatient
): Promise<Blob> {
  const fontStack = await resolveArabicFontStack();
  const displayPatientName =
    patient.nameAr || report.patientName || localizePatientName(patient, 'ar');
  const renderer = new ArabicCanvasPdfRenderer(fontStack, displayPatientName, report.id);

  renderer.drawBanner(report);
  renderer.drawRiskBox(report);

  renderer.drawSectionTitle('1. بيانات المراجع والتواصل');
  renderer.drawKeyValueGrid([
    ['اسم المراجع', displayPatientName],
    ['رقم الملف الطبي', patient.mrn || patient.userId],
    ['رقم الجوال', patient.phone || '—'],
    ['رقم واتساب', patient.whatsapp || patient.phone || '—'],
    ['العمر / الجنس', `${patient.age} سنة / ${translateGender(patient.gender, 'ar')}`],
    ['فصيلة الدم', patient.bloodType || '—'],
    [
      resolvePatientIdType(patient) === 'iqama' ? 'رقم الإقامة' : 'رقم الهوية الوطنية',
      patient.nationalId || '—',
    ],
    ['المدينة', localizeText(patient.city, 'ar') || '—'],
    [
      'الأمراض المزمنة',
      patient.conditions.map((c) => translateCondition(c, 'ar')).join('، ') || 'لا يوجد',
    ],
    [
      'الحساسية',
      (patient.allergies || []).map((a) => localizeText(a, 'ar')).join('، ') || 'لا توجد حساسية معروفة',
    ],
    ['الطبيب المتابع', localizeText(patient.primaryPhysician || report.generatedBy, 'ar')],
    ['التأمين الطبي', localizeText(patient.insuranceProvider, 'ar') || 'قياسي'],
  ]);

  renderer.drawSectionTitle('2. أحدث القياسات الحيوية المسجلة');
  renderer.drawKeyValueGrid([
    ['ضغط الدم', report.vitalsSnapshot.bp || '--'],
    [
      'نبض الراحة',
      report.vitalsSnapshot.restingBpm ? `${report.vitalsSnapshot.restingBpm} ن/د` : '--',
    ],
    [
      'سكر الدم',
      report.vitalsSnapshot.glucoseMgDl ? `${report.vitalsSnapshot.glucoseMgDl} ملجم/دل` : '--',
    ],
    ['الأكسجين SpO2', report.vitalsSnapshot.spo2 ? `${report.vitalsSnapshot.spo2}%` : '--'],
    [
      'آخر مدة نوم',
      report.vitalsSnapshot.sleepHours
        ? `${report.vitalsSnapshot.sleepHours} (التقييم ${report.vitalsSnapshot.sleepScore ?? '--'})`
        : '--',
    ],
    [
      'الخطوات اليومية',
      report.vitalsSnapshot.steps !== undefined
        ? `${report.vitalsSnapshot.steps.toLocaleString()} خطوة`
        : '--',
    ],
    [
      'السعرات النشطة',
      patient.lastReading?.activeCaloriesKcal !== undefined
        ? `${patient.lastReading.activeCaloriesKcal.toLocaleString()} سعرة`
        : '--',
    ],
    [
      'مسافة المشي',
      patient.lastReading?.distanceKm !== undefined
        ? `${patient.lastReading.distanceKm} كم`
        : '--',
    ],
  ]);

  renderer.drawSectionTitle('3. الملخص والتقييم السريري بالذكاء الاصطناعي');
  renderer.drawParagraph(report.executiveSummary);

  renderer.drawSectionTitle('4. أبرز مؤشرات الخطورة والاتجاهات');
  renderer.drawBullets(report.keyTrends);

  renderer.drawSectionTitle('5. تقييم النوم والتغذية وأمان صيام رمضان');
  renderer.drawParagraph(`جودة النوم: ${report.sleepAnalysis}`, '#F8FAFC');
  renderer.drawParagraph(`تحليل التغذية: ${report.nutritionAnalysis}`, '#F8FAFC');
  renderer.drawParagraph(`تقييم صيام رمضان: ${report.ramadanAssessment}`, '#FFFBEB');

  if ((patient.medications || []).length > 0) {
    renderer.drawSectionTitle('6. جدول الأدوية الحالية');
    renderer.drawTable(
      ['الدواء', 'الجرعة', 'التكرار', 'الأوقات'],
      [145, 95, 130, 140],
      (patient.medications || []).map((m) => [
        m.name,
        m.dosage,
        translateFrequency(m.frequency, 'ar'),
        m.timings.join('، ') || '—',
      ])
    );
  }

  if ((patient.emergencyContacts || []).length > 0) {
    renderer.drawSectionTitle('7. جهات اتصال الطوارئ العائلية (واتساب / البريد الإلكتروني)');
    renderer.drawTable(
      ['الاسم', 'صلة القرابة', 'واتساب / الجوال / البريد', 'مستويات التنبيه'],
      [145, 95, 145, 125],
      (patient.emergencyContacts || []).map((c) => [
        c.name,
        localizeText(c.relation, 'ar'),
        [c.whatsapp || c.phone, c.email].filter(Boolean).join(' / '),
        c.notifyOn.map((lvl) => translateRiskLevel(lvl, 'ar')).join('، '),
      ])
    );
  }

  if (patient.timeline.length > 0) {
    renderer.drawSectionTitle('8. سجل مسار المؤشرات الحيوية اليومية');
    renderer.drawTable(
      ['التاريخ', 'الضغط', 'السكر', 'النبض', 'النوم', 'الخطوات', 'خطر AI'],
      [75, 80, 70, 75, 65, 75, 70],
      patient.timeline.map((t) => [
        t.day,
        `${t.bpSystolic}/${t.bpDiastolic}`,
        `${t.glucose}`,
        `${t.restingBpm}`,
        `${t.sleepHours}س`,
        `${t.steps}`,
        `${t.riskPercent}%`,
      ])
    );
  }

  renderer.drawSectionTitle('9. الخطة العلاجية وتوقيع الطبيب');
  renderer.drawBullets(report.recommendations);
  renderer.drawParagraph(`ملاحظات الملف الطبي: ${report.physicianNotesSummary}`);
  renderer.drawParagraph(
    `اعتماد إلكتروني: ${localizeText(report.generatedBy, 'ar')} — ${localizeText(report.hospitalName, 'ar')}`,
    '#F0FDF4'
  );

  const pdfBytes = renderer.buildJpegPdfBytes();
  const safeBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength
  ) as ArrayBuffer;
  return new Blob([safeBuffer], { type: 'application/pdf' });
}

export async function generateClinicalReportPdfBlobAsync(
  inputReport: ClinicalReport,
  patient: ExtendedPatient,
  locale?: 'en' | 'ar'
): Promise<Blob> {
  if (
    typeof document !== 'undefined' &&
    hasArabicReportContent(inputReport, patient, locale)
  ) {
    return generateArabicCanvasPdfBlob(inputReport, patient);
  }
  return generateClinicalReportPdfBlob(inputReport, patient);
}

export async function downloadClinicalReportPdf(
  report: ClinicalReport,
  patient: ExtendedPatient,
  locale?: 'en' | 'ar'
): Promise<void> {
  const blob = await generateClinicalReportPdfBlobAsync(report, patient, locale);
  const url = URL.createObjectURL(blob);
  const safeName =
    patient.name.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Patient';
  const safeMrn = (patient.mrn || patient.userId).replace(/[^a-zA-Z0-9-]+/g, '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `DHT-Clinical-Report-${safeMrn}-${safeName}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadClinicalReportPdfAsync = downloadClinicalReportPdf;
