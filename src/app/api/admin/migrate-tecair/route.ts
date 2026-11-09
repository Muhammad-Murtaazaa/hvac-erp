import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { runMigration } from "@/../scripts/migrate_tce_to_tecair";

export const dynamic = "force-dynamic";

/**
 * Super Admin Endpoint: Multi-Company Data Migration (TCE -> TECAIR)
 * 
 * GET: Performs a zero-risk DRY-RUN scan of TCE and returns candidate records.
 * POST: Performs the live atomic migration of records to TECAIR and cleans up TCE.
 */
export async function GET(req: NextRequest) {
  const session = await getCurrentUser(req);
  if (!session || (session.role.name !== "Admin" && !session.isDeveloper)) {
    return NextResponse.json({ error: "Unauthorized: Super Admin access required" }, { status: 403 });
  }

  try {
    const summary = await runMigration({ dryRun: true });
    return NextResponse.json({
      success: true,
      message: "Dry-run scan completed successfully.",
      summary,
    });
  } catch (err: any) {
    console.error("[Migration GET] Error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getCurrentUser(req);
  if (!session || (session.role.name !== "Admin" && !session.isDeveloper)) {
    return NextResponse.json({ error: "Unauthorized: Super Admin access required" }, { status: 403 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    if (!body.confirm) {
      return NextResponse.json(
        { error: "Confirmation required. Send { \"confirm\": true } to execute live migration." },
        { status: 400 }
      );
    }

    const summary = await runMigration({ dryRun: false });
    return NextResponse.json({
      success: true,
      message: "Live migration completed successfully with 100% verified trial balances.",
      summary,
    });
  } catch (err: any) {
    console.error("[Migration POST] Error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
