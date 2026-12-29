import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase-api";
import { requireStaff, supabaseAdmin } from "@/lib/admin-auth";
import { PLAN_PRICES } from "@/lib/pricing";
import { fetchAll } from "@/lib/supabasePage";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(req) {
  const { supabase } = getSupabase(req);
  const staff = await requireStaff(supabase);
  if (!staff) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const month = new Date().toISOString().slice(0, 7);

  // Every figure on this page used to come from an unbounded select counted
  // in JS, and PostgREST stops at 1000 rows without saying so — total users,
  // total projects, messages this month and the trend all plateaued at 1000
  // and would have read as the business flatlining.
  //
  // Only profiles and usage are fetched row by row, because their values are
  // needed per row (plan mix, usage counts); both are bounded by customer
  // count. Projects and the message trend ask the database for counts
  // instead, so no message row crosses the wire to be tallied here.
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const start = new Date(Date.now() - i * DAY_MS);
    days.push(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())));
  }

  const [profiles, usage, projectsRes, suspendedRes, messageCounts] = await Promise.all([
    fetchAll(() => supabaseAdmin.from("profiles").select("id, plan, created_at")),
    fetchAll(() => supabaseAdmin.from("usage").select("count").eq("month", month)),
    supabaseAdmin.from("projects").select("id", { count: "exact", head: true }),
    supabaseAdmin.from("projects").select("id", { count: "exact", head: true }).eq("suspended", true),
    Promise.all(days.map(d => supabaseAdmin
      .from("chat_messages")
      .select("id", { count: "exact", head: true })
      .gte("created_at", d.toISOString())
      .lt("created_at", new Date(d.getTime() + DAY_MS).toISOString())
      .then(r => r.count || 0))),
  ]);

  const planCounts = { free: 0, pro: 0, business: 0 };
  profiles.forEach(p => { planCounts[p.plan || "free"] = (planCounts[p.plan || "free"] || 0) + 1; });

  // Estimated MRR — assumes monthly billing for every paid customer, since
  // billing cycle (monthly vs. yearly) isn't stored locally, only on the
  // Razorpay subscription itself. Labeled as an estimate/upper bound in the
  // UI, not presented as exact. Uses the same PLAN_PRICES the pricing page
  // shows customers, not a second hand-typed number.
  const mrrEstimate =
    planCounts.pro * PLAN_PRICES.pro.monthlyUSD +
    planCounts.business * PLAN_PRICES.business.monthlyUSD;

  const messagesThisMonth = usage.reduce((sum, u) => sum + (u.count || 0), 0);

  // 14-day signup + message trend, bucketed by day (matches AnalyticsTab.js's
  // existing "messages per day" recharts pattern).
  const dayBuckets = {};
  days.forEach((d, i) => {
    const key = d.toISOString().slice(0, 10);
    dayBuckets[key] = { date: key, signups: 0, messages: messageCounts[i] };
  });
  profiles.forEach(p => {
    const d = (p.created_at || "").slice(0, 10);
    if (dayBuckets[d]) dayBuckets[d].signups += 1;
  });

  return NextResponse.json({
    totalUsers: profiles.length,
    totalProjects: projectsRes.count || 0,
    suspendedProjects: suspendedRes.count || 0,
    planCounts,
    mrrEstimate,
    messagesThisMonth,
    trend: Object.values(dayBuckets),
  });
}
