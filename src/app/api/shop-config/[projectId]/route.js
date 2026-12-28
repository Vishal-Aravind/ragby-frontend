// src/app/api/shop-config/[projectId]/route.js
// Shop settings. Proxies to the backend, which owns the whole config:
// the shop fields (name, tax, currency, Razorpay) and the store fields
// (location, hours, pickup/delivery, order rules).
//
// FIX: this route used to query Supabase directly with its own column
// list. When the store fields moved off shop_branches onto shop_config,
// only the backend was taught about them — so the dashboard's Pickup &
// delivery / Order rules / hours section loaded blank whatever was
// stored, and saving never wrote those columns. The backend also
// enforces admin for store fields (an agent may only pause/resume) and
// validates hours, pincodes and coordinates, none of which happened here.
import { NextResponse } from "next/server";
import { authedProxy, readJson, UUID_RE } from "@/lib/shopProxy";

// Mirrors the backend's ShopConfigUpdate. Only keys the dashboard actually
// sent are forwarded: the backend applies model_fields_set, so an absent key
// is left alone while an explicit null clears (hours = always open).
const SHOP_KEYS = [
  "store_name", "store_phone", "gst_percent", "currency", "currency_code",
  "accent_color", "delivery_types", "terms_note", "razorpay_key_id",
  "is_enabled", "notify_owner_whatsapp",
];
const STORE_KEYS = [
  "address", "lat", "lng", "pincodes", "hours", "timezone", "accepting_orders",
  "pickup_enabled", "delivery_enabled", "delivery_per_km", "delivery_base_fee",
  "free_delivery_above", "max_delivery_km", "min_order_value", "prep_minutes",
];

export async function GET(req, { params }) {
  const { projectId } = await params;
  if (!UUID_RE.test(projectId || "")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return authedProxy(req, `/shop-config/${encodeURIComponent(projectId)}`);
}

export async function PUT(req, { params }) {
  const { projectId } = await params;
  if (!UUID_RE.test(projectId || "")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { body, error } = await readJson(req);
  if (error) return error;

  const payload = {};
  for (const k of [...SHOP_KEYS, ...STORE_KEYS]) {
    if (body && k in body) payload[k] = body[k];
  }
  // The secret is never sent to the browser, so a normal settings save has no
  // secret in its body — and the form seeds it as "". Forwarding that empty
  // string would wipe a legacy merchant's stored secret, and with it online
  // payments. Only forward one the merchant actually typed.
  const secret = typeof body?.razorpay_key_secret === "string" ? body.razorpay_key_secret.trim() : "";
  if (secret) payload.razorpay_key_secret = secret;

  return authedProxy(req, `/shop-config/${encodeURIComponent(projectId)}`, { method: "PUT", body: payload });
}
