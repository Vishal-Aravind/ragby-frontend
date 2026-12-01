//app\api\chats\[chatId]\messages\route.js

import { NextResponse } from "next/server";
import { getSupabase, getProjectAccess, canSeeChat } from "@/lib/supabase-api";

export async function GET(req, { params }) {
  const { supabase } = getSupabase(req);
  const { chatId } = await params;   // ✅ correct

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // FIX: previously any logged-in user could read any project's chat
  // transcript by guessing/incrementing a chatId.
  const { data: chat } = await supabase.from("chats").select("project_id, assigned_to").eq("id", chatId).maybeSingle();
  if (!chat) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const access = await getProjectAccess(user.id, chat.project_id);
  const role = access.role;
  if (!role) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!canSeeChat(access, user.id, chat)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data, error } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("chat_id", chatId)
    .order("created_at");

  if (error) {
    console.error("chat messages load failed:", error);
    return NextResponse.json({ error: "Could not load messages." }, { status: 500 });
  }

  return NextResponse.json(data || []);
}
