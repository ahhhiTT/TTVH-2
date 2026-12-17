import { after } from "next/server";
import { runSlot, SLOTS, type Slot } from "@/lib/tasks/notify";

// Called by the Supabase schedule (scripts/tasks/notify_cron.sql) with
// "Authorization: Bearer <TASKS_CRON_SECRET>". Answers at once and sends after.
export async function POST(request: Request) {
  const secret = process.env.TASKS_CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const slot = new URL(request.url).searchParams.get("slot") as Slot | null;
  if (!slot || !SLOTS.includes(slot)) return Response.json({ ok: false, error: "slot" }, { status: 400 });
  after(async () => {
    try {
      const r = await runSlot(slot);
      console.info("[tasks-notify]", slot, JSON.stringify(r));
    } catch (e) {
      console.error("[tasks-notify]", slot, e);
    }
  });
  return Response.json({ ok: true, slot }, { status: 202 });
}
