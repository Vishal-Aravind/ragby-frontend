// Counts behind the Home "Get started" checklist. Owner/admin only, like the
// Home page itself. Each count is independent: one failing query leaves that
// step unticked instead of breaking the whole checklist.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabase, requireProjectTab } from "@/lib/supabase-api";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function count(table, projectId, extra = (q) => q) {
  try {
    const { count: n, error } = await extra(
      supabaseAdmin.from(table).select("id", { count: "exact", head: true }).eq("project_id", projectId)
    );
    return error ? 0 : n || 0;
  } catch {
    return 0;
  }
}

export async function GET(req, { params }) {
  const { projectId } = await params;
  const { supabase } = getSupabase(req);
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const access = await requireProjectTab(session.user.id, projectId, { minRole: "admin" });
  if (!access.ok) return access.response;

  const [whatsapp, products, services, plans, events, activeFlow, files, sources, chats, settings] = await Promise.all([
    count("whatsapp_integrations", projectId),
    count("products", projectId),
    count("appointment_services", projectId),
    count("service_plans", projectId),
    count("events", projectId),
    count("flows", projectId, (q) => q.eq("is_active", true).eq("channel", "whatsapp")),
    count("files", projectId),
    count("data_sources", projectId),
    count("chats", projectId),
    supabaseAdmin.from("appointment_settings").select("booking_slug").eq("project_id", projectId).maybeSingle()
      .then((r) => r.data || {}, () => ({})),
  ]);

  return NextResponse.json({
    whatsapp, products, services, plans, events, activeFlow, chats,
    knowledge: files + sources,
    bookingSlug: settings.booking_slug || null,
  });
}
