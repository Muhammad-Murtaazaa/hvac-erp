"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Printer, ArrowLeft, Download } from "lucide-react";
import { SkeletonDocument } from "@/components/shared/SkeletonTable";
import { parseInvoiceMetadata } from "@/lib/invoiceHelper";
import { formatDateDisplay } from "@/lib/dateUtils";
import { buildPdfFileName } from "@/lib/pdfFileName";

// Number to Words Helper
function numberToWords(num: number): string {
  const a = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const convert = (n: number): string => {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? " " + a[n % 10] : "");
    if (n < 1000) return a[Math.floor(n / 100)] + " Hundred" + (n % 100 !== 0 ? " and " + convert(n % 100) : "");
    if (n < 1000000) return convert(Math.floor(n / 1000)) + " Thousand" + (n % 1000 !== 0 ? " " + convert(n % 1000) : "");
    if (n < 1000000000) return convert(Math.floor(n / 1000000)) + " Million" + (n % 1000000 !== 0 ? " " + convert(n % 1000000) : "");
    return convert(Math.floor(n / 1000000000)) + " Billion" + (n % 1000000000 !== 0 ? " " + convert(n % 1000000000) : "");
  };

  const whole = Math.floor(num);
  if (whole === 0) return "Zero only";
  return convert(whole) + " only";
}

export default function InvoicePdfPage() {
  const params = useParams();
  const router = useRouter();
  const invoiceId = params.id as string;

  const [invoice, setInvoice] = useState<any>(null);
  const [selectedCompany, setSelectedCompany] = useState<"TCE" | "TECAIR" | "MTS" | "GREEN_LEAVES">(() => {
    if (typeof window !== "undefined") {
      const active = localStorage.getItem("active_company");
      if (active === "TECAIR") return "TECAIR";
    }
    return "TCE";
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeWorkspace, setActiveWorkspace] = useState<string>("TCE");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setActiveWorkspace(localStorage.getItem("active_company") || "TCE");
    }
  }, []);

  useEffect(() => {
    const fetchInvoice = async () => {
      const token = localStorage.getItem("token");
      try {
        const res = await fetch(`/api/sales/invoice/${invoiceId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load invoice details");
        setInvoice(data.invoice);
        if (data.invoice) {
          const meta = parseInvoiceMetadata(data.invoice.notes, data.invoice);
          const activeCo = localStorage.getItem("active_company") || "TCE";
          const defaultCo = activeCo === "TECAIR" ? "TECAIR" : "TCE";
          const initialCompany: "TCE" | "TECAIR" | "MTS" | "GREEN_LEAVES" =
            ((data.invoice as any).company === "GREEN_LEAVES" || meta.company === "GREEN_LEAVES")
              ? "GREEN_LEAVES"
              : ((data.invoice as any).company === "TECAIR" || meta.company === "TECAIR")
              ? "TECAIR"
              : ((data.invoice as any).company === "MTS" || meta.company === "MTS")
              ? "MTS"
              : defaultCo;
          setSelectedCompany(initialCompany);

          document.title = buildPdfFileName({
            docType: "Invoice",
            partyName: data.invoice.customer?.name || data.invoice.clientName || "Customer",
            reference: data.invoice.invoiceNumber || data.invoice.id,
            extension: false,
          });
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    if (invoiceId) fetchInvoice();
  }, [invoiceId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6 flex items-center justify-center">
        <SkeletonDocument />
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 text-center">
        <p className="text-sm text-rose-500 font-bold mb-4">{error || "Invoice not found"}</p>
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Go Back
        </button>
      </div>
    );
  }

  // Calculate pricing using metadata
  const meta = parseInvoiceMetadata(invoice.notes, invoice);
  const subtotal = meta.subtotalAmount;
  const discountAmount = meta.discountAmount;
  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const taxAmount = meta.taxAmount;
  const computedTaxRate = meta.taxRate;
  const totalAmount = meta.totalAmount;
  const amountPaid = Math.round(Number(invoice.amountPaid || 0));
  const balanceDue = Math.max(0, Math.round(totalAmount - amountPaid));

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-900 py-8 px-4 print:bg-white print:py-0 print:px-0 print:m-0 print:min-h-0 print:h-auto">
      <style dangerouslySetInnerHTML={{ __html: `
        @page {
          size: A4 portrait;
          /* !important + later in document than globals.css, whose
             @page margin:0 !important otherwise wins and pushes the
             fixed footer (bottom:-14mm) off the page entirely. */
          margin: 12mm 14mm 12mm 14mm !important;
        }
        @media print {
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            width: auto !important;
            height: auto !important;
            min-height: 0 !important;
            color: #000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          /* Shell + page wrappers use min-h-screen (100vh). In Chrome
             print 100vh is the full sheet height, taller than the A4
             content area, so the document overflowed onto a second
             page and the table header repeated clipped at its top. */
          .min-h-screen, .h-full {
            min-height: 0 !important;
            height: auto !important;
          }
          * { color: #000 !important; }
          .page-container {
            display: block !important;
            min-height: 0 !important;
            height: auto !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 2mm 2mm 0 2mm !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            overflow: visible !important;
            box-sizing: border-box !important;
          }
          .page-content { flex: none !important; }
          /* Footer pinned to the bottom of EVERY printed page (letterhead
             style). The doc-sheet tfoot spacer below reserves its height on
             each page so content never runs underneath it; without the fixed
             pin Chrome drops the footer right after the content on the last
             page, leaving it floating mid-page. */
          .page-container .doc-sheet {
            font-size: 1rem !important;
            line-height: normal !important;
          }
          .page-container .doc-sheet > tbody > tr > td {
            padding: 0 !important;
          }
          .page-container .doc-sheet > tfoot > tr > td.doc-footer-spacer {
            height: 13mm !important;
            padding: 0 !important;
          }
          .page-footer {
            position: fixed !important;
            bottom: 0 !important;
            left: 2mm !important;
            right: 2mm !important;
            margin-top: 0 !important;
            background: #fff !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .overflow-x-auto {
            overflow: visible !important;
            margin-bottom: 4mm !important;
          }
          .page-container table {
            width: 100% !important;
            font-size: 10.5px !important;
            line-height: 1.25 !important;
          }
          .page-container thead { display: table-header-group !important; }
          .page-container tfoot { display: table-footer-group !important; }
          .page-container tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .page-container th,
          .page-container td { padding: 3.5px 5px !important; }
          .keep-together {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}} />
      {/* Top control bar */}
      <div className="max-w-4xl mx-auto mb-6 flex justify-between items-center print:hidden flex-wrap gap-3">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold transition-all"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Sales
        </button>

        {/* Company Letterhead Switcher */}
        <div className="flex items-center bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm gap-1">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 px-2">Letterhead:</span>
          {activeWorkspace !== "TECAIR" && (
            <button
              type="button"
              onClick={() => setSelectedCompany("TCE")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                selectedCompany === "TCE"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              🏢 TCE
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelectedCompany("TECAIR")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              selectedCompany === "TECAIR"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            }`}
          >
            ❄️ TECAIR
          </button>
          <button
            type="button"
            onClick={() => setSelectedCompany("MTS")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              selectedCompany === "MTS"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            }`}
          >
            ⚙️ MTS
          </button>
          <button
            type="button"
            onClick={() => setSelectedCompany("GREEN_LEAVES")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              selectedCompany === "GREEN_LEAVES"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            }`}
          >
            🍃 Green Leaves
          </button>
        </div>

        <div className="flex gap-2">
          <a
            href={`/api/pdf?type=invoice&id=${invoiceId}&company=${selectedCompany}&download=true`}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-500/10"
          >
            <Download className="w-4 h-4" /> Download PDF
          </a>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition-all"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>

      {/* Main A4 Document Paper Container */}
      <div className="page-container w-full max-w-[210mm] mx-auto box-border overflow-hidden bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-8 sm:p-12 lg:p-14 rounded-2xl shadow-xl print:border-none print:shadow-none print:m-0 print:max-w-none print:w-full print:bg-white text-black">
        <table className="doc-sheet w-full border-separate border-spacing-0"><tbody><tr><td className="p-0 align-top">
        <div className="page-content">
          {selectedCompany === "GREEN_LEAVES" ? (
            /* Official Green Leaves Letterhead Header */
            <div className="mb-3">
              <img src="/green leaves.png" alt="Green Leaves Pvt Ltd." className="w-full h-auto object-contain" />
            </div>
          ) : selectedCompany === "MTS" ? (
            /* Official MTS Letterhead Header */
            <div className="flex items-center gap-5 border-b-[3px] border-double border-black pb-2 mb-3">
              <div className="shrink-0">
                <img src="/MTS-logo.png" alt="MTS Logo" className="h-14 w-auto object-contain" />
              </div>
              <div className="flex-1">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-black uppercase font-sans">
                  MIA TECHNICAL SERVICES (PVT) LTD.
                </h1>
                <div className="text-[11px] text-black font-semibold mt-1 leading-tight">
                  <div>Plot # 2, Industrial Triangle, Model Town,</div>
                  <div>Kahuta Road, Islamabad, Federal 44000</div>
                  <div>PAK</div>
                </div>
              </div>
            </div>
          ) : selectedCompany === "TECAIR" ? (
            /* Official TECAIR Letterhead Header */
            <div className="border-b-2 border-black pb-2 mb-3">
              <img src="/TECAIR logo.png" alt="TECAIR Logo" className="h-14 w-auto object-contain" />
            </div>
          ) : (
            /* Universal TCE Header */
            <div className="flex items-center gap-4 border-b-2 border-black pb-3">
              <div className="shrink-0">
                <img src="/logo.png" alt="TCE Logo" className="h-16 w-auto object-contain" />
              </div>
              <div className="flex-1">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-black uppercase font-sans">
                  Technicool Engineering
                </h1>
                <div className="text-[11px] text-black tracking-wider uppercase font-bold">
                  MAKE YOUR DESIRE CLIMATE
                </div>
                <div className="flex justify-between text-[11px] text-black font-semibold mt-1.5 leading-relaxed">
                  <div>
                    Office No.22 Inside Aneesa Center Opp, MashAllah Electronics Khanewal Road Multan.<br />
                    NTN: G535752<br />
                    STRN: 3277876376780
                  </div>
                  <div className="text-right">
                    Web: www.technicool.com.pk<br />
                    Mobile: 03218304978
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Document Title */}
          <h2 className="text-base font-black tracking-wider text-black uppercase mb-3 mt-4 border-b border-black pb-1">
            BILLING INVOICE
          </h2>

          {/* Client and Meta Details Grid */}
          <div className="grid grid-cols-2 gap-8 text-[13px] mb-5">
            <div>
              <span className="text-black block font-bold">Bill To:</span>
              <div className="font-extrabold text-black text-sm mb-0.5">{invoice.clientName}</div>
              <div className="text-black font-semibold leading-relaxed whitespace-pre-line text-xs">
                <span className="font-bold text-black">Customer Address:</span>{" "}
                {invoice.customer?.address || invoice.clientAddress || "Walk-in client"}
              </div>
              {invoice.clientPhone && (
                <div className="text-black mt-0.5 font-bold text-xs">
                  <span className="font-bold">Phone:</span> {invoice.clientPhone}
                </div>
              )}
              {(meta.site || (invoice as any).site || invoice.deliveryOrder?.deliveryAddress) && (
                <div className="mt-2 pt-1.5 border-t border-dashed border-black/30 text-black">
                  <span className="font-bold block text-xs">Delivery / Site Address:</span>
                  <div className="font-semibold text-xs leading-relaxed whitespace-pre-line">
                    {(meta.site || (invoice as any).site || invoice.deliveryOrder?.deliveryAddress).trim()}
                  </div>
                </div>
              )}
            </div>

            <div className="text-right flex flex-col items-end">
              <div className="space-y-1">
                <div>
                  <span className="font-bold text-black">Invoice No.</span>{" "}
                  <span className="font-extrabold text-black font-mono text-sm">{invoice.invoiceNumber.replace("INV-", "")}</span>
                </div>
                {(invoice.poNumber || meta.poNumber || invoice.deliveryOrder?.poNumber) && (
                  <div>
                    <span className="font-bold text-black">PO No.</span>{" "}
                    <span className="font-extrabold text-black font-mono text-sm">
                      {invoice.poNumber || meta.poNumber || invoice.deliveryOrder?.poNumber}
                    </span>
                  </div>
                )}
                <div>
                  <span className="font-bold text-black">Date:</span>{" "}
                  <span className="font-bold text-black">
                    {formatDateDisplay(invoice.date, "en-GB")}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Subject Heading / Description */}
          {(invoice.subjectHeading || invoice.subjectDescription) && (
            <div className="mb-4 text-[13px]">
              {invoice.subjectHeading && (
                <div className="font-black uppercase tracking-wider text-black mb-0.5">
                  Subject: {invoice.subjectHeading}
                </div>
              )}
              {invoice.subjectDescription && (
                <div className="text-black whitespace-pre-line leading-relaxed font-semibold">
                  {invoice.subjectDescription}
                </div>
              )}
            </div>
          )}

          {/* Line Items Table with black solid borders */}
          <div className="overflow-x-auto mb-5">
            <table className="w-full text-left border-collapse text-[12.5px] border-2 border-black">
              <thead>
                <tr className="bg-slate-100 border-b-2 border-black font-bold text-black">
                  <th className="p-2 border-r-2 border-black text-center w-8">SrNo</th>
                  <th className="p-2 border-r-2 border-black w-14">Code</th>
                  <th className="p-2 border-r-2 border-black">Product / Service Name</th>
                  <th className="p-2 border-r-2 border-black text-center w-10">Unit</th>
                  <th className="p-2 border-r-2 border-black text-right w-14">Quantity</th>
                  <th className="p-2 border-r-2 border-black text-right w-16">Rate</th>
                  <th className="p-2 border-r-2 border-black text-right w-14">Discount</th>
                  <th className="p-2 text-right w-24">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-black">
                {invoice.lineItems.map((item: any, index: number) => {
                  const lineTotal = Math.round(Number(item.quantity) * Number(item.salesPrice));
                  let extra: any = {};
                  if (item.extraFields) {
                    try {
                      extra = typeof item.extraFields === "string" ? JSON.parse(item.extraFields) : item.extraFields;
                    } catch (e) {}
                  }
                  const unitName = extra?.unit || item.product?.unit || item.unit || "Nos";
                  const displayName = item.product?.name || extra?.customName || item.description || "Service Item";
                  const rawSub = item.product ? item.description : (extra?.scope || item.description);
                  const subDescription = rawSub && String(rawSub).trim().toLowerCase() !== displayName.trim().toLowerCase() ? rawSub : null;

                  return (
                    <tr key={item.id} className="text-black font-semibold">
                      <td className="p-2 border-r-2 border-black text-center">{index + 1}</td>
                      <td className="p-2 border-r-2 border-black font-mono font-bold">{item.product?.sku || "SERVICE"}</td>
                      <td className="p-2 border-r-2 border-black">
                        <div className="font-bold">{displayName}</div>
                        {subDescription && (
                          <div className="text-[11px] font-normal text-slate-700 leading-tight mt-0.5">{subDescription}</div>
                        )}
                      </td>
                      <td className="p-2 border-r-2 border-black text-center">{unitName}</td>
                      <td className="p-2 border-r-2 border-black text-right font-bold">{item.quantity}</td>
                      <td className="p-2 border-r-2 border-black text-right font-mono font-bold">{Math.round(Number(item.salesPrice)).toLocaleString("en-US")}</td>
                      <td className="p-2 border-r-2 border-black text-right font-mono">-</td>
                      <td className="p-2 text-right font-black font-mono">{lineTotal.toLocaleString("en-US")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Calculations Block aligned to right */}
          <div className="flex justify-end mb-5 keep-together">
            <div className="w-80 text-[13px] space-y-1.5 border-t-2 border-black pt-2">
              <div className="flex justify-between font-bold text-black">
                <span>Sub Total:</span>
                <span className="font-mono font-bold">{subtotal.toLocaleString("en-US")}</span>
              </div>

              {discountAmount > 0 && (
                <div className="flex justify-between font-bold text-black">
                  <span>Discount ({meta.discountType === "PERCENTAGE" ? `${meta.discountPercent}%` : "Flat"}):</span>
                  <span className="font-mono font-bold">- {discountAmount.toLocaleString("en-US")}</span>
                </div>
              )}

              {taxAmount > 0 && (
                <>
                  <div className="flex justify-between font-bold text-black">
                    <span>Sale Tax ({computedTaxRate}%):</span>
                    <span className="font-mono font-bold">{taxAmount.toLocaleString("en-US")}</span>
                  </div>

                  <div className="flex justify-between font-bold text-black border-t border-black pt-1">
                    <span>Sub Total Incl Sale Tax:</span>
                    <span className="font-mono font-bold">{totalAmount.toLocaleString("en-US")}</span>
                  </div>
                </>
              )}

              <div className="flex justify-between font-black text-black border-y-2 border-black py-1.5 text-[14px]">
                <span>Total:</span>
                <span className="font-mono">Rs. {totalAmount.toLocaleString("en-US")}</span>
              </div>

              {amountPaid > 0 && (
                <>
                  <div className="flex justify-between font-bold text-black pt-1">
                    <span>Received Payment:</span>
                    <span className="font-mono font-bold">Rs. {amountPaid.toLocaleString("en-US")}</span>
                  </div>

                  <div className="flex justify-between font-black text-black border-t-2 border-black pt-1.5 text-[14px]">
                    <span>Balance Due:</span>
                    <span className="font-mono">Rs. {balanceDue.toLocaleString("en-US")}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Words and generate remark footer */}
          <div className="text-[13px] space-y-3 border-t border-black pt-3 mt-4 keep-together">
            <div>
              <span className="font-bold text-black">Total in Words: </span>
              <span className="font-bold text-black capitalize">{numberToWords(totalAmount)}</span>
            </div>

            <div className="text-[11px] text-black font-semibold italic text-center pt-1 border-b border-black pb-1">
              This is a system generated invoice and does not require any signatures.
            </div>
          </div>

          {/* Custom Notes / Terms Section at bottom */}
          {meta.userNotes ? (
            <div className="mt-4 text-[13px] mb-4 keep-together">
              <h4 className="font-black text-black mb-1 uppercase tracking-wider">Note.</h4>
              <div className="text-black font-bold whitespace-pre-line leading-relaxed">
                {meta.userNotes}
              </div>
            </div>
          ) : null}
        </div>

        </td></tr></tbody><tfoot><tr><td className="doc-footer-spacer p-0"></td></tr></tfoot></table>

        {/* Letterhead Footer */}
        {selectedCompany === "MTS" ? null : selectedCompany === "GREEN_LEAVES" ? (
          /* Official Green Leaves Letterhead Footer */
          <div className="page-footer mt-auto border-t border-black pt-2 text-center font-sans">
            <div className="text-xs text-black font-semibold">
              Office # 2, 4<sup>th</sup> Floor, Corporate #7, Executive Block, Civil Center, Gulberg Greens Islamabad
            </div>
          </div>
        ) : selectedCompany === "TECAIR" ? (
          /* Official TECAIR Letterhead Footer */
          <div className="page-footer mt-auto border-t-2 border-black pt-2 text-center font-sans">
            <div className="text-xs font-bold text-black flex justify-center items-center gap-3 flex-wrap">
              <span>
                <strong className="text-black font-black">Web:</strong>{" "}
                <span className="text-[#0066cc]">www.tecair.com.pk</span>
              </span>
              <span>
                <strong className="text-black font-black">Mail:</strong>{" "}
                <span className="text-[#0066cc]">services@tecair.com.pk</span>
              </span>
              <span>
                <strong className="text-black font-black">Cell:</strong>{" "}
                <span className="text-black">0300-8304978</span>
              </span>
            </div>
            <div className="text-[11px] font-semibold text-black mt-1">
              <strong className="text-black font-black">Office:</strong> 2nd Floor, Rehmat Tower ,Plot No 18, Sector-R Commercial Area DHA Multan.
            </div>
          </div>
        ) : (
          /* Universal TCE Footer */
          <div className="page-footer mt-auto border-t-2 border-black pt-2 text-center font-sans">
            <div className="flex justify-center items-center gap-1.5 text-xs text-black font-bold">
              <span>📍</span>
              <span>Office No.22 Inside Aneesa Center Opp, MashAllah Electronics Khanewal Road Multan.</span>
            </div>
            <div className="flex justify-center items-center gap-6 text-[11px] text-black font-bold mt-1">
              <span className="flex items-center gap-1">
                <span>🌐</span>
                <span>Web: www.technicool.com.pk</span>
              </span>
              <span className="flex items-center gap-1">
                <span>✉️</span>
                <span>services@technicool.com.pk</span>
              </span>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
