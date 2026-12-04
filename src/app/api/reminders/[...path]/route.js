// src/app/api/reminders/[...path]/route.js
// Forwards /api/reminders/* to the backend's /reminders/* with the user's
// token. The backend checks the Reminders tab permission on every call.
import { NextResponse } from "next/server";
import { getSupabase, getToken } from "@/lib/supabase-api";
import { proxyToBackend } from "@/lib/backend-proxy";

const SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;

async function forward(req, params, method) {
  const { supabase } = getSupabase(req);
  const token = await getToken(supabase);
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { path } = await params;
  if (!Array.isArray(path) || !path.every(p => SAFE_SEGMENT.test(p))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const query = new URL(req.url).search;
  let body;
  if (method === "POST" || method === "PUT") {
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
  }
  return proxyToBackend(`/reminders/${path.join("/")}${query}`, { token, method, body, timeoutMs: 60000 });
}

export const GET = (req, { params }) => forward(req, params, "GET");
export const POST = (req, { params }) => forward(req, params, "POST");
export const PUT = (req, { params }) => forward(req, params, "PUT");
export const DELETE = (req, { params }) => forward(req, params, "DELETE");
