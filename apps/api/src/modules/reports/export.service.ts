import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export interface ReportColumn {
  key: string;
  label: string;
  width?: number;
}

function toCellString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return val.toString();
  if (val instanceof Date) return val.toISOString();
  return JSON.stringify(val);
}

export class ExportService {
  /**
   * Generates a CSV buffer from tabular data.
   */
  exportToCsv(data: Record<string, unknown>[], columns: ReportColumn[]): Buffer {
    const header = columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(',');
    const rows = data.map((row) =>
      columns
        .map((col) => {
          const val = row[col.key];
          if (val === null || val === undefined) return '""';
          const str = toCellString(val).replace(/"/g, '""');
          return `"${str}"`;
        })
        .join(',')
    );

    const csvContent = [header, ...rows].join('\r\n');
    return Buffer.from(csvContent, 'utf-8');
  }

  /**
   * Generates a styled Excel (.xlsx) workbook buffer using ExcelJS.
   */
  async exportToXlsx(
    data: Record<string, unknown>[],
    columns: ReportColumn[],
    sheetName: string = 'Report'
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'CableDesk CRM';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = columns.map((col) => ({
      header: col.label,
      key: col.key,
      width: col.width || Math.max(col.label.length + 4, 15),
    }));

    // Style the header row
    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' }, // Dark slate
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
    headerRow.height = 24;

    // Add data rows
    data.forEach((item) => {
      sheet.addRow(item);
    });

    // Alternate row background for readability
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) {
        row.height = 20;
        if (rowNumber % 2 === 0) {
          row.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF8FAFC' }, // Light slate
          };
        }
      }
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  /**
   * Generates a PDF table document using PDFKit.
   */
  async exportToPdf(
    title: string,
    data: Record<string, unknown>[],
    columns: ReportColumn[]
  ): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margin: 30,
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err: Error) => reject(err));

      // Title & Date
      doc
        .fontSize(16)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(title, 30, 30);

      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#64748B')
        .text(`Generated on: ${new Date().toLocaleString('en-IN')}`, 30, 50);

      doc
        .strokeColor('#CBD5E1')
        .lineWidth(1)
        .moveTo(30, 65)
        .lineTo(doc.page.width - 30, 65)
        .stroke();

      let y = 75;
      const colWidth = (doc.page.width - 60) / columns.length;

      // Table Header
      doc.rect(30, y, doc.page.width - 60, 20).fill('#1E293B');
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#FFFFFF');

      columns.forEach((col, idx) => {
        doc.text(col.label, 35 + idx * colWidth, y + 5, {
          width: colWidth - 10,
          ellipsis: true,
        });
      });

      y += 22;

      // Data Rows
      doc.font('Helvetica').fontSize(8).fillColor('#334155');
      data.forEach((row, rowIdx) => {
        if (y > doc.page.height - 50) {
          doc.addPage();
          y = 35;
        }

        if (rowIdx % 2 === 1) {
          doc.rect(30, y - 2, doc.page.width - 60, 16).fill('#F8FAFC');
          doc.fillColor('#334155');
        }

        columns.forEach((col, colIdx) => {
          const val = row[col.key];
          const text = toCellString(val) || '—';
          doc.text(text, 35 + colIdx * colWidth, y + 2, {
            width: colWidth - 10,
            ellipsis: true,
          });
        });

        y += 16;
      });

      doc.end();
    });
  }
}

export const exportService = new ExportService();

