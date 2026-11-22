import type { CompanySettings, Invoice } from '../types/billing';
import { formatDateVE, formatNumberVE } from '../utils/venezuela';

interface InvoiceSheetProps {
  invoice: Invoice;
  settings: CompanySettings;
  compact?: boolean;
}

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

export function InvoiceSheet({ invoice, settings, compact = false }: InvoiceSheetProps) {
  const client = invoice.clientSnapshot;
  const t = invoice.totals;
  const rate = invoice.bcvRate || settings.bcvRate || 1;
  const brand = splitBrandName(settings);
  const ctrl = splitControlNumber(invoice.controlNumber);
  const ship = invoice.shippingDetails;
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

  return (
    <div
      style={{ fontFamily: '"Times New Roman", Times, serif' }}
      className={`print-only-sheet bg-white text-[#111111] mx-auto flex flex-col justify-between shadow-md border border-slate-300 ${
        compact ? 'p-5 sm:p-6 min-h-[760px] text-[10.5px]' : 'p-[14mm] sm:p-[16mm] min-h-[279.4mm] max-w-[215.9mm] text-[11px]'
      }`}
    >
      {/* TOP SECTION */}
      <div>
        {/* ENCABEZADO */}
        <header className="flex justify-between items-start pb-2 border-b-2 border-[#b81d24] gap-3">
          <div className="w-[48%]">
            <div
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
              className="text-[11px] font-bold text-right mb-0.5"
            >
              RIF.: {settings.rif}
            </div>
            <div className={`font-bold tracking-tight leading-none ${compact ? 'text-xl' : 'text-[26px]'}`}>
              <span className={compact ? 'text-3xl' : 'text-[42px]'}>{brand.initials}</span>{' '}
              <span>{brand.rest}</span>
            </div>
          </div>

          <div
            style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
            className="w-[50%] text-[9.5px] text-center leading-[1.35] pt-1"
          >
            <div>{settings.fiscalAddress}</div>
            <div>
              {settings.city}, Edo. {settings.state}. Telfs.: {settings.phone}
            </div>
            <div>Email: {settings.email}</div>
          </div>
        </header>

        {/* NÚMERO DE CONTROL */}
        <div className={`text-right mt-3 ${compact ? 'mb-5' : 'mb-8'}`}>
          {invoice.status === 'Anulada' && (
            <span
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
              className="mr-4 text-xs font-bold text-red-700 border border-red-700 px-2 py-0.5"
            >
              ANULADA
            </span>
          )}
          <span
            style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
            className="text-[11px] font-bold mr-1.5"
          >
            FORMA LIBRE Nº DE CONTROL
          </span>
          <span
            style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
            className="text-[16px] font-bold"
          >
            {ctrl.prefix}
          </span>
          <span
            style={{ fontFamily: '"Courier New", Courier, monospace' }}
            className="text-[21px] font-bold text-[#8b1e24] tracking-wider"
          >
            {ctrl.number}
          </span>
        </div>

        {/* DATOS DEL CLIENTE Y FACTURA */}
        <section className="leading-[1.35] mb-3">
          <div className="flex justify-between gap-4 mb-3">
            <div className="w-[65%] space-y-0.5">
              <div className="flex">
                <span className="w-[95px] font-bold shrink-0">SEÑORES:</span>
                <span className="font-normal uppercase">{client.businessName}</span>
              </div>
              <div className="flex">
                <span className="w-[95px] font-bold shrink-0">DIRECCION:</span>
                <span className="uppercase">
                  {client.fiscalAddress}
                  <br />
                  {client.municipality ? `${client.municipality}, ` : ''}
                  {client.city}, EDO. {client.state}
                  {client.postalCode ? (
                    <>
                      <br />
                      ZONA POSTAL {client.postalCode}
                    </>
                  ) : null}
                </span>
              </div>
            </div>

            <div className="w-[33%] space-y-0.5">
              <div className="flex">
                <span className="w-[100px] font-bold shrink-0">FACTURA Nº</span>
                <span className="font-mono font-semibold">{invoice.invoiceNumber}</span>
              </div>
              <div className="flex">
                <span className="w-[100px] font-bold shrink-0">FECHA</span>
                <span className="tabular-nums">{formatDateVE(invoice.issueDate)}</span>
              </div>
              <div className="flex">
                <span className="w-[100px] font-bold shrink-0">VENCIMIENTO</span>
                <span className="tabular-nums">{formatDateVE(invoice.dueDate)}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-[95px_1fr_105px_1fr] gap-y-0.5 mb-2.5">
            <div className="font-bold">RIF.:</div>
            <div>{client.rifFormatted}</div>
            <div></div>
            <div></div>

            <div className="font-bold">REFERENCIA</div>
            <div className="uppercase">{ship?.reference || 'N/A'}</div>
            <div className="font-bold">M/N</div>
            <div className="uppercase">{ship?.vessel || 'N/A'}</div>

            <div className="font-bold">LINEA</div>
            <div className="uppercase">{ship?.line || 'N/A'}</div>
            <div className="font-bold">VIAJE / FECHA</div>
            <div className="uppercase">{ship?.voyageDate || 'N/A'}</div>

            <div className="font-bold">ORIGEN</div>
            <div className="uppercase">{ship?.origin || 'N/A'}</div>
            <div className="font-bold">EMBARCADOR</div>
            <div className="uppercase">{ship?.shipper || 'N/A'}</div>
          </div>

          <div className="grid grid-cols-[95px_1fr_105px_1fr] gap-y-0.5 mt-2">
            <div className="font-bold">DESTINO</div>
            <div className="uppercase">{ship?.destination || `${client.city}, VE`}</div>
            <div className="font-bold">CONSIGNATARIO</div>
            <div className="uppercase">{ship?.consignee || client.businessName}</div>
          </div>

          <div className="mt-2 space-y-0.5">
            <div className="flex">
              <span className="w-[115px] font-bold shrink-0">Nº BULTOS/SIGI</span>
              <span className="uppercase">{ship?.packages || 'N/A'}</span>
            </div>
            <div className="flex">
              <span className="w-[115px] font-bold shrink-0">CONTENIDO</span>
              <span className="uppercase">{ship?.contents || 'N/A'}</span>
            </div>
            <div className="flex mt-1.5">
              <span className="w-[115px] font-bold shrink-0">OBSERVACIONES</span>
              <span>
                {invoice.notes
                  ? `${invoice.notes} (Tasa BCV Ref: Bs. ${formatNumberVE(rate)} / USD)`
                  : `Tasa BCV Ref: Bs. ${formatNumberVE(rate)} / USD · Ref. Total: $ ${formatNumberVE(t.totalUsd)}`}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* TABLA DE CONCEPTOS */}
      <section className="flex-1 flex flex-col mt-1">
        <table className="w-full border-collapse text-[11.5px]">
          <thead>
            <tr className="border-t-[1.5px] border-b-[1.5px] border-black">
              <th className="w-[10%] py-1.5 px-1 font-bold text-center">ITEM</th>
              <th className="w-[42%] py-1.5 px-1 font-bold text-center">DESCRIPCION</th>
              <th className="w-[8%] py-1.5 px-1 font-bold text-center leading-tight">
                IVA
                <br />%
              </th>
              <th className="w-[10%] py-1.5 px-1 font-bold text-center">CANT</th>
              <th className="w-[15%] py-1.5 px-1 font-bold text-center leading-tight">
                PRECIO
                <br />
                UNITARIO
              </th>
              <th className="w-[15%] py-1.5 px-1 font-bold text-center leading-tight">
                TOTAL
                <br />
                Bs.
              </th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-400 italic">
                  Agregue líneas para previsualizar el detalle de la factura.
                </td>
              </tr>
            ) : (
              invoice.items.map((item, idx) => {
                const unitVes = item.unitPriceUsd * rate;
                const lineNetVes =
                  item.quantity *
                  unitVes *
                  (1 - (item.discountPercent || 0) / 100);
                return (
                  <tr key={item.id || idx}>
                    <td className="py-4 px-1.5 text-center align-bottom tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-4 px-1.5 text-left align-bottom whitespace-pre-line">
                      {item.description}
                    </td>
                    <td className="py-4 px-1.5 text-center align-bottom">
                      {item.taxRate === '0' ? 'EXENTO' : `${item.taxRate}%`}
                    </td>
                    <td className="py-4 px-1.5 text-center align-bottom tabular-nums">
                      {formatNumberVE(item.quantity)}
                    </td>
                    <td className="py-4 px-1.5 text-right align-bottom tabular-nums">
                      {formatNumberVE(unitVes)}
                    </td>
                    <td className="py-4 px-1.5 text-right align-bottom tabular-nums">
                      {formatNumberVE(lineNetVes)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <div className={compact ? 'flex-1 min-h-[90px]' : 'flex-1 min-h-[180px]'} />
      </section>

      {/* TOTALES Y PIE DE PÁGINA */}
      <div>
        <section className="border-t-[1.5px] border-b-[1.5px] border-black py-1.5 flex justify-between text-[11px] gap-4">
          <div className="w-[55%] flex flex-col justify-between">
            <div>
              <div className="italic font-bold text-[9.5px]">
                {settings.invoiceFooterNote || 'NOTA: IVA CALCULADO SEGÚN ARTº 10 DE LA LEY DEL I.V.A.'}
              </div>
              <div className="italic font-bold text-[10px] mt-1 uppercase">
                CONDICIÓN DE PAGO: {invoice.paymentCondition}
              </div>
            </div>
            <div className="text-right pr-6 font-bold mt-2">
              IVA &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; {t.taxable8Ves > 0 && t.taxable16Ves === 0 ? '8%' : '16%'}
            </div>
          </div>

          <div className="w-[42%] space-y-0.5">
            <div className="flex justify-between px-1 font-bold">
              <span>Sub-Total Bs.</span>
              <span className="tabular-nums">{formatNumberVE(t.subtotalVes)}</span>
            </div>

            {t.exemptVes > 0 && (
              <div className="flex justify-between px-1">
                <span>Monto Exento (E) Bs.</span>
                <span className="tabular-nums">{formatNumberVE(t.exemptVes)}</span>
              </div>
            )}

            <div className="flex justify-between px-1 mt-2">
              <span className="tabular-nums">{formatNumberVE(t.taxable16Ves)}</span>
              <span className="tabular-nums">{formatNumberVE(t.iva16Ves)}</span>
            </div>

            {t.taxable8Ves > 0 && (
              <div className="flex justify-between px-1">
                <span className="tabular-nums">Base 8%: {formatNumberVE(t.taxable8Ves)}</span>
                <span className="tabular-nums">{formatNumberVE(t.iva8Ves)}</span>
              </div>
            )}

            {t.retentionIvaVes > 0 && (
              <div className="flex justify-between px-1">
                <span>Retención IVA ({client.retentionRate}%)</span>
                <span className="tabular-nums">-{formatNumberVE(t.retentionIvaVes)}</span>
              </div>
            )}

            {t.igtfVes > 0 && (
              <div className="flex justify-between px-1">
                <span>IGTF (3% Divisas)</span>
                <span className="tabular-nums">{formatNumberVE(t.igtfVes)}</span>
              </div>
            )}

            <div className="flex justify-between px-1 font-bold">
              <span>Total Bs.</span>
              <span className="tabular-nums">{formatNumberVE(t.totalVes)}</span>
            </div>
          </div>
        </section>

        {/* PIE DE IMPRENTA */}
        <footer
          style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
          className="mt-8 text-[7.5px]"
        >
          <div className="border border-black flex justify-between items-center px-1.5 py-1 gap-1">
            <div className="w-[44%] leading-[1.25]">
              <strong>{printer.printerName}</strong> {printer.printerLegalName} RIF.:{' '}
              {printer.printerRif}
              <br />
              {printer.printerAddress}
            </div>
            <div className="w-[24%] border-l border-black pl-1.5 leading-[1.25]">
              {printer.providencia}
              <br />
              {printer.authorizationCode}
              <br />
              {printer.authorizationDateRegion}
            </div>
            <table className="w-[31%] border-collapse text-center text-[7.5px]">
              <thead>
                <tr>
                  <th rowSpan={2} className="border border-black px-1 py-0.5 font-bold">
                    FECHA
                  </th>
                  <th rowSpan={2} className="border border-black px-1 py-0.5 font-bold">
                    CANT.
                  </th>
                  <th colSpan={2} className="border border-black px-1 py-0.5 font-bold">
                    Nº DE CONTROL
                  </th>
                </tr>
                <tr>
                  <th className="border border-black px-1 py-0.5 font-bold">Desde el Nº:</th>
                  <th className="border border-black px-1 py-0.5 font-bold">Hasta el Nº:</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black px-1 py-0.5 font-bold">{printer.printDate}</td>
                  <td className="border border-black px-1 py-0.5 font-bold">
                    {printer.printQuantity}
                  </td>
                  <td className="border border-black px-1 py-0.5 font-bold">
                    {printer.controlRangeFrom}
                  </td>
                  <td className="border border-black px-1 py-0.5 font-bold">
                    {printer.controlRangeTo}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="flex justify-between mt-1 font-bold text-[8.5px]">
            <span>ORIGINAL - CLIENTE</span>
            <span>ESTE DOCUMENTO VA SIN TACHADURA NI ENMENDADURA</span>
            <span className="w-20" />
          </div>
        </footer>
      </div>
    </div>
  );
}
