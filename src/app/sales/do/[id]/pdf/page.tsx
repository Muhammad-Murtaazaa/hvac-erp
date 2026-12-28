"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Printer, ArrowLeft, QrCode, Tag, Download } from "lucide-react";
import QRCode from "qrcode";
import { SkeletonDocument } from "@/components/shared/SkeletonTable";
import { formatDateDisplay } from "@/lib/dateUtils";
import { buildPdfFileName } from "@/lib/pdfFileName";
import { parseDoMetadata, formatDnNumber } from "@/lib/doHelper";

export default function DeliveryOrderPdfPage() {
  const params = useParams();
  const router = useRouter();
  const doId = params.id as string;

  const [doRecord, setDoRecord] = useState<any>(null);
  const [selectedCompany, setSelectedCompany] = useState<"TCE" | "TECAIR" | "MTS" | "GREEN_LEAVES">(() => {
    if (typeof window !== "undefined") {
      const active = localStorage.getItem("active_company");
      if (active === "TECAIR") return "TECAIR";
    }
    return "TCE";
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [stickerMode, setStickerMode] = useState<boolean>(false);
  const [activeWorkspace, setActiveWorkspace] = useState<string>("TCE");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setActiveWorkspace(localStorage.getItem("active_company") || "TCE");
    }
  }, []);

  useEffect(() => {
    const fetchDO = async () => {
      const token = localStorage.getItem("token");
      try {
        const res = await fetch(`/api/sales/do/${doId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load DO details");
        setDoRecord(data.deliveryOrder);
        if (data.deliveryOrder) {
          const doMeta = parseDoMetadata(data.deliveryOrder.notes, data.deliveryOrder);
          const activeCo = localStorage.getItem("active_company") || "TCE";
          const defaultCo = activeCo === "TECAIR" ? "TECAIR" : "TCE";
          const initialCompany: "TCE" | "TECAIR" | "MTS" | "GREEN_LEAVES" =
            ((data.deliveryOrder as any).company === "GREEN_LEAVES" || doMeta.company === "GREEN_LEAVES")
              ? "GREEN_LEAVES"
              : ((data.deliveryOrder as any).company === "TECAIR" || doMeta.company === "TECAIR")
              ? "TECAIR"
              : ((data.deliveryOrder as any).company === "MTS" || doMeta.company === "MTS")
              ? "MTS"
              : defaultCo;
          setSelectedCompany(initialCompany);

          document.title = buildPdfFileName({
            docType: "DO",
            partyName: data.deliveryOrder.customer?.name || "Customer",
            reference: formatDnNumber(data.deliveryOrder.doNumber, initialCompany) || data.deliveryOrder.id,
            extension: false,
          });
        }

        // Generate QR code for delivery confirmation
        const origin = window.location.origin;
        const confirmUrl = `${origin}/delivery/confirm/${doId}`;
        const qr = await QRCode.toDataURL(confirmUrl, {
          errorCorrectionLevel: "H",
          margin: 1,
          width: 200,
          color: { dark: "#0f172a", light: "#ffffff" },
        });
        setQrDataUrl(qr);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    if (doId) fetchDO();
  }, [doId]);

  // Update PDF document title whenever letterhead or DO changes
  useEffect(() => {
    if (doRecord) {
      document.title = buildPdfFileName({
        docType: "DO",
        partyName: doRecord.customer?.name || doRecord.clientName || "Customer",
        reference: formatDnNumber(doRecord.doNumber, selectedCompany) || doRecord.id,
        extension: false,
      });
    }
  }, [doRecord, selectedCompany]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6 flex items-center justify-center">
        <SkeletonDocument />
      </div>
    );
  }

  if (error || !doRecord) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 text-center">
        <p className="text-sm text-rose-500 font-bold mb-4">{error || "Delivery Order not found"}</p>
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Go Back
        </button>
      </div>
    );
  }

  const totalQty = doRecord.lineItems.reduce((acc: number, item: any) => acc + Number(item.quantity), 0);

  // DN Number formatted dynamically by selected letterhead (TCE/..., TECAIR/..., MTS/..., GL/...)
  const formattedDN = formatDnNumber(doRecord.doNumber, selectedCompany);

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
      <div className="max-w-4xl mx-auto mb-6 flex flex-wrap justify-between items-center gap-3 print:hidden">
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

        <div className="flex items-center gap-2">
          <button
            onClick={() => setStickerMode(!stickerMode)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
              stickerMode
                ? "bg-amber-500 text-white border-amber-600 shadow-sm"
                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
            }`}
          >
            <Tag className="w-4 h-4" /> {stickerMode ? "Switch to Full Challan" : "Box QR Sticker Mode"}
          </button>

          <a
            href={`/api/pdf?type=do&id=${doId}&company=${selectedCompany}&download=true`}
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

      {stickerMode ? (
        /* Box Shipping Label / QR Sticker Mode (4x6 format) */
        <div className="max-w-md mx-auto bg-white border-2 border-black rounded-2xl p-6 shadow-xl print:shadow-none print:border-2 print:border-black print:m-0 print:p-4 print:bg-white text-black font-sans">
          <div className="flex justify-between items-start border-b-2 border-black pb-3">
            <div>
              <div className="text-[11px] font-black uppercase tracking-widest text-black">
                {selectedCompany === "TECAIR" ? "TECAIR" : selectedCompany === "MTS" ? "MIA TECHNICAL SERVICES" : selectedCompany === "GREEN_LEAVES" ? "GREEN LEAVES PVT LTD" : "TECHNICOOL ENGINEERING"}
              </div>
              <h2 className="text-xl font-extrabold text-black">{formattedDN}</h2>
            </div>
            <div className="text-right text-[11px] font-bold text-black">
              <div>{formatDateDisplay(doRecord.date, "en-GB")}</div>
              <div>{doRecord.through || "DISPATCH"}</div>
            </div>
          </div>

          <div className="my-4 p-3 bg-slate-100 border border-black rounded-xl space-y-1 text-[13px]">
            <div className="font-extrabold text-sm uppercase text-black">{doRecord.clientName}</div>
            <div className="text-black font-bold text-xs">{doRecord.clientPhone}</div>
            {(doRecord.customer?.address || doRecord.clientAddress) && (
              <div className="text-black text-xs font-semibold leading-relaxed">
                <span className="font-bold">Customer Address:</span> {doRecord.customer?.address || doRecord.clientAddress}
              </div>
            )}
            <div className="text-black font-semibold text-xs pt-1.5 border-t border-black/20">
              <span className="font-bold">Delivery Address:</span> {doRecord.deliveryAddress}
            </div>
          </div>

          {qrDataUrl && (
            <div className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-black rounded-xl my-4 text-center">
              <img src={qrDataUrl} alt="Delivery QR Code" className="w-40 h-40 object-contain" />
              <p className="text-[11px] font-black text-black mt-2">SCAN TO CONFIRM DELIVERY</p>
              <p className="text-[10px] text-black font-bold">Auto-notifies dispatch & marks DO delivered</p>
            </div>
          )}

          <div className="text-center text-[10px] font-bold text-black border-t border-black pt-2">
            HVAC ERP Smart Dispatch & Delivery System
          </div>
        </div>
      ) : (
        /* Full DO Sheet */
        <div className="page-container w-full max-w-[210mm] mx-auto box-border bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-8 sm:p-12 lg:p-14 shadow-xl print:border-none print:shadow-none print:m-0 print:max-w-none print:w-full print:bg-white text-black font-sans relative overflow-hidden">
          <table className="doc-sheet w-full border-separate border-spacing-0"><tbody><tr><td className="p-0 align-top">
        <div className="page-content">
          {/* Background Logo Watermark */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.06] select-none z-0">
            <img
              src={selectedCompany === "TECAIR" ? "/TECAIR logo.png" : selectedCompany === "MTS" ? "/MTS-logo.png" : selectedCompany === "GREEN_LEAVES" ? "/green leaves.png" : "/logo.png"}
              alt="Watermark"
              className={selectedCompany === "GREEN_LEAVES" ? "w-[500px] h-auto object-contain" : "w-[400px] h-[400px] object-contain"}
            />
          </div>

          {/* Brand Header */}
          {selectedCompany === "GREEN_LEAVES" ? (
            /* Official Green Leaves Letterhead Header */
            <div className="mb-4 relative z-10">
              <img src="/green leaves.png" alt="Green Leaves Pvt Ltd." className="w-full h-auto object-contain" />
            </div>
          ) : selectedCompany === "MTS" ? (
            /* Official MTS Letterhead Header */
            <div className="flex items-center gap-5 border-b-[3px] border-double border-black pb-2 mb-4 relative z-10">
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
            <div className="border-b-2 border-black pb-2 mb-4 relative z-10">
              <img src="/TECAIR logo.png" alt="TECAIR Logo" className="h-14 w-auto object-contain" />
            </div>
          ) : (
            /* Official TCE Header */
            <div className="flex items-start gap-4 mb-4 relative z-10">
              <div className="w-24 h-24 flex-shrink-0">
                <img src="/logo.png" alt="TCE Logo" className="w-24 h-24 object-contain" />
              </div>

              <div className="flex-grow pt-1">
                <div className="flex justify-between items-end border-b-2 border-black pb-1">
                  <h1 className="text-2xl font-black tracking-wider text-black uppercase" style={{ fontFamily: "Arial, sans-serif" }}>
                    TECHNICOOL ENGINEERING
                  </h1>
                  <span className="text-[11px] font-bold italic text-black tracking-wider">
                    MAKE YOUR DESIRE CLIMATE
                  </span>
                </div>

                <div className="flex justify-between text-[11px] text-black font-semibold mt-1.5 leading-relaxed">
                  <div>
                    Office No.22 Inside Aneesa Center Opp, MashAllah Electronics Khanewal Road Multan.<br />
                    0300-4384978, services@technicool.com.pk
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Document Title */}
          <h2 className="text-center text-lg font-black tracking-widest text-black uppercase my-5 border-b-2 border-black pb-1 font-mono">
            DELIVERY NOTE
          </h2>

          {/* Client Metadata block */}
          <div className="grid grid-cols-2 gap-8 text-[13px] mb-5 font-bold items-start text-black">
            <div className="space-y-1">
              <div>
                <span className="text-black font-bold">To:</span>{" "}
                <span className="text-black uppercase font-extrabold">{doRecord.clientName}</span>
              </div>
              <div className="text-black text-xs font-semibold leading-relaxed">
                <span className="text-black font-bold">Customer Address:</span>{" "}
                {doRecord.customer?.address || doRecord.clientAddress || "Office Address"}
              </div>
              {doRecord.clientPhone && (
                <div>
                  <span className="text-black font-bold">Phone:</span> {doRecord.clientPhone}
                </div>
              )}
              <div>
                <span className="text-black font-bold">Through:</span>{" "}
                <span className="text-black uppercase">{doRecord.through || "BUS"}</span>
              </div>
              <div>
                <span className="text-black font-bold">Vehicle:</span>{" "}
                <span className="text-black uppercase">{doRecord.vehicle || "-"}</span>
              </div>
              <div className="mt-2 pt-1.5 border-t border-dashed border-black/30">
                <span className="text-black font-bold block text-xs">Delivery Address:</span>{" "}
                <span className="text-black uppercase font-extrabold text-xs leading-relaxed">{doRecord.deliveryAddress}</span>
              </div>
            </div>

            <div className="flex flex-col items-end text-right space-y-1.5">
              <div>
                <span className="text-black font-bold">Date:</span>{" "}
                <span className="text-black font-extrabold">{formatDateDisplay(doRecord.date, "en-GB")}</span>
              </div>
              <div>
                <span className="text-black font-bold">DN.No:</span>{" "}
                <span className="text-black font-mono font-extrabold">{formattedDN}</span>
              </div>
              <div>
                <span className="text-black font-bold">PO.No:</span>{" "}
                <span className="text-black font-mono font-extrabold">{doRecord.poNumber || "-"}</span>
              </div>
              <div>
                <span className="text-black font-bold">Status:</span>{" "}
                <span className="px-2 py-0.5 rounded text-[11px] font-black uppercase text-black border border-black">
                  {doRecord.status}
                </span>
              </div>
            </div>
          </div>

          {/* Line Items Table with black solid borders */}
          <div className="overflow-x-auto mb-5">
            <table className="w-full text-left border-collapse text-[12.5px] border-2 border-black">
              <thead>
                <tr className="bg-slate-100 border-b-2 border-black font-bold text-black">
                  <th className="p-2 border-r-2 border-black text-center w-8">SR#</th>
                  <th className="p-2 border-r-2 border-black">DESCRIPTION</th>
                  <th className="p-2 border-r-2 border-black text-center w-14">TYPE</th>
                  <th className="p-2 border-r-2 border-black text-right w-16">QTY</th>
                  <th className="p-2 text-center w-24">REMARKS</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-black">
                {doRecord.lineItems.map((item: any, index: number) => {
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
                      <td className="p-2 border-r-2 border-black text-center font-bold">{index + 1}</td>
                      <td className="p-2 border-r-2 border-black">
                        <div className="uppercase font-bold">{displayName}</div>
                        {subDescription && (
                          <div className="text-[11px] font-normal text-slate-700 leading-tight mt-0.5">{subDescription}</div>
                        )}
                      </td>
                      <td className="p-2 border-r-2 border-black text-center font-bold">{unitName}</td>
                      <td className="p-2 border-r-2 border-black text-right font-black">
                        {item.quantity}
                      </td>
                      <td className="p-2 text-center font-mono font-bold">-</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Signatures, Receivers, and Bottom-Right QR Section */}
          <div className="grid grid-cols-12 gap-4 text-[13px] font-bold mt-8 mb-4 items-end text-black keep-together">
            <div className="col-span-3 flex flex-col justify-end">
              <div className="border-t-2 border-black pt-2 w-full text-black font-bold">
                Prepared By
              </div>
            </div>

            <div className="col-span-3 flex flex-col items-center justify-end text-center">
              {/* Stamp space */}
              <div className="w-20 h-20 border-2 border-dashed border-black rounded-full flex items-center justify-center text-[9px] text-black font-bold uppercase tracking-widest leading-none mb-1 select-none">
                Stamp / Sign
              </div>
            </div>

            <div className="col-span-4 space-y-1.5">
              <h5 className="font-black text-black mb-1 uppercase text-xs">Received By</h5>
              <div className="flex justify-between border-b border-black pb-0.5 text-xs">
                <span className="text-black font-bold">Name:</span>
                <span>_______________</span>
              </div>
              <div className="flex justify-between border-b border-black pb-0.5 text-xs">
                <span className="text-black font-bold">Mobile:</span>
                <span>_______________</span>
              </div>
              <div className="flex justify-between border-b border-black pb-0.5 text-xs">
                <span className="text-black font-bold">CNIC:</span>
                <span>_______________</span>
              </div>
            </div>

            {/* QR Code Verification Box in Bottom Right Corner */}
            <div className="col-span-2 flex flex-col items-center justify-center p-2 border-2 border-black rounded-xl bg-slate-50 text-center">
              {qrDataUrl ? (
                <>
                  <img src={qrDataUrl} alt="Delivery QR Code" className="w-16 h-16 object-contain" />
                  <span className="text-[7.5px] font-black uppercase text-black mt-1 tracking-tight leading-tight">
                    Scan on Delivery
                  </span>
                  <span className="text-[6.5px] text-black font-semibold leading-tight">Confirm Receipt</span>
                </>
              ) : (
                <div className="w-16 h-16 flex items-center justify-center text-black text-[8px] font-bold">QR Code</div>
              )}
            </div>
          </div>

          {/* Dotted border at bottom */}
          <div className="border-b border-dotted border-black w-full mt-4 mb-2"></div>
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
      )}
    </div>
  );
}
