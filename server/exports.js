import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import { formatDateDDMMYYYY, summarizeExpenses } from './db.js';

export function formatINR(amount, includePaise = true) {
  const num = Number(amount || 0);
  const hasPaise = Math.abs(num - Math.round(num)) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: includePaise ? 2 : hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

export function generateWhatsAppMessage({ expenses, users = [], mode = 'detailed', senderName = 'Jayesh', batchLabel = '' }) {
  const summary = summarizeExpenses(expenses, users);
  if (!expenses.length) {
    return `Hi Sir,\n\nNo expenses recorded yet${batchLabel ? ` for ${batchLabel}` : ''}.\n\nRegards,\n${senderName}`;
  }

  const firstDate = summary.dailyGroups[0]?.date_display || '';
  const lastDate = summary.dailyGroups[summary.dailyGroups.length - 1]?.date_display || '';
  const period = firstDate === lastDate ? firstDate : `${firstDate} to ${lastDate}`;
  const activeMembers = summary.memberSummary.filter((m) => m.item_count > 0);
  const receiptCount = expenses.filter((e) => e.receipt_file_id).length;

  const lines = [];
  lines.push('Hi Sir,');
  lines.push('');

  if (mode === 'summary') {
    lines.push(
      `Please find the updated team expense summary for the period *${period}*. Total *${summary.total_items} expense${summary.total_items === 1 ? '' : 's'}*${receiptCount === summary.total_items ? ' backed by original PDF/image receipts (exact bill amounts).' : '.'}`
    );
    lines.push('');
    lines.push('*Member-Wise Summary:*');
    activeMembers.forEach((m, i) => {
      lines.push(`${i + 1}. ${m.employee_name} – *${formatINR(m.total_spent)}* (${m.item_count} item${m.item_count === 1 ? '' : 's'})`);
    });
    lines.push('');
    lines.push('*Day-Wise Totals:*');
    for (const dg of summary.dailyGroups) {
      lines.push(`• ${dg.date_display}: ${formatINR(dg.daily_total)} (${dg.items.length} item${dg.items.length === 1 ? '' : 's'})`);
    }
    lines.push('');
    lines.push(`*Grand Total: ${formatINR(summary.grand_total)}*${receiptCount ? ` (${receiptCount} receipt${receiptCount === 1 ? '' : 's'} attached)` : ''}`);
  } else {
    lines.push(
      `Please find the updated detailed day-wise team expense breakup from *${period}*. All *${summary.total_items} expense${summary.total_items === 1 ? '' : 's'}*${receiptCount === summary.total_items ? ' are backed by original PDF/image receipts (exact bill amounts).' : '.'}`
    );
    lines.push('');
    for (const dg of summary.dailyGroups) {
      lines.push(`*${dg.date_display}*`);
      for (const item of dg.items) {
        lines.push(`• ${item.employee_name} – ${item.description}: ${formatINR(item.amount)}`);
      }
      lines.push(`*Daily Total: ${formatINR(dg.daily_total)}*`);
      lines.push('');
    }
    lines.push('*Member-Wise Total:*');
    activeMembers.forEach((m, i) => {
      lines.push(`${i + 1}. ${m.employee_name} – *${formatINR(m.total_spent)}* (${m.item_count} item${m.item_count === 1 ? '' : 's'})`);
    });
    lines.push('');
    lines.push(`*Grand Total: ${formatINR(summary.grand_total)}*${receiptCount ? ` (${receiptCount} receipt${receiptCount === 1 ? '' : 's'})` : ''}`);
  }

  lines.push('');
  lines.push(`Excel sheet, PDF report, and receipts are attached for your reference.`);
  lines.push('');
  lines.push('Regards,');
  lines.push(senderName);

  return lines.join('\n');
}

function borderThin() {
  return {
    top: { style: 'thin', color: { argb: 'FFD4D4D4' } },
    left: { style: 'thin', color: { argb: 'FFD4D4D4' } },
    bottom: { style: 'thin', color: { argb: 'FFD4D4D4' } },
    right: { style: 'thin', color: { argb: 'FFD4D4D4' } },
  };
}

export async function generateSingleSheetExcel({ expenses, users = [], batchLabel = 'Team Expenses' }) {
  const summary = summarizeExpenses(expenses, users);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Spendzz_Calculator';
  workbook.created = new Date();

  // Single-sheet day-wise Excel report (strict black & white corporate theme)
  const ws = workbook.addWorksheet('Day-Wise Expenses', {
    views: [{ state: 'frozen', ySplit: 2 }],
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToWidth: 1, fitToHeight: 0 },
  });
  ws.columns = [
    { width: 24 },
    { width: 42 },
    { width: 14 },
    { width: 18 },
    { width: 28 },
  ];

  const rupeeFmt = '"₹"#,##0.00';

  // Title banner
  ws.mergeCells('A1:E1');
  const t1 = ws.getCell('A1');
  t1.value = `Team Expense Sheet — ${batchLabel}`;
  t1.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  t1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF000000' } };
  t1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 30;

  ws.mergeCells('A2:E2');
  const t2 = ws.getCell('A2');
  const firstD = summary.dailyGroups[0]?.date_display || '—';
  const lastD = summary.dailyGroups[summary.dailyGroups.length - 1]?.date_display || '—';
  t2.value = `Period: ${firstD} to ${lastD}  |  ${summary.active_members} Active Members  |  ${summary.total_items} Expenses`;
  t2.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF404040' } };
  t2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F5' } };
  t2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  t2.border = borderThin();
  ws.getRow(2).height = 20;

  ws.addRow([]);

  // Pre-compute data block range for SUMIF / COUNTIF formulas
  const activeMembers = summary.memberSummary.filter((m) => m.item_count > 0);
  const summaryStartRow = 6;
  const summaryEndRow = summaryStartRow + Math.max(activeMembers.length, 1) - 1;
  const summaryTotalRow = summaryEndRow + 1;
  const dataBlockStartRow = summaryTotalRow + 2;

  // Section header
  const secRow = ws.addRow(['Summary — Member-Wise Total']);
  ws.mergeCells(`A${secRow.number}:E${secRow.number}`);
  secRow.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
  secRow.getCell(1).border = { bottom: { style: 'medium', color: { argb: 'FF000000' } } };
  secRow.height = 22;

  const shRow = ws.addRow(['Employee', 'Total Items', '', 'Total Spent', 'Status']);
  ws.mergeCells(`B${shRow.number}:C${shRow.number}`);
  shRow.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  shRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF171717' } };
  shRow.height = 23;
  shRow.eachCell((c) => {
    c.border = borderThin();
    c.alignment = { vertical: 'middle', horizontal: 'left' };
  });
  shRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
  shRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
  shRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };

  // Reserve rows for member summary so formulas point accurately
  let tempRow = dataBlockStartRow;
  const dayPositions = [];
  for (const dg of summary.dailyGroups) {
    const startItem = tempRow + 2;
    const endItem = startItem + dg.items.length - 1;
    const totRow = endItem + 1;
    dayPositions.push({ dg, banRow: tempRow, hdrRow: tempRow + 1, startItem, endItem, totRow });
    tempRow = totRow + 2;
  }
  const lastDataRow = dayPositions.length ? dayPositions[dayPositions.length - 1].endItem : dataBlockStartRow;

  const membersToWrite = activeMembers.length ? activeMembers : [{ employee_name: 'No expenses yet', item_count: 0, total_spent: 0 }];
  membersToWrite.forEach((m, idx) => {
    const r = ws.addRow([m.employee_name, null, '', null, 'Recorded']);
    ws.mergeCells(`B${r.number}:C${r.number}`);
    r.getCell(2).value = activeMembers.length
      ? { formula: `COUNTIF($A$${dataBlockStartRow}:$A$${lastDataRow},A${r.number})`, result: m.item_count }
      : 0;
    r.getCell(4).value = activeMembers.length
      ? { formula: `SUMIF($A$${dataBlockStartRow}:$A$${lastDataRow},A${r.number},$D$${dataBlockStartRow}:$D$${lastDataRow})`, result: m.total_spent }
      : 0;
    r.getCell(4).numFmt = rupeeFmt;
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
    r.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    r.height = 20;
    if (idx % 2 === 1) {
      r.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
      });
    }
    r.eachCell((c) => (c.border = borderThin()));
  });

  const gtSumRow = ws.addRow([
    'GRAND TOTAL',
    { formula: `SUM(B${summaryStartRow}:B${summaryEndRow})`, result: summary.total_items },
    '',
    { formula: `SUM(D${summaryStartRow}:D${summaryEndRow})`, result: summary.grand_total },
    `${summary.total_days} day(s)`,
  ]);
  ws.mergeCells(`B${gtSumRow.number}:C${gtSumRow.number}`);
  gtSumRow.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
  gtSumRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF000000' } };
  gtSumRow.height = 24;
  gtSumRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
  gtSumRow.getCell(4).numFmt = rupeeFmt;
  gtSumRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
  gtSumRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.addRow([]);

  const dailyTotalRefs = [];
  for (const pos of dayPositions) {
    const { dg } = pos;
    const dBanner = ws.addRow([`${dg.date_display}  (${dg.items.length} expense${dg.items.length === 1 ? '' : 's'})`]);
    ws.mergeCells(`A${dBanner.number}:E${dBanner.number}`);
    dBanner.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
    dBanner.getCell(1).border = { bottom: { style: 'medium', color: { argb: 'FF000000' } } };
    dBanner.height = 22;

    const dh = ws.addRow(['Employee', 'Expense Description', 'Category', 'Amount', 'Receipt File']);
    dh.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    dh.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF171717' } };
    dh.height = 22;
    dh.eachCell((c) => {
      c.border = borderThin();
      c.alignment = { vertical: 'middle', horizontal: 'left' };
    });
    dh.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
    dh.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };

    dg.items.forEach((item, idx) => {
      const r = ws.addRow([
        item.employee_name,
        item.description,
        item.category,
        item.amount,
        item.receipt_filename || 'Manual entry',
      ]);
      r.height = 20;
      r.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
      r.getCell(4).numFmt = rupeeFmt;
      r.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
      if (idx % 2 === 1) {
        r.eachCell((c) => {
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
        });
      }
      r.eachCell((c) => (c.border = borderThin()));
    });

    const dTot = ws.addRow([
      `Daily Total (${dg.date_display})`,
      '',
      `${dg.items.length} item${dg.items.length === 1 ? '' : 's'}`,
      { formula: `SUM(D${pos.startItem}:D${pos.endItem})`, result: dg.daily_total },
      '',
    ]);
    dTot.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
    dTot.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } };
    dTot.height = 22;
    dTot.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
    dTot.getCell(4).numFmt = rupeeFmt;
    dTot.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
    dTot.eachCell((c) => {
      c.border = {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'double', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FFD4D4D4' } },
        right: { style: 'thin', color: { argb: 'FFD4D4D4' } },
      };
    });
    dailyTotalRefs.push(`D${dTot.number}`);
    ws.addRow([]);
  }

  const finalRow = ws.addRow([
    'GRAND TOTAL (ALL DATES)',
    '',
    '',
    dailyTotalRefs.length
      ? { formula: `SUM(${dailyTotalRefs.join(',')})`, result: summary.grand_total }
      : 0,
    `${summary.total_items} items`,
  ]);
  ws.mergeCells(`A${finalRow.number}:C${finalRow.number}`);
  finalRow.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
  finalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF000000' } };
  finalRow.height = 26;
  finalRow.getCell(4).numFmt = rupeeFmt;
  finalRow.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
  finalRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };

  return workbook.xlsx.writeBuffer();
}

export async function generatePdfReport({ expenses, users = [], batchLabel = 'Team Expenses' }) {
  const summary = summarizeExpenses(expenses, users);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'portrait',
      margins: { top: 40, bottom: 40, left: 36, right: 36 },
      bufferPages: true,
    });

    const segoeR = 'C:\\Windows\\Fonts\\segoeui.ttf';
    const segoeB = 'C:\\Windows\\Fonts\\segoeuib.ttf';
    let money = (v) => formatINR(v);
    if (fs.existsSync(segoeR) && fs.existsSync(segoeB)) {
      doc.registerFont('Regular', segoeR);
      doc.registerFont('Bold', segoeB);
    } else {
      doc.registerFont('Regular', 'Helvetica');
      doc.registerFont('Bold', 'Helvetica-Bold');
      money = (v) => `Rs. ${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const startX = doc.page.margins.left;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const pageBottom = doc.page.height - doc.page.margins.bottom;

    const ensure = (h) => {
      if (doc.y + h > pageBottom) {
        doc.addPage();
        doc.y = doc.page.margins.top;
      }
    };

    const drawTable = (title, headers, rows, widths, rightCols = [], totalRow = null) => {
      const rh = 19;
      const hh = 21;
      if (title) {
        ensure(hh + rh + 24);
        doc.font('Bold').fontSize(10.5).fillColor('#000000').text(title, startX, doc.y);
        doc.moveDown(0.25);
      }
      const drawHdr = () => {
        const y = doc.y;
        doc.rect(startX, y, width, hh).fill('#171717');
        let x = startX;
        doc.font('Bold').fontSize(8.5).fillColor('#FFFFFF');
        headers.forEach((h, i) => {
          doc.text(h, x + 5, y + 5, { width: widths[i] - 10, align: rightCols.includes(i) ? 'right' : 'left', lineBreak: false });
          x += widths[i];
        });
        doc.y = y + hh;
      };
      drawHdr();
      rows.forEach((row, idx) => {
        if (doc.y + rh > pageBottom) {
          doc.addPage();
          doc.y = doc.page.margins.top;
          drawHdr();
        }
        const y = doc.y;
        if (idx % 2 === 1) doc.rect(startX, y, width, rh).fill('#F5F5F5');
        doc.moveTo(startX, y + rh).lineTo(startX + width, y + rh).strokeColor('#E5E5E5').lineWidth(0.5).stroke();
        let x = startX;
        doc.font('Regular').fontSize(8.5).fillColor('#171717');
        row.forEach((cell, i) => {
          doc.text(String(cell ?? ''), x + 5, y + 5, { width: widths[i] - 10, align: rightCols.includes(i) ? 'right' : 'left', lineBreak: false, ellipsis: true });
          x += widths[i];
        });
        doc.y = y + rh;
      });
      if (totalRow) {
        ensure(rh + 4);
        const y = doc.y;
        doc.rect(startX, y, width, rh).fill('#E5E5E5');
        let x = startX;
        doc.font('Bold').fontSize(8.5).fillColor('#000000');
        totalRow.forEach((cell, i) => {
          doc.text(String(cell ?? ''), x + 5, y + 5, { width: widths[i] - 10, align: rightCols.includes(i) ? 'right' : 'left', lineBreak: false });
          x += widths[i];
        });
        doc.y = y + rh;
      }
      doc.moveDown(0.75);
    };

    // Pure Black & White Header Banner
    doc.rect(startX, doc.y, width, 46).fill('#000000');
    doc.font('Bold').fontSize(14).fillColor('#FFFFFF').text(`Team Expense Report — ${batchLabel}`, startX + 12, doc.y + 9);
    const firstD = summary.dailyGroups[0]?.date_display || '—';
    const lastD = summary.dailyGroups[summary.dailyGroups.length - 1]?.date_display || '—';
    doc.font('Regular').fontSize(8.5).fillColor('#D4D4D4').text(
      `Period: ${firstD} to ${lastD}   |   ${summary.active_members} Members   |   ${summary.total_items} Expenses   |   Generated: ${formatDateDDMMYYYY(new Date().toISOString().slice(0, 10))}`,
      startX + 12,
      doc.y + 2
    );
    doc.y += 20;

    // Member Summary
    const activeMembers = summary.memberSummary.filter((m) => m.item_count > 0);
    drawTable(
      '1. Member-Wise Summary',
      ['Employee', 'Items', 'Total Spent'],
      activeMembers.map((m) => [m.employee_name, String(m.item_count), money(m.total_spent)]),
      [273, 100, 150],
      [1, 2],
      ['GRAND TOTAL', String(summary.total_items), money(summary.grand_total)]
    );

    // Day-Wise Tables
    doc.font('Bold').fontSize(11).fillColor('#000000').text('2. Day-Wise Expense Details', startX, doc.y);
    doc.moveDown(0.35);

    for (const dg of summary.dailyGroups) {
      drawTable(
        `${dg.date_display} (${dg.items.length} item${dg.items.length === 1 ? '' : 's'})`,
        ['Employee', 'Expense Description', 'Category', 'Amount'],
        dg.items.map((e) => [e.employee_name, e.description, e.category, money(e.amount)]),
        [120, 253, 65, 85],
        [3],
        [`Daily Total (${dg.date_display})`, '', `${dg.items.length} item(s)`, money(dg.daily_total)]
      );
    }

    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      doc.font('Regular').fontSize(7.5).fillColor('#737373').text(
        `Spendzz_Calculator — Page ${i + 1} of ${pages.count}`,
        startX,
        doc.page.height - 24,
        { align: 'center', width }
      );
    }

    doc.end();
  });
}
