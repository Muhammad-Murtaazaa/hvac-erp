"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Printer, ArrowLeft } from "lucide-react";
import { SkeletonDocument } from "@/components/shared/SkeletonTable";

import { parsePoMetadata, getDefaultPoTerms, updateTermsCompany } from "@/lib/poHelper";
import { buildPdfFileName } from "@/lib/pdfFileName";

function parseTerms(notes: string) {
  if (!notes) return [];
  const lines = notes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const terms: { title?: string; text: string }[] = [];
  for (const line of lines) {
    if (/^TERMS\s*&\s*CONDITIONS/i.test(line)) continue;
    const match = line.match(/^(\d+[\.\)]\s*[^:]+:)\s*(.*)$/);
    if (match) {
      terms.push({ title: match[1], text: match[2] });
    } else {
      terms.push({ text: line });
    }
  }
  return terms;
}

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

export default function POPdfPage() {
  const params = useParams();
  const router = useRouter();
  const poId = params.id as string;

  const [po, setPo] = useState<any>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [selectedCompany, setSelectedCompany] = useState<"TCE" | "TECAIR" | "MTS" | "GREEN_LEAVES">(() => {
    if (typeof window !== "undefined") {
      const active = localStorage.getItem("active_company");
      if (active === "TECAIR") return "TECAIR";
    }
    return "TCE";
  });
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeWorkspace, setActiveWorkspace] = useState<string>("TCE");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setActiveWorkspace(localStorage.getItem("active_company") || "TCE");
    }
  }, []);

  useEffect(() => {
    const fetchPO = async () => {
      const token = localStorage.getItem("token");
      try {
        // Fetch logged in user
        fetch("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } })
          .then((r) => r.json())
          .then((d) => {
            if (d.user) setCurrentUser(d.user);
          })
          .catch(() => {});

        const res = await fetch(`/api/procurement/po/${poId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load PO details");
        setPo(data.purchaseOrder);
        if (data.purchaseOrder) {
          const m = data.purchaseOrder.meta || parsePoMetadata(data.purchaseOrder.notes, data.purchaseOrder);
          const activeCo = localStorage.getItem("active_company") || "TCE";
          const defaultCo = activeCo === "TECAIR" ? "TECAIR" : "TCE";
          if (m.company === "TECAIR" || m.company === "TCE" || m.company === "MTS" || m.company === "GREEN_LEAVES" || m.company === "GREEN LEAVES") {
            setSelectedCompany((m.company === "GREEN LEAVES" || m.company === "GREEN_LEAVES") ? "GREEN_LEAVES" : m.company);
          } else {
            setSelectedCompany(defaultCo);
          }
          document.title = buildPdfFileName({
            docType: "PO",
            partyName: data.purchaseOrder.vendor?.name || "Vendor",
            reference: data.purchaseOrder.poNumber || data.purchaseOrder.id,
            extension: false,
          });
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    if (poId) fetchPO();
  }, [poId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6 flex items-center justify-center">
        <SkeletonDocument />
      </div>
    );
  }

  if (error || !po) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 text-center">
        <p className="text-sm text-rose-500 font-bold mb-4">{error || "Purchase Order not found"}</p>
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Go Back
        </button>
      </div>
    );
  }

  // Calculate pricing from PO metadata
  const meta = po.meta || parsePoMetadata(po.notes, po);
  const lineItems = po.lineItems || [];
  const subtotal = meta.subtotalAmount || lineItems.reduce((acc: number, item: any) => acc + Number(item.quantityOrdered || 0) * Number(item.unitCost || 0), 0);
  const discount = meta.discountAmount ?? Number(po.discount || 0);
  const isGst = meta.isGst;
  const taxRate = meta.taxRate || 18;
  const salesTax = meta.taxAmount;
  const totalAmount = meta.totalAmount || Number(po.totalAmount || 0);

  const rawNotes = meta.userNotes && meta.userNotes.trim() ? meta.userNotes : getDefaultPoTerms(selectedCompany);
  const termsText = updateTermsCompany(rawNotes, selectedCompany);
  const parsedTerms = parseTerms(termsText);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-900 py-8 px-4 print:bg-white print:py-0 print:px-0 print:m-0">
      <style dangerouslySetInnerHTML={{ __html: `
        @page {
          size: A4 ${orientation};
          margin: 0 !important;
        }
        @media print {
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            width: 100% !important;
            height: 100% !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .page-container {
            /* Real table layout below makes the letterhead header/footer repeat
               on every printed page with their space reserved - no overlap, no cuts */
            display: block !important;
            width: 100% !important;
            max-height: none !important;
            height: auto !important;
            overflow: visible !important;
            padding: 0 !important;
            box-sizing: border-box !important;
          }
          .po-sheet {
            width: 100% !important;
            border-collapse: separate !important;
            border-spacing: 0 !important;
          }
          .doc-header-inner {
            padding: 5mm 8mm 0 8mm !important;
          }
          .page-content {
            padding: 0 8mm !important;
          }
          /* Footer pinned to the bottom of EVERY printed page. The tfoot
             cell reserves its height on each page (spacer) so content never
             runs underneath; a plain repeating tfoot is dropped by Chrome
             right after the content on the last page (footer floating up,
             PO-10023 page 2). */
          .page-footer-inner {
            position: fixed !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            background: #fff !important;
            padding: 3mm 8mm 5mm 8mm !important;
          }
          .po-sheet > tfoot > tr > td {
            height: 19mm !important;
          }
          .watermark {
            display: none !important;
          }
          .terms-section {
            break-inside: auto !important;
            page-break-inside: auto !important;
          }
          .terms-section .term-row {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}} />
      {/* Top control bar */}
      <div className={`${orientation === "landscape" ? "max-w-[297mm]" : "max-w-4xl"} mx-auto mb-6 flex justify-between items-center print:hidden flex-wrap gap-3`}>
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold transition-all"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Procurement
        </button>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Page Orientation Switcher */}
          <div className="flex items-center bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm gap-1">
            <button
              type="button"
              onClick={() => setOrientation("portrait")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                orientation === "portrait"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              📄 Portrait
            </button>
            <button
              type="button"
              onClick={() => setOrientation("landscape")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                orientation === "landscape"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              📑 Landscape
            </button>
          </div>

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
        </div>

        <button
          onClick={() => window.print()}
          className="flex items-center gap-2 px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-500/10"
        >
          <Printer className="w-4 h-4" /> Print / Save as PDF
        </button>
      </div>

      {/* Invoice Sheet */}
      <div className={`page-container ${orientation === "landscape" ? "max-w-[297mm]" : "max-w-4xl"} mx-auto bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xl print:border-none print:shadow-none print:m-0 print:max-w-none print:w-full print:bg-white text-black font-sans relative overflow-hidden font-normal`}>
        {/* Background Logo Watermark (screen only) */}
        <div className="watermark absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.06] select-none z-0">
            <img
              src={selectedCompany === "TECAIR" ? "/TECAIR logo.png" : selectedCompany === "MTS" ? "/MTS-logo.png" : selectedCompany === "GREEN_LEAVES" ? "/green leaves.png" : "/logo.png"}
              alt="Watermark"
              className={selectedCompany === "TECAIR" ? "w-[480px] h-auto object-contain" : selectedCompany === "MTS" ? "w-[360px] h-auto object-contain" : selectedCompany === "GREEN_LEAVES" ? "w-[500px] h-auto object-contain" : "w-[400px] h-[400px] object-contain"}
            />
          </div>

        <table className="po-sheet w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <td className="p-0 align-top">
                <div className="doc-header-inner">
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
            /* Universal TCE Header */
            <div className="flex items-start gap-4 mb-4 relative z-10">
              <div className="w-24 h-24 flex-shrink-0">
                <img src="/logo.png" alt="TCE Logo" className="w-24 h-24 object-contain" />
              </div>

              <div className="flex-grow pt-1">
                <div className="flex justify-between items-end border-b-2 border-black pb-1">
                  <h1 className="text-3xl font-black tracking-wide text-black uppercase" style={{ fontFamily: "Arial, sans-serif" }}>
                    Technicool Engineering
                  </h1>
                  <span className="text-[11px] font-normal italic text-black tracking-wider">
                    MAKE YOUR DESIRE CLIMATE
                  </span>
                </div>

                <div className="flex justify-between text-[11px] text-black font-normal mt-1.5 leading-relaxed">
                  <div>
                    Office No.22 Inside Aneesa Center Opp, MashAllah Electronics Khanewal Road Multan.<br />
                    0300-4384978, services@technicool.com.pk
                  </div>
                </div>
              </div>
            </div>
          )}
                </div>
              </td>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="p-0 align-top">
        <div className="page-content">
          {/* Document Title */}
          <h2 className="text-center text-xl font-bold tracking-widest text-black uppercase my-5 font-mono">
            PURCHASE ORDER
          </h2>

          {/* Vendor Details Grid */}
          <div className="grid grid-cols-2 gap-8 text-[13px] mb-5 font-normal text-black">
            <div>
              <span className="text-black block font-bold">Vendor / Supplier:</span>
              <div className="font-bold text-black text-sm mb-0.5">{po.vendor?.name || "Unknown Vendor"}</div>
              <div className="text-black font-semibold leading-relaxed whitespace-pre-line text-xs">
                <span className="font-bold text-black">Vendor Address:</span>{" "}
                {po.vendor?.address || "Supplier Address"}
              </div>
              <div className="text-black mt-0.5 font-normal text-xs">
                Attn: {po.vendor?.contactPerson || "-"} ({po.vendor?.phone || "-"})
              </div>
              {po.vendor?.ntn && (
                <div className="text-black font-mono font-normal text-xs mt-0.5">
                  NTN: {po.vendor.ntn}
                </div>
              )}
              <div className="mt-2 pt-1.5 border-t border-dashed border-black/40">
                <span className="text-black block font-bold text-xs">Delivery Address:</span>
                <div className="text-black font-semibold leading-relaxed whitespace-pre-line text-xs">
                  {meta.deliveryAddress || (selectedCompany === "GREEN_LEAVES" ? "Office # 2, 4th Floor, Corporate #7, Executive Block, Civil Center, Gulberg Greens Islamabad" : selectedCompany === "TECAIR" ? "TECAIR Warehouse, 2nd Floor, Rehmat Tower ,Plot No 18, Sector-R Commercial Area DHA Multan" : selectedCompany === "MTS" ? "MTS Warehouse, Plot # 2, Industrial Triangle, Model Town, Kahuta Road, Islamabad" : "Technicool Engineering Warehouse, Office No.22 Inside Aneesa Center Opp, MashAllah Electronics Khanewal Road Multan")}
                </div>
              </div>
            </div>

            <div className="text-right flex flex-col items-end">
              <div className="space-y-1 font-normal">
                <div>
                  <span className="font-bold text-black">PO No:</span>{" "}
                  <span className="font-bold text-black font-mono text-sm">{po.poNumber || "-"}</span>
                </div>
                <div>
                  <span className="font-bold text-black">PO Date:</span>{" "}
                  <span className="font-bold text-black">
                    {po.createdAt ? new Date(po.createdAt).toLocaleDateString("en-GB") : "-"}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-black">User ID:</span>{" "}
                  <span className="text-black font-normal">
                    {(() => {
                      const name = currentUser?.name || meta.createdByName || "";
                      return name === "System Admin" || !name ? "Saleem" : name;
                    })()}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-black">Status:</span>{" "}
                  <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase text-black border border-black">
                    {po.status === "SUBMITTED" ? "APPROVED" : (po.status || "APPROVED")}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Line Items Table with black solid borders */}
          <div className="overflow-x-auto mb-5">
            <table className="w-full text-left border-collapse text-[12.5px] border-2 border-black">
              <thead>
                <tr className="bg-slate-100 border-b-2 border-black font-bold text-black">
                  <th className="p-2 border-r-2 border-black text-center w-12 font-bold">SR NO</th>
                  <th className="p-2 border-r-2 border-black w-24 font-bold">CODE</th>
                  <th className="p-2 border-r-2 border-black font-bold">PRODUCT</th>
                  <th className="p-2 border-r-2 border-black text-center w-16 font-bold">UNIT</th>
                  <th className="p-2 border-r-2 border-black text-right w-20 font-bold">QTY</th>
                  <th className="p-2 border-r-2 border-black text-right w-24 font-bold">RATE</th>
                  <th className="p-2 text-right w-28 font-bold">TOTAL</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-black">
                {lineItems.map((item: any, index: number) => {
                  const lineTotal = Number(item.quantityOrdered || 0) * Number(item.unitCost || 0);
                  return (
                    <tr key={item.id} className="text-black font-normal">
                      <td className="p-2 border-r-2 border-black text-center font-normal">{index + 1}</td>
                      <td className="p-2 border-r-2 border-black font-mono font-normal">{item.product?.sku || "-"}</td>
                      <td className="p-2 border-r-2 border-black font-normal">{item.product?.name || "-"}</td>
                      <td className="p-2 border-r-2 border-black text-center font-normal">{item.product?.unit || "Nos"}</td>
                      <td className="p-2 border-r-2 border-black text-right font-normal">{item.quantityOrdered}</td>
                      <td className="p-2 border-r-2 border-black text-right font-mono font-normal">{Number(item.unitCost || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
                      <td className="p-2 text-right font-mono font-normal">{lineTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Calculations Block aligned to right */}
          <div className="flex justify-end mb-5">
            <div className="w-80 text-[13px] space-y-1.5 border-t-2 border-black pt-2 font-normal">
              <div className="flex justify-between text-black">
                <span className="font-bold">Sub Total:</span>
                <span className="font-mono font-normal">{subtotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
              </div>

              {discount > 0 && (
                <div className="flex justify-between text-black font-normal">
                  <span className="font-normal">
                    Discount {meta.discountType === "PERCENTAGE" && meta.discountPercent > 0 ? `(${meta.discountPercent}%)` : ""}:
                  </span>
                  <span className="font-mono font-normal">-{discount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                </div>
              )}

              {isGst && (
                <>
                  <div className="flex justify-between text-black font-normal">
                    <span className="font-normal">Sales Tax ({taxRate}%):</span>
                    <span className="font-mono font-normal">{salesTax.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                  </div>

                  <div className="flex justify-between text-black border-t border-black pt-1 font-normal">
                    <span className="font-normal">Sub Total Incl Sales Tax:</span>
                    <span className="font-mono font-normal">{totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                  </div>
                </>
              )}

              <div className="flex justify-between text-black border-y-2 border-black py-1.5 text-[14px]">
                <span className="font-bold">Total:</span>
                <span className="font-mono font-bold">Rs. {totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          </div>

          {/* Words and generate remark footer */}
          <div className="text-[13px] space-y-3 border-t border-black pt-3 mt-4 font-normal">
            <div>
              <span className="font-bold text-black">Total in Words: </span>
              <span className="font-normal text-black capitalize">{numberToWords(totalAmount)}</span>
            </div>

            <div className="text-[11px] text-black font-normal italic text-center pt-1 border-b border-black pb-1">
              This is a system generated purchase order and does not require any signatures.
            </div>
          </div>

          {/* Terms & Conditions Section */}
          {parsedTerms.length > 0 ? (
            <div className="terms-section mt-2.5 pt-1.5 border-t-2 border-black font-sans">
              <div className="mb-1">
                <span className="font-bold text-[11px] uppercase tracking-wider text-black">
                  TERMS &amp; CONDITIONS
                </span>
              </div>
              <div className="space-y-1 text-[9px] leading-[1.35] text-black">
                {parsedTerms.map((t, idx) => (
                  <div key={idx} className="term-row flex gap-1.5 items-start text-left">
                    {t.title && <span className="font-bold shrink-0 text-black">{t.title}</span>}
                    <span className="font-normal text-slate-900">{t.text}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td className="p-0 align-top">
                <div className="page-footer-inner">
        {/* Letterhead Footer */}
        {selectedCompany === "MTS" ? null : selectedCompany === "GREEN_LEAVES" ? (
          /* Official Green Leaves Letterhead Footer */
          <div className="page-footer mt-auto border-t border-black pt-2 text-center font-sans font-normal">
            <div className="text-xs text-black font-semibold">
              Office # 2, 4<sup>th</sup> Floor, Corporate #7, Executive Block, Civil Center, Gulberg Greens Islamabad
            </div>
          </div>
        ) : selectedCompany === "TECAIR" ? (
          /* Official TECAIR Letterhead Footer */
          <div className="page-footer mt-auto border-t-2 border-black pt-2 text-center font-sans font-normal">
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
          <div className="page-footer mt-auto border-t-2 border-black pt-2 text-center font-sans font-normal">
            <div className="flex justify-center items-center gap-1.5 text-xs text-black font-normal">
              <span>📍</span>
              <span>Office No.22 Inside Aneesa Center Opp, MashAllah Electronics Khanewal Road Multan.</span>
            </div>
            <div className="flex justify-center items-center gap-6 text-[11px] text-black font-normal mt-1">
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
              </td>
            </tr>
          </tfoot>
        </table>

      </div>
    </div>
  );
}
