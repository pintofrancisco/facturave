import PDFDocument from 'pdfkit';
import type { CompanySettings, Invoice } from '../src/types/billing.ts';
import { formatDateVE, formatNumberVE } from '../src/utils/venezuela.ts';

function splitBrandName(settings: CompanySettings): { initials: string; rest: string } {
  const source = (settings.tradeName || settings.businessName || '').trim();
  const parts = source.split(/\s+/);
  if (parts.length <= 1) {
    return { initials: source.slice(0, 2), rest: source.slice(2) };
  }
  return { initials: parts[0], rest: parts.slice(1).join(' ') };
}

function splitControlNumber(controlNumber: string): { prefix: string; number: string } {
  const idx = controlNumber.indexOf('-');
  if (idx === -1) return { prefix: '00-', number: controlNumber };
  return {
    prefix: controlNumber.slice(0, idx + 1),
    number: controlNumber.slice(idx + 1),
  };
}

export function generateInvoicePdfBuffer(invoice: Invoice, settings: CompanySettings): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margins: { top: 42, bottom: 38, left: 50, right: 50 },
      info: {
        Title: `Factura ${invoice.invoiceNumber} - ${settings.tradeName || settings.businessName}`,
        Author: settings.businessName,
        Subject: `Factura Forma Libre ${invoice.invoiceNumber} / Control ${invoice.controlNumber}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width; // 612 pt
    const left = 50;
    const right = pageWidth - 50;
    const contentWidth = right - left; // 512 pt

    const ink = '#111111';
    const redHeader = '#b81d24';
    const redControl = '#8b1e24';

    const rate = invoice.bcvRate || settings.bcvRate || 1;
    const brand = splitBrandName(settings);
    const ctrl = splitControlNumber(invoice.controlNumber);
    const client = invoice.clientSnapshot;
    const ship = invoice.shippingDetails;
    const t = invoice.totals;
    const printer = settings.printerAuth || {
      printerName: 'IBENCA',
      printerLegalName: 'IMPRESOS Y SUMINISTROS DE VENEZUELA IBENCA, C.A.',
      printerRif: 'J-31212877-1',
      printerAddress: 'Zona Industrial Castillito Av. 101 C.C. 4 AM. Local 18 San Diego. Edo. Carabobo',
      providencia: 'Providencia 0071',
      authorizationCode: 'Autorización SENIAT/10/00283',
      authorizationDateRegion: '18/02/2008 REGIÓN CENTRAL',
      printDate: '14/05/2015',
      printQuantity: '500',
      controlRangeFrom: '00-0001051',
      controlRangeTo: '00-0001550',
    };

    // 1. HEADER
    const headerTop = 42;
    const leftBrandW = contentWidth * 0.48;
    const rightAddrW = contentWidth * 0.5;
    const rightAddrX = right - rightAddrW;

    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(`RIF.: ${settings.rif}`, left, headerTop, { width: leftBrandW, align: 'right' });

    const brandY = doc.y + 1;
    doc
      .fillColor(ink)
      .font('Times-Bold')
      .fontSize(32)
      .text(brand.initials + ' ', left, brandY, { continued: true })
      .fontSize(20)
      .text(brand.rest);
    const brandEndY = doc.y;

    doc
      .fillColor(ink)
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        `${settings.fiscalAddress}\n${settings.city}, Edo. ${settings.state}. Telfs.: ${settings.phone}\nEmail: ${settings.email}`,
        rightAddrX,
        headerTop + 3,
        { width: rightAddrW, align: 'center', lineGap: 1.5 }
      );
    const addrEndY = doc.y;

    let y = Math.max(brandEndY, addrEndY) + 7;
    doc
      .moveTo(left, y)
      .lineTo(right, y)
      .lineWidth(1.8)
      .strokeColor(redHeader)
      .stroke();

    // 2. FORMA LIBRE N° DE CONTROL
    y += 10;
    const ctrlLabel = 'FORMA LIBRE Nº DE CONTROL  ';
    doc.font('Helvetica-Bold').fontSize(8.5);
    const labelW = doc.widthOfString(ctrlLabel);
    doc.font('Helvetica-Bold').fontSize(12);
    const prefixW = doc.widthOfString(ctrl.prefix);
    doc.font('Courier-Bold').fontSize(16);
    const numW = doc.widthOfString(ctrl.number);

    const totalCtrlW = labelW + prefixW + numW;
    let cx = right - totalCtrlW;

    doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5).text(ctrlLabel, cx, y + 4, { lineBreak: false });
    cx += labelW;
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(12).text(ctrl.prefix, cx, y + 2, { lineBreak: false });
    cx += prefixW;
    doc.fillColor(redControl).font('Courier-Bold').fontSize(16).text(ctrl.number, cx, y, { lineBreak: false });

    y += 32;

    // 3. CLIENTE & METADATA DE FACTURA
    const clientColW = contentWidth * 0.64;
    const metaColX = left + contentWidth * 0.67;
    const metaColW = contentWidth * 0.33;

    const topInfoY = y;
    doc.fillColor(ink).font('Times-Bold').fontSize(9).text('SEÑORES:', left, y);
    doc
      .font('Times-Roman')
      .fontSize(9)
      .text(client.businessName.toUpperCase(), left + 75, y, { width: clientColW - 75 });

    let leftInfoY = doc.y + 2;
    doc.font('Times-Bold').text('DIRECCION:', left, leftInfoY);
    const addrLines = [
      client.fiscalAddress.toUpperCase(),
      `${client.municipality ? client.municipality.toUpperCase() + ', ' : ''}${client.city.toUpperCase()}, EDO. ${client.state.toUpperCase()}`,
      client.postalCode ? `ZONA POSTAL ${client.postalCode}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    doc
      .font('Times-Roman')
      .text(addrLines, left + 75, leftInfoY, { width: clientColW - 75, lineGap: 1 });
    leftInfoY = doc.y;

    // Right invoice metadata
    const drawMetaLine = (label: string, val: string, rowY: number) => {
      doc.font('Times-Bold').fontSize(9).text(label, metaColX, rowY, { width: 85 });
      doc.font('Times-Roman').fontSize(9).text(val, metaColX + 86, rowY, { width: metaColW - 86 });
    };
    drawMetaLine('FACTURA Nº', invoice.invoiceNumber, topInfoY);
    drawMetaLine('FECHA', formatDateVE(invoice.issueDate), topInfoY + 13);
    drawMetaLine('VENCIMIENTO', formatDateVE(invoice.dueDate), topInfoY + 26);

    y = Math.max(leftInfoY, topInfoY + 42) + 8;

    // Shipping Grid
    const col1 = left;
    const col2 = left + 75;
    const col3 = left + 215;
    const col4 = left + 305;

    const drawGridRow = (l1: string, v1: string, l2: string, v2: string) => {
      doc.font('Times-Bold').fontSize(8.8).text(l1, col1, y);
      doc.font('Times-Roman').fontSize(8.8).text(v1, col2, y, { width: 135 });
      if (l2) {
        doc.font('Times-Bold').fontSize(8.8).text(l2, col3, y);
        doc.font('Times-Roman').fontSize(8.8).text(v2, col4, y, { width: right - col4 });
      }
      y += 12;
    };

    drawGridRow('RIF.:', client.rifFormatted, '', '');
    drawGridRow('REFERENCIA', (ship?.reference || 'N/A').toUpperCase(), 'M/N', (ship?.vessel || 'N/A').toUpperCase());
    drawGridRow('LINEA', (ship?.line || 'N/A').toUpperCase(), 'VIAJE / FECHA', (ship?.voyageDate || 'N/A').toUpperCase());
    drawGridRow('ORIGEN', (ship?.origin || 'N/A').toUpperCase(), 'EMBARCADOR', (ship?.shipper || 'N/A').toUpperCase());
    y += 4;
    drawGridRow('DESTINO', (ship?.destination || `${client.city}, VE`).toUpperCase(), 'CONSIGNATARIO', (ship?.consignee || client.businessName).toUpperCase());

    y += 4;
    doc.font('Times-Bold').fontSize(8.8).text('Nº BULTOS/SIGI', col1, y);
    doc.font('Times-Roman').text((ship?.packages || 'N/A').toUpperCase(), left + 95, y);
    y += 12;
    doc.font('Times-Bold').text('CONTENIDO', col1, y);
    doc.font('Times-Roman').text((ship?.contents || 'N/A').toUpperCase(), left + 95, y);
    y += 14;
    doc.font('Times-Bold').text('OBSERVACIONES', col1, y);
    const obsText = invoice.notes
      ? `${invoice.notes} (Tasa BCV Ref: Bs. ${formatNumberVE(rate)} / USD)`
      : `Tasa BCV Ref: Bs. ${formatNumberVE(rate)} / USD · Ref. Total: $ ${formatNumberVE(t.totalUsd)}`;
    doc.font('Times-Roman').text(obsText, left + 95, y, { width: contentWidth - 95 });
    y = doc.y + 10;

    // 4. TABLA DE ARTÍCULOS
    const colWidths = {
      item: contentWidth * 0.1,
      desc: contentWidth * 0.42,
      iva: contentWidth * 0.08,
      cant: contentWidth * 0.1,
      unit: contentWidth * 0.15,
      tot: contentWidth * 0.15,
    };

    const colX = {
      item: left,
      desc: left + colWidths.item,
      iva: left + colWidths.item + colWidths.desc,
      cant: left + colWidths.item + colWidths.desc + colWidths.iva,
      unit: left + colWidths.item + colWidths.desc + colWidths.iva + colWidths.cant,
      tot: left + colWidths.item + colWidths.desc + colWidths.iva + colWidths.cant + colWidths.unit,
    };

    const drawTableHeader = (startY: number) => {
      doc.moveTo(left, startY).lineTo(right, startY).lineWidth(1.2).strokeColor('#000000').stroke();
      const thY = startY + 5;
      doc.fillColor(ink).font('Times-Bold').fontSize(8.8);
      doc.text('ITEM', colX.item, thY + 4, { width: colWidths.item, align: 'center' });
      doc.text('DESCRIPCION', colX.desc, thY + 4, { width: colWidths.desc, align: 'center' });
      doc.text('IVA\n%', colX.iva, thY, { width: colWidths.iva, align: 'center' });
      doc.text('CANT', colX.cant, thY + 4, { width: colWidths.cant, align: 'center' });
      doc.text('PRECIO\nUNITARIO', colX.unit, thY, { width: colWidths.unit, align: 'center' });
      doc.text('TOTAL\nBs.', colX.tot, thY, { width: colWidths.tot, align: 'center' });

      const bottomLineY = startY + 28;
      doc.moveTo(left, bottomLineY).lineTo(right, bottomLineY).lineWidth(1.2).strokeColor('#000000').stroke();
      return bottomLineY + 10;
    };

    y = drawTableHeader(y);

    const footerReservedHeight = 175;
    const maxBodyY = doc.page.height - footerReservedHeight;

    invoice.items.forEach((item, idx) => {
      const unitVes = item.unitPriceUsd * rate;
      const lineNetVes = item.quantity * unitVes * (1 - (item.discountPercent || 0) / 100);
      const descH = doc.font('Times-Roman').fontSize(9.5).heightOfString(item.description, {
        width: colWidths.desc - 8,
      });
      const rowH = Math.max(24, descH + 14);

      if (y + rowH > maxBodyY) {
        doc.addPage();
        y = 42;
        y = drawTableHeader(y);
      }

      const alignBottomY = y + rowH - 12;
      doc.fillColor(ink).font('Times-Roman').fontSize(9.5);
      doc.text(String(idx + 1).padStart(2, '0'), colX.item, alignBottomY, {
        width: colWidths.item,
        align: 'center',
      });
      doc.text(item.description, colX.desc + 4, y + 6, { width: colWidths.desc - 8, align: 'left' });
      doc.text(item.taxRate === '0' ? 'EXENTO' : `${item.taxRate}%`, colX.iva, alignBottomY, {
        width: colWidths.iva,
        align: 'center',
      });
      doc.text(formatNumberVE(item.quantity), colX.cant, alignBottomY, {
        width: colWidths.cant,
        align: 'center',
      });
      doc.text(formatNumberVE(unitVes), colX.unit, alignBottomY, {
        width: colWidths.unit - 4,
        align: 'right',
      });
      doc.text(formatNumberVE(lineNetVes), colX.tot, alignBottomY, {
        width: colWidths.tot - 4,
        align: 'right',
      });

      y += rowH;
    });

    // 5. TOTALES (anchored near bottom above printer footer)
    const totalsTopY = Math.max(y + 12, doc.page.height - 170);
    doc.moveTo(left, totalsTopY).lineTo(right, totalsTopY).lineWidth(1.2).strokeColor('#000000').stroke();

    const tyStart = totalsTopY + 6;
    const leftNotesW = contentWidth * 0.55;
    const rightTotalsX = left + contentWidth * 0.58;
    const rightTotalsW = contentWidth * 0.42;

    doc
      .fillColor(ink)
      .font('Times-BoldItalic')
      .fontSize(8)
      .text(
        settings.invoiceFooterNote || 'NOTA: IVA CALCULADO SEGÚN ARTº 10 DE LA LEY DEL I.V.A.',
        left,
        tyStart,
        { width: leftNotesW }
      );
    doc
      .font('Times-BoldItalic')
      .fontSize(8.5)
      .text(`CONDICIÓN DE PAGO: ${invoice.paymentCondition.toUpperCase()}`, left, doc.y + 3, {
        width: leftNotesW,
      });

    let rty = tyStart;
    doc.font('Times-Bold').fontSize(9);
    doc.text('Sub-Total Bs.', rightTotalsX, rty, { width: rightTotalsW * 0.55 });
    doc.text(formatNumberVE(t.subtotalVes), rightTotalsX + rightTotalsW * 0.55, rty, {
      width: rightTotalsW * 0.45,
      align: 'right',
    });
    rty += 13;

    if (t.exemptVes > 0) {
      doc.font('Times-Roman').fontSize(9);
      doc.text('Monto Exento (E) Bs.', rightTotalsX, rty, { width: rightTotalsW * 0.55 });
      doc.text(formatNumberVE(t.exemptVes), rightTotalsX + rightTotalsW * 0.55, rty, {
        width: rightTotalsW * 0.45,
        align: 'right',
      });
      rty += 12;
    }

    // IVA line aligned with "IVA  16%" on left
    rty += 4;
    doc
      .font('Times-Bold')
      .fontSize(9)
      .text(
        `IVA      ${t.taxable8Ves > 0 && t.taxable16Ves === 0 ? '8%' : '16%'}`,
        left,
        rty,
        { width: leftNotesW - 22, align: 'right' }
      );
    doc.font('Times-Roman').fontSize(9);
    doc.text(formatNumberVE(t.taxable16Ves), rightTotalsX, rty, { width: rightTotalsW * 0.55 });
    doc.text(formatNumberVE(t.iva16Ves), rightTotalsX + rightTotalsW * 0.55, rty, {
      width: rightTotalsW * 0.45,
      align: 'right',
    });
    rty += 13;

    if (t.taxable8Ves > 0) {
      doc.text(`Base 8%: ${formatNumberVE(t.taxable8Ves)}`, rightTotalsX, rty, {
        width: rightTotalsW * 0.55,
      });
      doc.text(formatNumberVE(t.iva8Ves), rightTotalsX + rightTotalsW * 0.55, rty, {
        width: rightTotalsW * 0.45,
        align: 'right',
      });
      rty += 12;
    }

    if (t.retentionIvaVes > 0) {
      doc.text(`Retención IVA (${client.retentionRate}%)`, rightTotalsX, rty, {
        width: rightTotalsW * 0.55,
      });
      doc.text(`-${formatNumberVE(t.retentionIvaVes)}`, rightTotalsX + rightTotalsW * 0.55, rty, {
        width: rightTotalsW * 0.45,
        align: 'right',
      });
      rty += 12;
    }

    if (t.igtfVes > 0) {
      doc.text('IGTF (3% Divisas)', rightTotalsX, rty, { width: rightTotalsW * 0.55 });
      doc.text(formatNumberVE(t.igtfVes), rightTotalsX + rightTotalsW * 0.55, rty, {
        width: rightTotalsW * 0.45,
        align: 'right',
      });
      rty += 12;
    }

    doc.font('Times-Bold').fontSize(9.5);
    doc.text('Total Bs.', rightTotalsX, rty, { width: rightTotalsW * 0.55 });
    doc.text(formatNumberVE(t.totalVes), rightTotalsX + rightTotalsW * 0.55, rty, {
      width: rightTotalsW * 0.45,
      align: 'right',
    });

    const totalsBottomY = rty + 16;
    doc.moveTo(left, totalsBottomY).lineTo(right, totalsBottomY).lineWidth(1.2).strokeColor('#000000').stroke();

    // 6. PIE DE IMPRENTA
    const printerY = totalsBottomY + 24;
    const printerBoxH = 34;
    doc
      .rect(left, printerY, contentWidth, printerBoxH)
      .lineWidth(0.8)
      .strokeColor('#000000')
      .stroke();

    const pCol1W = contentWidth * 0.44;
    const pCol2X = left + pCol1W;
    const pCol2W = contentWidth * 0.24;
    const pCol3X = pCol2X + pCol2W;
    const pCol3W = contentWidth * 0.32;

    doc
      .font('Helvetica-Bold')
      .fontSize(6)
      .text(
        `${printer.printerName} `,
        left + 4,
        printerY + 5,
        { width: pCol1W - 8, continued: true }
      )
      .font('Helvetica')
      .text(`${printer.printerLegalName} RIF.: ${printer.printerRif}\n${printer.printerAddress}`, {
        lineGap: 1.5,
      });

    doc
      .moveTo(pCol2X, printerY + 3)
      .lineTo(pCol2X, printerY + printerBoxH - 3)
      .lineWidth(0.7)
      .stroke();

    doc
      .font('Helvetica')
      .fontSize(6)
      .text(
        `${printer.providencia}\n${printer.authorizationCode}\n${printer.authorizationDateRegion}`,
        pCol2X + 5,
        printerY + 5,
        { width: pCol2W - 8, lineGap: 1.5 }
      );

    // Mini Control Table inside Printer Box
    const tblX = pCol3X + 2;
    const tblY = printerY + 3;
    const tblW = pCol3W - 6;
    const tblH = printerBoxH - 6;
    const c1 = tblW * 0.24;
    const c2 = tblW * 0.16;
    const c3 = tblW * 0.3;
    const c4 = tblW * 0.3;

    doc.rect(tblX, tblY, tblW, tblH).lineWidth(0.6).stroke();
    doc.moveTo(tblX + c1, tblY).lineTo(tblX + c1, tblY + tblH).stroke();
    doc.moveTo(tblX + c1 + c2, tblY).lineTo(tblX + c1 + c2, tblY + tblH).stroke();
    doc.moveTo(tblX + c1 + c2 + c3, tblY + 9).lineTo(tblX + c1 + c2 + c3, tblY + tblH).stroke();
    doc.moveTo(tblX + c1 + c2, tblY + 9).lineTo(tblX + tblW, tblY + 9).stroke();
    doc.moveTo(tblX, tblY + 18).lineTo(tblX + tblW, tblY + 18).stroke();

    doc.font('Helvetica').fontSize(5.5);
    doc.text('FECHA', tblX, tblY + 6, { width: c1, align: 'center' });
    doc.text('CANT.', tblX + c1, tblY + 6, { width: c2, align: 'center' });
    doc.text('Nº DE CONTROL', tblX + c1 + c2, tblY + 2, { width: c3 + c4, align: 'center' });
    doc.text('Desde el Nº:', tblX + c1 + c2, tblY + 11, { width: c3, align: 'center' });
    doc.text('Hasta el Nº:', tblX + c1 + c2 + c3, tblY + 11, { width: c4, align: 'center' });

    doc.font('Helvetica-Bold').fontSize(5.5);
    doc.text(printer.printDate, tblX, tblY + 20, { width: c1, align: 'center' });
    doc.text(printer.printQuantity, tblX + c1, tblY + 20, { width: c2, align: 'center' });
    doc.text(printer.controlRangeFrom, tblX + c1 + c2, tblY + 20, { width: c3, align: 'center' });
    doc.text(printer.controlRangeTo, tblX + c1 + c2 + c3, tblY + 20, { width: c4, align: 'center' });

    const bottomNoteY = printerY + printerBoxH + 5;
    doc.font('Helvetica-Bold').fontSize(7);
    doc.text('ORIGINAL - CLIENTE', left, bottomNoteY);
    doc.text('ESTE DOCUMENTO VA SIN TACHADURA NI ENMENDADURA', left, bottomNoteY, {
      width: contentWidth,
      align: 'center',
    });

    doc.end();
  });
}
