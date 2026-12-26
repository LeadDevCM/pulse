import { NextResponse } from "next/server";
import { kv } from "@/lib/kv";
import { requireRole } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import type { ScheduledBatch } from "@/types";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireRole(["partner", "office_manager"]);
  if (error) return error;

  const { id } = await params;
  const raw = await kv.get<string>(`batch:${id}`);
  if (!raw) {
    return NextResponse.json({ error: "batch_not_found" }, { status: 404 });
  }

  const batch: ScheduledBatch = typeof raw === "string" ? JSON.parse(raw) : raw;

  let templateName = "";
  if (batch.templateId) {
    const tRaw = await kv.get(`survey:template:${batch.templateId}`);
    if (tRaw) {
      const t = typeof tRaw === "string" ? JSON.parse(tRaw) : tRaw;
      templateName = t.name || "";
    }
  }

  const total = batch.entries.length;
  const sent = batch.entries.filter((e) => e.status === "sent").length;
  const failed = batch.entries.filter((e) => e.status === "failed").length;
  const expired = batch.entries.filter((e) => e.status === "expired").length;
  const cancelled = batch.entries.filter((e) => e.status === "cancelled").length;
  const pending = batch.entries.filter((e) => e.status === "pending" || e.status === "consent_pending").length;

  return NextResponse.json({
    batch: {
      id: batch.id,
      date: batch.date,
      templateId: batch.templateId,
      templateName,
      createdAt: batch.createdAt,
      total,
      sent,
      failed,
      expired,
      cancelled,
      pending,
      complete: pending === 0,
      entries: batch.entries,
    },
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, session } = await requireRole(["partner", "office_manager"]);
  if (error) return error;

  const { id } = await params;
  const raw = await kv.get<string>(`batch:${id}`);
  if (!raw) {
    return NextResponse.json({ error: "batch_not_found" }, { status: 404 });
  }

  const batch: ScheduledBatch = typeof raw === "string" ? JSON.parse(raw) : raw;
  const { action, entryIndex } = await request.json();

  if (action === "cancel_entry" && typeof entryIndex === "number") {
    const entry = batch.entries[entryIndex];
    if (!entry) {
      return NextResponse.json({ error: "entry_not_found" }, { status: 404 });
    }
    if (entry.status !== "pending" && entry.status !== "consent_pending") {
      return NextResponse.json({ error: "entry_not_cancellable" }, { status: 400 });
    }
    batch.entries[entryIndex].status = "cancelled";
    await kv.set(`batch:${id}`, JSON.stringify(batch));

    await logAudit({
      action: "batch_entry_cancelled",
      userId: session.user.id,
      userRole: session.user.role,
      resourceType: "batch",
      resourceId: id,
      metadata: { entryIndex: String(entryIndex), clientId: entry.clientId },
    });

    return NextResponse.json({ success: true });
  }

  if (action === "cancel_all") {
    let cancelled = 0;
    for (let i = 0; i < batch.entries.length; i++) {
      if (batch.entries[i].status === "pending" || batch.entries[i].status === "consent_pending") {
        batch.entries[i].status = "cancelled";
        cancelled++;
      }
    }
    await kv.set(`batch:${id}`, JSON.stringify(batch));

    await logAudit({
      action: "batch_cancelled",
      userId: session.user.id,
      userRole: session.user.role,
      resourceType: "batch",
      resourceId: id,
      metadata: { cancelledCount: String(cancelled) },
    });

    return NextResponse.json({ success: true, cancelled });
  }

  return NextResponse.json({ error: "invalid_action" }, { status: 400 });
}
