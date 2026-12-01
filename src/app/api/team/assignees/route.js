// src/app/api/team/assignees/route.js
// Who a conversation can be assigned to: owner + active members, id and a
// display label only. Any project member may read it — agents can't load
// /api/team (owner/admin only), so without this their Conversations view
// showed every assigned chat as "Unassigned".
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabase, getProjectRole } from "@/lib/supabase-api";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function GET(req) {
  const { supabase } = getSupabase(req);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const projectId = new URL(req.url).searchParams.get("projectId");
  if (!projectId) return NextResponse.json({ error: "projectId required" }, { status: 400 });

  const role = await getProjectRole(user.id, projectId);
  if (!role) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data: project } = await supabaseAdmin
    .from("projects").select("user_id").eq("id", projectId).maybeSingle();
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const [{ data: ownerProfile }, { data: members }] = await Promise.all([
    supabaseAdmin.from("profiles").select("email, name").eq("id", project.user_id).maybeSingle(),
    supabaseAdmin.from("project_members").select("user_id, email")
      .eq("project_id", projectId).eq("status", "active").order("created_at", { ascending: true }),
  ]);

  return NextResponse.json([
    { id: project.user_id, label: ownerProfile?.name || ownerProfile?.email || "Owner" },
    ...(members || []).filter(m => m.user_id).map(m => ({ id: m.user_id, label: m.email })),
  ]);
}
