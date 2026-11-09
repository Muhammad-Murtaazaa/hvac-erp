import { NextResponse } from "next/server";
import prisma, { getActiveCompany } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  generateInvoicePDF,
  generateQuotationPDF,
  generateDeliveryOrderPDF,
  generatePurchaseOrderPDF,
  generatePayslipPDF,
  generateComplaintPDF,
  generateEmployeeFormPDF,
  generateSOAPDF,
  generateMonthlySalarySheetPDF,
  generateStockValuationPDF,
} from "@/lib/pdfGenerator";
import { getPartyLedgerReportData } from "@/lib/partyLedger";
import { buildPdfFileName, buildContentDispositionHeader } from "@/lib/pdfFileName";
import { parseDoMetadata, formatDnNumber } from "@/lib/doHelper";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getCurrentUser(req);

  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type"); // invoice, quotation, do, po, purchase-order, payslip, complaint, employee-form, soa, salary-sheet, stock-valuation
    const id = searchParams.get("id");

    if (!type) {
      return NextResponse.json({ error: "Document type is required" }, { status: 400 });
    }

    if (!["soa", "salary-sheet", "stock-valuation", "stock"].includes(type) && !id) {
      return NextResponse.json({ error: "Type and ID are required" }, { status: 400 });
    }

    // Sensitive HR documents require active authenticated session
    if (["payslip", "employee-form", "salary-sheet"].includes(type) && !session) {
      return NextResponse.json({ error: "Unauthorized: Please log in to view payroll/employee files" }, { status: 401 });
    }

    let pdfBuffer: Buffer;
    let fileName = `Document_${id || "export"}.pdf`;
    const companyParam = searchParams.get("company")?.toUpperCase();
    const tokenCompany = (session as any)?.company;
    const activeComp = getActiveCompany(req);
    const resolvedCompany: "TCE" | "TECAIR" | "MTS" | "GREEN_LEAVES" | undefined =
      (companyParam === "TECAIR" || tokenCompany === "TECAIR" || activeComp === "TECAIR")
        ? "TECAIR"
        : (companyParam === "GREEN_LEAVES" || companyParam === "GREEN LEAVES")
        ? "GREEN_LEAVES"
        : (companyParam === "MTS" || tokenCompany === "MTS")
        ? "MTS"
        : (companyParam === "TCE" ? "TCE" : undefined);
    const companyOverride = resolvedCompany;

    if (type === "quotation") {
      const quotation = await prisma.quotation.findUnique({
        where: { id: id! },
        include: {
          customer: true,
          lineItems: { include: { product: true } },
        },
      });
      if (!quotation) return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
      pdfBuffer = await generateQuotationPDF(quotation, companyOverride);
      fileName = buildPdfFileName({
        docType: "Quotation",
        partyName: quotation.customer?.name || quotation.clientName || "Customer",
        reference: quotation.quotationNumber || quotation.id,
      });
    } else if (type === "invoice") {
      const invoice = await prisma.invoice.findUnique({
        where: { id: id! },
        include: {
          customer: true,
          lineItems: { include: { product: true } },
          deliveryOrder: true,
          complaint: true,
        },
      });
      if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
      pdfBuffer = await generateInvoicePDF(invoice, companyOverride);
      fileName = buildPdfFileName({
        docType: "Invoice",
        partyName: invoice.customer?.name || invoice.clientName || "Customer",
        reference: invoice.invoiceNumber || invoice.id,
      });
    } else if (type === "do") {
      const doRecord = await prisma.deliveryOrder.findUnique({
        where: { id: id! },
        include: {
          customer: true,
          lineItems: { include: { product: true } },
          invoices: {
            select: {
              notes: true,
            },
          },
        },
      });
      if (!doRecord) return NextResponse.json({ error: "Delivery Order not found" }, { status: 404 });

      const proto = req.headers.get("x-forwarded-proto") || (req.headers.get("host")?.includes("localhost") ? "http" : "https");
      const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
      const baseUrl = host ? `${proto}://${host}` : undefined;

      pdfBuffer = await generateDeliveryOrderPDF(doRecord, baseUrl, companyOverride);
      const doMeta = parseDoMetadata(doRecord.notes, doRecord);
      const effectiveCompany = companyOverride || (doRecord as any).company || doMeta.company;
      fileName = buildPdfFileName({
        docType: "DO",
        partyName: doRecord.customer?.name || "Customer",
        reference: formatDnNumber(doRecord.doNumber, effectiveCompany) || doRecord.id,
      });
    } else if (type === "po" || type === "purchase-order") {
      const poRecord = await prisma.purchaseOrder.findUnique({
        where: { id: id! },
        include: {
          vendor: true,
          lineItems: { include: { product: true } },
        },
      });
      if (!poRecord) return NextResponse.json({ error: "Purchase Order not found" }, { status: 404 });

      pdfBuffer = await generatePurchaseOrderPDF(poRecord, companyOverride);
      fileName = buildPdfFileName({
        docType: "PO",
        partyName: poRecord.vendor?.name || "Vendor",
        reference: poRecord.poNumber || poRecord.id,
      });
    } else if (type === "payslip") {
      const payslip: any = await prisma.payrollRun.findUnique({
        where: { id: id! },
        include: { employee: true },
      });
      if (!payslip) return NextResponse.json({ error: "Payslip not found" }, { status: 404 });
      pdfBuffer = await generatePayslipPDF(payslip);
      const empName = payslip.employee?.name || "Staff";
      const empNo = payslip.employee?.employeeNo;
      fileName = buildPdfFileName({
        docType: "Payslip",
        partyName: empName,
        reference: empNo ? `${empNo}_${payslip.month}-${payslip.year}` : `${payslip.month}-${payslip.year}`,
      });
    } else if (type === "complaint") {
      const complaint = await prisma.complaint.findFirst({
        where: {
          OR: [
            { id: id! },
            { complaintNumber: id! },
          ],
        },
        include: { technician: true, customer: true },
      });
      if (!complaint) return NextResponse.json({ error: "Complaint not found" }, { status: 404 });
      pdfBuffer = await generateComplaintPDF(complaint);
      fileName = buildPdfFileName({
        docType: "Complaint",
        partyName: complaint.customerName || "Customer",
        reference: complaint.complaintNumber || complaint.id,
      });
    } else if (type === "employee-form") {
      const employee = await prisma.employee.findUnique({
        where: { id: id! },
      });
      if (!employee) return NextResponse.json({ error: "Employee not found" }, { status: 404 });
      pdfBuffer = await generateEmployeeFormPDF(employee);
      fileName = buildPdfFileName({
        docType: "Employment_Form",
        partyName: employee.name || "Employee",
        reference: employee.employeeNo || employee.id,
      });
    } else if (type === "salary-sheet") {
      const month = parseInt(searchParams.get("month") || String(new Date().getMonth() + 1));
      const year = parseInt(searchParams.get("year") || String(new Date().getFullYear()));

      const employees = await prisma.employee.findMany({
        where: { status: "ACTIVE" },
        orderBy: { name: "asc" },
      });

      const runs = await prisma.payrollRun.findMany({
        where: { month, year },
      });
      const runMap = new Map(runs.map((r: any) => [r.employeeId, r]));

      const daysInMonth = new Date(year, month, 0).getDate();
      const monthName = new Date(year, month - 1, 1).toLocaleString("default", { month: "long" });

      const items = employees.map((emp) => {
        const r: any = runMap.get(emp.id);
        const baseSalary = Number(emp.baseSalary || 0);
        const totalDays = r?.totalDays || daysInMonth;
        const presentDays = r?.presentDays ?? daysInMonth;
        const absentDays = r?.absentDays ?? Math.max(0, totalDays - presentDays);
        const dailyWage = baseSalary / totalDays;
        const earnedBase = Math.round(dailyWage * presentDays * 100) / 100;
        const overtimeAmount = Number(r?.overtimeAmount || 0);
        const allowances = Number(r?.allowances || 0);
        const messDeductions = Number(r?.messDeductions || 0);
        const advanceDeductions = Number(r?.advanceDeductions || 0);
        const otherDeductions = Number(r?.otherDeductions || 0);
        const totalDeductions = Number(r?.deductions ?? (messDeductions + advanceDeductions + otherDeductions));
        const netPay = Number(r?.netPay ?? Math.max(0, earnedBase + overtimeAmount + allowances - totalDeductions));

        return {
          employeeNo: emp.employeeNo || "",
          name: emp.name,
          department: emp.department,
          position: emp.position,
          baseSalary,
          totalDays,
          presentDays,
          absentDays,
          overtimeAmount,
          allowances,
          messDeductions,
          advanceDeductions,
          totalDeductions,
          netPay,
          status: r?.status || "PENDING",
        };
      });

      pdfBuffer = await generateMonthlySalarySheetPDF({ month, year, monthName, items });
      fileName = buildPdfFileName({
        docType: "Salary_Sheet",
        partyName: "Technicool",
        reference: `${monthName}_${year}`,
      });
    } else if (type === "soa") {
      const rawPartyType = searchParams.get("partyType")?.toUpperCase();
      const partyType =
        rawPartyType === "VENDOR"
          ? "VENDOR"
          : rawPartyType === "EMPLOYEE"
          ? "EMPLOYEE"
          : rawPartyType === "CONSOLIDATED" || rawPartyType === "ALL" || rawPartyType === "UNIFIED"
          ? "CONSOLIDATED"
          : "CUSTOMER";
      const partyId = searchParams.get("partyId") || undefined;
      const partyName = searchParams.get("partyName") || undefined;
      const startDateStr = searchParams.get("startDate") || undefined;
      const endDateStr = searchParams.get("endDate") || undefined;

      const soaReport = await getPartyLedgerReportData({
        partyType,
        partyId,
        partyName,
        startDateStr,
        endDateStr,
        company: companyOverride,
      });

      pdfBuffer = await generateSOAPDF(soaReport, companyOverride);
      const targetPartyName = soaReport.partyInfo?.name || partyName || "Party";
      const periodLabel = startDateStr && endDateStr ? `${startDateStr}_to_${endDateStr}` : (startDateStr || endDateStr || "Statement");
      fileName = buildPdfFileName({
        docType: `SOA_${partyType}`,
        partyName: targetPartyName,
        reference: periodLabel,
      });
    } else if (type === "stock-valuation" || type === "stock") {
      const products = await prisma.product.findMany({
        where: {
          onHandQty: { gt: 0 },
        },
        orderBy: { sku: "asc" },
      });

      let totalValuation = 0;
      let totalItemsCount = 0;

      const items = products.map((p) => {
        const qty = p.onHandQty;
        const avgCost = Number(p.averageCost || 0);
        const totalValue = qty * avgCost;
        totalValuation += totalValue;
        totalItemsCount += qty;

        return {
          id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category || "General",
          onHandQty: qty,
          averageCost: avgCost,
          salesPrice: Number(p.salesPrice || 0),
          totalValue,
        };
      });

      pdfBuffer = await generateStockValuationPDF({
        reportDate: new Date(),
        totalValuation,
        totalItemsCount,
        items,
      });
      fileName = buildPdfFileName({
        docType: "Stock_Valuation_Report",
        partyName: "Technicool",
        reference: new Date().toISOString().slice(0, 10),
      });
    } else {
      return NextResponse.json({ error: "Invalid document type" }, { status: 400 });
    }

    const isDownload = searchParams.get("download") === "true";
    const inline = !isDownload && searchParams.get("inline") === "true";

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": buildContentDispositionHeader(fileName, inline),
        "Cache-Control": "public, max-age=60, s-maxage=60",
      },
    });
  } catch (error: any) {
    console.error("[PDF API] Error:", error);
    return NextResponse.json({ error: error.message || "Internal server error" }, { status: 500 });
  }
}
