// Saves / removes this browser's phone-alert subscription. Any team member
// can turn alerts on for themselves; the backend (push.py) decides per alert
// who may receive it (e.g. only people with Shop access get order alerts).
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabase, requireProjectTab } from "@/lib/supabase-api";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const isPushUrl = (u) => {
  try { return new URL(u).protocol === "https:" && u.length <= 1000; } catch { return false; }
};

export async function POST(req) {
  const { supabase } = getSupabase(req);
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { projectId, subscription } = body;
  const access = await requireProjectTab(session.user.id, projectId, {});
  if (!access.ok) return access.response;

  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (!isPushUrl(endpoint) || typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 200 || auth.length > 100) {
    return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
  }

  // One browser = one row; re-subscribing (or another user on the same
  // phone) takes the row over.
  const { error } = await supabaseAdmin.from("push_subscriptions").upsert(
    { user_id: session.user.id, project_id: projectId, endpoint, p256dh, auth },
    { onConflict: "endpoint" }
  );
  if (error) return NextResponse.json({ error: "Could not turn on alerts." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req) {
  const { supabase } = getSupabase(req);
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { endpoint } = await req.json().catch(() => ({}));
  if (!isPushUrl(endpoint)) return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
  await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", session.user.id);
  return NextResponse.json({ ok: true });
}
