// Regression: letterhead footer must sit at the bottom of EVERY printed page
// (PO-10023 page 2 footer floated up after the terms), and item descriptions
// must never duplicate the item title (QTN-10055 customName subline).
// Static source checks - no DB, no server. Run: node scripts/test_pdf_footer_regression.js
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
let fail = 0;
const check = (name, cond) => { console.log((cond ? "PASS" : "FAIL") + " " + name); if (!cond) fail++; };
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

const sales = [
  "src/app/sales/quotation/[id]/pdf/page.tsx",
  "src/app/sales/invoice/[id]/pdf/page.tsx",
  "src/app/sales/do/[id]/pdf/page.tsx",
];
for (const f of sales) {
  const s = read(f);
  check(f + " footer fixed to page bottom", /\.page-footer \{\s*\n\s*position: fixed !important;\s*\n\s*bottom: 0 !important;/.test(s));
  check(f + " tfoot spacer reserves footer height", s.includes("doc-footer-spacer") && /height: 13mm/.test(s));
  check(f + " no static margin-top:auto footer", !/\.page-footer \{\s*\n\s*position: static/.test(s));
  check(f + " duplicate description suppressed (normalized)", s.includes("rawSub") && s.includes("trim().toLowerCase() !== displayName.trim().toLowerCase()"));
  check(f + " no raw extraFields dump", !/Object\.entries\(extra/.test(s) && !s.includes("customName:"));
}
const po = read("src/app/procurement/po/[id]/pdf/page.tsx");
check("PO footer fixed to page bottom", /\.page-footer-inner \{\s*\n\s*position: fixed !important;\s*\n\s*bottom: 0 !important;/.test(po));
check("PO tfoot spacer reserves footer height", /\.po-sheet > tfoot > tr > td \{\s*\n\s*height: 19mm/.test(po));

const gen = read("src/lib/pdfGenerator.ts");
check("server sales footer stamped bottom every page", gen.includes("drawLetterheadFooter(doc, spec.company, 798)"));
check("server PO footer stamped bottom every page", gen.includes("drawLetterheadFooter(doc, company, 798)"));
check("server PO footer not floating after signatures", !gen.includes("drawLetterheadFooter(doc, company, sigY"));
check("server duplicate subline suppressed (normalized)", gen.includes("subTrim.toLowerCase() !== name"));
check("server no raw extraFields key dump", !/Object\.entries\(extra/.test(gen));

// Duplicate-suppression logic cases (mirrors itemExtras / preview rawSub)
function sub(name, product, description, scope) {
  const raw = product ? description : (scope || description);
  return raw && String(raw).trim().toLowerCase() !== name.trim().toLowerCase() ? raw : null;
}
check("customName title, no scope -> no subline", sub("Core Cutting", false, "Core Cutting", null) === null);
check("scope == title -> no duplicate", sub("Core Cutting", false, null, "Core Cutting") === null);
check("scope differs -> shown once", sub("Core Cutting", false, null, "Wall cutting 4 inch") === "Wall cutting 4 inch");
check("product description == name (case/space) -> suppressed", sub("Y-Joint", true, " y-joint ", null) === null);
check("product description differs -> shown", sub("Y-Joint", true, "Model FQZHN-02D", null) === "Model FQZHN-02D");

// Header spacing: titles/banners below letterhead bottom (PO banner y=88
// overlapped TCE NTN/STRN/Mobile lines; header ends y=108)
check("letterhead returns bottom edge", gen.includes("): number {") && gen.includes("return 108;"));
check("PO banner below letterhead", gen.includes("const bannerY = headerBottom + 8;") && !gen.includes("doc.rect(startX, 88,"));
check("PO details below banner", gen.includes("const detailsY = bannerY + 24;"));
check("sales title below letterhead", gen.includes("headerBottom + 10") && gen.includes("return headerBottom + 40;"));

console.log(fail ? `\n${fail} FAILURES` : "\nALL PASS");
process.exit(fail ? 1 : 0);
