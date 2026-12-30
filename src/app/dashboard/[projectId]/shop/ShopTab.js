"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Plus, Trash2, Loader2, ShoppingBag, Settings,
  Package, ClipboardList, Upload,
  ToggleLeft, ToggleRight, Lock, AlertTriangle, Tag
} from "lucide-react";
import AppAlertDialog from "@/components/alertdialog";
import { toast } from "sonner";
import { uploadMedia } from "@/lib/uploadMedia";
import RazorpayConnectCard from "@/components/RazorpayConnectCard";
import { confirmDialog } from "@/components/confirmDialog";
import StoreSettings, { toStorePayload } from "./StoreSettings";
import OrderCard, { ORDER_STATUSES, normalizeStatus } from "./OrderCard";
import { getOrdersSeenAt, markOrdersSeen } from "@/lib/newOrders";
import OffersPanel from "./OffersPanel";
import BrandingCard from "./BrandingCard";
import TaxInvoiceCard from "./TaxInvoiceCard";

const TABS = [
  { id: "settings",  label: "Settings",  icon: Settings },
  { id: "catalogs",  label: "Products",  icon: ShoppingBag },
  { id: "offers",    label: "Offers",    icon: Tag },
  { id: "orders",    label: "Orders",    icon: ClipboardList },
];

const ORDER_FILTERS = [["all", "All"], ...ORDER_STATUSES];

// Per-viewer UI preferences only; every read/write is guarded because
// storage can be blocked (private mode, site data cleared).
function readPref(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function writePref(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
}

export default function ShopTab({ project }) {
  const projectId = project?.id || project;
  // UI hint only (the backend enforces roles). Admin-only controls are
  // hidden for agents; a missing role falls back to showing them and the
  // server's 403 message explains.
  const myRole = project?.myRole;
  const isAdmin = !myRole || myRole === "owner" || myRole === "admin";
  const notifyPrefKey = `zavo_shop_notify_${projectId}`;
  const [activeTab, setActiveTab] = useState("settings");

  // ── Settings ─────────────────────────────────────────
  const [config, setConfig] = useState(null);
  // Only a connected Shopify store has an in-chat checkout link to switch on.
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSaved, setConfigSaved] = useState(false);
  const [razorpayConnected, setRazorpayConnected] = useState(false);

  // ── Offers (only "is any offer live?" here, for the terms-note warning;
  // the Offers tab loads and manages the full list itself) ──
  const [hasActiveOffers, setHasActiveOffers] = useState(false);

  // ── Products ──────────────────────────────────────────
  // Catalogs are an internal container only: products need a catalog_id, and
  // Shopify sync keeps its own row. The merchant never sees them. The one
  // grouping they and the customer both see is the product's `category`.
  const [catalogs, setCatalogs] = useState([]);
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [categoryEdit, setCategoryEdit] = useState(null);   // {from, to} while renaming
  const [savingCategory, setSavingCategory] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState(emptyProductForm());
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // ── Orders ────────────────────────────────────────────
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState(null);
  const [orderFilter, setOrderFilter] = useState("all");
  const [orderBusy, setOrderBusy] = useState(null);
  const [notifyCustomer, setNotifyCustomer] = useState(true);

  // ── Delete dialogs ────────────────────────────────────
  const [categoryToClear, setCategoryToClear] = useState(null);
  const [deleteProductOpen, setDeleteProductOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState(null);

  function emptyProductForm() {
    return {
      name: "", description: "", price: "",
      category: "", gst_percent: "",
      image_url: "", is_available: true, sort_order: "0",
    };
  }

  // ── Load config ───────────────────────────────────────
  useEffect(() => {
    if (!projectId) return;
    fetch(`/api/shop-config/${projectId}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data) setConfig(data);
        else setConfig({
          store_name: "", gst_percent: 0,
          currency: "₹", accent_color: "#16a34a",
          delivery_types: ["Takeaway"], terms_note: "",
          razorpay_key_id: "", razorpay_key_secret: "", is_enabled: false,
        });
      });
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    setNotifyCustomer(readPref(notifyPrefKey) !== "0");
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    fetch(`/api/shop-offers?project_id=${projectId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(data => { if (Array.isArray(data)) setHasActiveOffers(data.some(o => o.state === "active")); })
      .catch(() => { /* warning only; ignore */ });
  }, [projectId]);


  // ── Load every product in the shop ────────────────────
  // Request counter: an older, slower response must not overwrite a newer one.
  const productReqRef = useRef(0);
  const fetchProducts = async () => {
    const reqId = ++productReqRef.current;
    setLoadingProducts(true);
    try {
      const [pRes, cRes] = await Promise.all([
        fetch(`/api/products?project_id=${projectId}`),
        fetch(`/api/catalogs?project_id=${projectId}`),
      ]);
      if (reqId !== productReqRef.current) return;
      if (pRes.ok) setProducts(await pRes.json() || []);
      if (cRes.ok) setCatalogs(await cRes.json() || []);
    } catch {
      if (reqId === productReqRef.current) toast.error("Couldn't load your products.");
    }
    if (reqId === productReqRef.current) setLoadingProducts(false);
  };

  useEffect(() => {
    if (projectId) fetchProducts();
  }, [projectId]);

  // ── Load orders ───────────────────────────────────────
  const orderReqRef = useRef(0);
  const fetchOrders = async () => {
    const reqId = ++orderReqRef.current;
    setLoadingOrders(true);
    try {
      const res = await fetch(`/api/orders?project_id=${projectId}`);
      if (reqId !== orderReqRef.current) return;
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data)) {
        setOrders(data);
        setOrdersError(null);
      } else {
        setOrdersError(data?.error || "Couldn't load orders.");
      }
    } catch {
      if (reqId === orderReqRef.current) setOrdersError("Couldn't load orders. Check your connection and try again.");
    }
    if (reqId === orderReqRef.current) setLoadingOrders(false);
  };

  useEffect(() => {
    if (projectId && activeTab === "orders") fetchOrders();
  }, [projectId, activeTab]);

  // Opening Orders clears the dashboard bell. The previous marker is kept for
  // this visit so the orders that arrived since then are tagged NEW.
  const [ordersSeenBefore, setOrdersSeenBefore] = useState(null);
  useEffect(() => {
    if (!projectId || activeTab !== "orders") return;
    setOrdersSeenBefore(prev => prev || getOrdersSeenAt(projectId));
    markOrdersSeen(projectId);
  }, [projectId, activeTab]);
  const isNewOrder = (o) => {
    if (!ordersSeenBefore || ["pending", "cancelled"].includes(o.status)) return false;
    return new Date(o.placed_at || o.created_at).getTime() > new Date(ordersSeenBefore).getTime();
  };

  // ── Save config ───────────────────────────────────────
  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const { status, warnings, ...rest } = config;
      const res = await fetch(`/api/shop-config/${projectId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...rest, ...toStorePayload(config) }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        if (data) setConfig(data);
        setConfigSaved(true);
        setTimeout(() => setConfigSaved(false), 2000);
      } else {
        const d = data?.detail;
        toast.error(data?.error || (typeof d === "string" ? d : d?.message) || "Couldn't save your settings.");
      }
    } catch {
      toast.error("Couldn't reach the server. Check your connection and try again.");
    }
    setSavingConfig(false);
  };

  // ── Grouping ──────────────────────────────────────────
  const UNGROUPED = "Other";
  const categoryOf = (p) => (p.category || "").trim() || UNGROUPED;
  // Every category currently in use, for the form's dropdown.
  const categoryNames = Array.from(new Set(products.map(categoryOf).filter(c => c !== UNGROUPED))).sort(
    (a, b) => a.localeCompare(b)
  );
  // Products grouped the way the customer sees them. Ungrouped last.
  const groupedProducts = (() => {
    const by = new Map();
    for (const p of products) {
      const c = categoryOf(p);
      if (!by.has(c)) by.set(c, []);
      by.get(c).push(p);
    }
    return [...by.entries()].sort(([a], [b]) =>
      a === UNGROUPED ? 1 : b === UNGROUPED ? -1 : a.localeCompare(b)
    );
  })();

  // A product row needs a catalog_id. One invisible catalog per shop is
  // enough; Shopify's own row is left alone so a resync still matches it.
  const ensureCatalogId = async () => {
    const pick = (list) => (list.find(c => c.source !== "shopify") || list[0]);
    let own = pick(catalogs);
    if (own) return own.id;
    // Local state may simply not have loaded yet. Ask the server before
    // creating, so a slow first load can't leave the shop with two
    // containers.
    const fresh = await fetch(`/api/catalogs?project_id=${projectId}`)
      .then(r => (r.ok ? r.json() : []))
      .catch(() => []);
    own = pick(fresh || []);
    if (own) { setCatalogs(fresh); return own.id; }
    const res = await fetch("/api/catalogs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: projectId, name: "Products" }),
    });
    if (!res.ok) return null;
    const created = await res.json().catch(() => null);
    if (created?.id) setCatalogs(cs => [...cs, created]);
    return created?.id || null;
  };

  // ── Rename a category (applies to every product under it) ──
  const saveCategoryRename = async () => {
    const from = categoryEdit?.from;
    const to = (categoryEdit?.to || "").trim();
    if (!from || !to || to === from) { setCategoryEdit(null); return; }
    setSavingCategory(true);
    const affected = products.filter(p => categoryOf(p) === from);
    const results = await Promise.all(affected.map(p =>
      fetch(`/api/products/${p.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: to }),
      }).then(r => r.ok).catch(() => false)
    ));
    if (results.some(ok => !ok)) toast.error("Some products couldn't be moved. Please try again.");
    setSavingCategory(false);
    setCategoryEdit(null);
    await fetchProducts();
  };

  // ── Remove a category: its products move to Other, nothing is deleted ──
  const confirmClearCategory = async () => {
    const name = categoryToClear;
    setCategoryToClear(null);
    const affected = products.filter(p => categoryOf(p) === name);
    await Promise.all(affected.map(p =>
      fetch(`/api/products/${p.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: "" }),
      }).catch(() => {})
    ));
    await fetchProducts();
  };

  // ── Save product ──────────────────────────────────────
  const handleSaveProduct = async () => {
    if (!productForm.name.trim() || !productForm.price) return;
    setSavingProduct(true);
    // Created on demand the first time, so "Add product" works on an empty
    // shop — a merchant no longer has to invent a grouping before selling.
    const catalogId = editingProduct?.catalog_id || await ensureCatalogId();
    if (!catalogId) {
      toast.error("Couldn't save this product. Please try again.");
      setSavingProduct(false);
      return;
    }
    const payload = {
      ...productForm,
      project_id: projectId,
      catalog_id: catalogId,
      category: (productForm.category || "").trim(),
      price: parseFloat(productForm.price),
      gst_percent: String(productForm.gst_percent ?? "").trim() === "" ? null : parseFloat(productForm.gst_percent),
      sort_order: parseInt(productForm.sort_order || 0),
    };

    if (editingProduct) {
      await fetch(`/api/products/${editingProduct.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } else {
      await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    }

    setShowProductForm(false);
    setEditingProduct(null);
    setProductForm(emptyProductForm());
    setSavingProduct(false);
    await fetchProducts();
  };

  // ── Delete product ────────────────────────────────────
  const confirmDeleteProduct = async () => {
    await fetch(`/api/products/${productToDelete.id}`, { method: "DELETE" });
    setProductToDelete(null);
    setDeleteProductOpen(false);
    await fetchProducts();
  };

  // ── Upload product image ──────────────────────────────
  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    const { url, error } = await uploadMedia(file, "products");
    if (url) setProductForm(f => ({ ...f, image_url: url }));
    else toast.error(error);
    setUploadingImage(false);
    e.target.value = "";
  };

  // ── Update order status ───────────────────────────────
  // Goes through the backend, which checks the move is allowed and (when
  // notify is on) sends the customer a WhatsApp update. Cancelling asks
  // first, then asks whether to message the customer, the same as
  // cancelling an event registration.
  const STATUS_LABELS = Object.fromEntries(ORDER_STATUSES);
  const handleOrderAction = async (order, status) => {
    const oid = String(order.id).slice(0, 8).toUpperCase();
    let notify = notifyCustomer;
    if (status === "cancelled") {
      if (!(await confirmDialog({
        title: `Cancel order #${oid}?`,
        description: "This cannot be undone. If the customer already paid, refund them in Razorpay.",
        confirmText: "Cancel order", cancelText: "Keep it",
      }))) return;
      notify = await confirmDialog({
        title: "Send a WhatsApp message?",
        description: `Tell ${order.phone_number ? "+" + order.phone_number : "the customer"} on WhatsApp that their order is cancelled?\n\n` +
          'Note: this needs your WhatsApp account connected in Integrations, and the "Order Cancelled" template ' +
          "added and approved in Templates. Without an approved template, the message only reaches people who messaged you in the last 24 hours.",
        confirmText: "Yes, send", cancelText: "No, don't send",
      });
    }

    setOrderBusy(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, notify }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Couldn't update the order.");
        if (res.status === 409) fetchOrders(); // someone else may have moved it
        return;
      }
      const { notification, ...row } = data || {};
      setOrders(prev => prev.map(o => (o.id === order.id ? { ...o, ...row } : o)));

      const done = `Order #${oid}: ${STATUS_LABELS[status] || status}`;
      if (!notify || !notification) {
        toast.success(done);
      } else if (notification === "template") {
        toast.success(done, { description: "Customer notified on WhatsApp" });
      } else if (notification === "text") {
        toast.success(done, { description: "Sent (24-hour window only). Add the order templates so updates reach every customer." });
      } else if (notification === "skipped") {
        toast.success(done, { description: "WhatsApp isn't connected, so the customer wasn't notified." });
      } else {
        toast.warning(done, { description: "The WhatsApp message to the customer couldn't be sent." });
      }
    } catch {
      toast.error("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setOrderBusy(null);
    }
  };

  const toggleNotify = (on) => {
    setNotifyCustomer(on);
    writePref(notifyPrefKey, on ? "1" : "0");
  };

  const filteredOrders = orderFilter === "all"
    ? orders
    : orders.filter(o => normalizeStatus(o.status) === orderFilter);

  // Products synced from a connected Shopify store — name/description/price/
  // image/availability are overwritten on every sync (see
  // backend/sources/shopify.py's field-ownership split), so editing them
  // here would just get silently clobbered next sync. Category/GST%/sort
  // order stay merchant-owned and editable either way.
  const isShopifyManaged = !!(editingProduct && editingProduct.shopify_product_id);

  if (!config) return (
    <div className="flex items-center justify-center h-40">
      <Loader2 size={20} className="animate-spin text-gray-400" />
    </div>
  );

  return (
    <div className="space-y-4">

      {/* ── Sub tab bar ── */}
      <div className="flex gap-1 p-1 bg-gray-100 rounded-xl w-fit">
        {TABS.map(tab => {
          const Icon = tab.icon;
          return (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab.id
                  ? "bg-white text-gray-900 shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
              }`}>
              <Icon size={14} />{tab.label}
            </button>
          );
        })}
      </div>

      {/* Delivery is switched on but has no area, so customers silently
          only get pickup. */}
      {(config.warnings || []).includes("delivery_not_configured") && activeTab !== "settings" && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <AlertTriangle size={16} className="shrink-0" />
          <p className="flex-1 min-w-0">
            Delivery is on but no delivery area is set, so customers can only pick up.
            Add a max distance (with your shop's pin on the map) or pincodes.
          </p>
          {isAdmin && (
            <Button size="sm" variant="outline" onClick={() => setActiveTab("settings")}>Set up delivery</Button>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════
          OFFERS TAB
      ════════════════════════════════════════ */}
      {activeTab === "offers" && (
        <OffersPanel
          projectId={projectId}
          isAdmin={isAdmin}
          currency={config.currency || "₹"}
          defaultTimezone={config.timezone || "Asia/Kolkata"}
          onOffersChange={(list) => setHasActiveOffers(list.some(o => o.state === "active"))}
        />
      )}

      {/* ════════════════════════════════════════
          SETTINGS TAB
      ════════════════════════════════════════ */}
      {activeTab === "settings" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

          {/* Shop enabled — the master switch, so it sits on top */}
          <Card className="md:col-span-2">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-900">
                  Shop is {config.is_enabled ? "ON" : "OFF"}
                </p>
                <p className="text-xs text-gray-400">
                  {config.is_enabled
                    ? "Customers can browse and order from your shop"
                    : "Customers can't browse or order. Existing orders still get updates."}
                </p>
              </div>
              <button onClick={() => setConfig(c => ({ ...c, is_enabled: !c.is_enabled }))}>
                {config.is_enabled
                  ? <ToggleRight size={28} className="text-green-600" />
                  : <ToggleLeft size={28} className="text-gray-400" />}
              </button>
            </CardContent>
          </Card>

          {/* Shop details */}
          <Card className="md:col-span-2">
            <CardContent className="p-6 space-y-4">
              <h3 className="font-semibold text-gray-900">Shop details</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Shop name</label>
                  <Input placeholder="e.g. Annapoorna Sweets" maxLength={80}
                    value={config.store_name || ""}
                    onChange={e => setConfig(c => ({ ...c, store_name: e.target.value }))} />
                  <p className="text-[11px] text-gray-400 mt-1">Shown to customers in the cart, order messages and invoices.</p>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Phone number</label>
                  <Input placeholder="+91 98765 43210" inputMode="tel"
                    value={config.store_phone || ""}
                    onChange={e => setConfig(c => ({ ...c, store_phone: e.target.value }))} />
                  <p className="text-[11px] text-gray-400 mt-1">Customers see it to contact you. New-order alerts go to this number on WhatsApp.</p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-gray-700">WhatsApp alert for new orders</p>
                  <p className="text-xs text-gray-400">
                    {(config.store_phone || "").trim()
                      ? "Sent to the phone number above. Turn off to watch orders in the dashboard only."
                      : "Add a phone number above to get alerts."}
                  </p>
                </div>
                <Switch checked={config.notify_owner_whatsapp !== false}
                  onCheckedChange={(v) => setConfig(c => ({ ...c, notify_owner_whatsapp: !!v }))}
                  aria-label="WhatsApp alert for new orders" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Note shown at checkout (optional)</label>
                <Input placeholder="e.g. No returns on food items. T&C apply."
                  value={config.terms_note || ""}
                  onChange={e => setConfig(c => ({ ...c, terms_note: e.target.value }))} />
              </div>
            </CardContent>
          </Card>

          <StoreSettings config={config} setConfig={setConfig} currency={config.currency || "₹"} disabled={!isAdmin} />

          {/* Prices & tax */}
          <Card>
            <CardContent className="p-6 space-y-4">
              <h3 className="font-semibold text-gray-900">Prices & tax</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Currency symbol</label>
                  <Input placeholder="₹"
                    value={config.currency || "₹"}
                    onChange={e => setConfig(c => ({ ...c, currency: e.target.value }))} />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Currency code (for payments)</label>
                  <Input placeholder="INR" maxLength={3}
                    value={config.currency_code || "INR"}
                    onChange={e => setConfig(c => ({ ...c, currency_code: e.target.value.toUpperCase() }))} />
                </div>
              </div>
              <p className="text-xs text-gray-400 -mt-2">
                The code (INR, USD...) is what Razorpay charges in. Filled from your Shopify store if you connected one first.
              </p>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">GST % (shop rate)</label>
                <Input type="number" min="0" max="100" step="any" placeholder="5"
                  value={config.gst_percent ?? 0}
                  onChange={e => setConfig(c => ({ ...c, gst_percent: parseFloat(e.target.value) || 0 }))} />
                <p className="text-[11px] text-gray-400 mt-1">Used for products without their own GST %. Prices are entered without GST - it is added at checkout. Use 0 if you don't charge GST.</p>
              </div>
            </CardContent>
          </Card>

          {/* Payment */}
          <Card>
            <CardContent className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-gray-900">Payment (Razorpay)</h3>
              </div>
              <RazorpayConnectCard
                projectId={projectId}
                compact
                onStatusChange={setRazorpayConnected}
              />
              {!razorpayConnected && (config.razorpay_key_id || config.razorpay_key_secret) && (
                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                  You're still using an older manual API key setup - connect with Razorpay above to switch to the
                  new, more secure OAuth connection. Your existing setup keeps working until you do.
                </p>
              )}
              {!razorpayConnected && !(config.razorpay_key_id || config.razorpay_key_secret) && (
                <p className="text-xs text-gray-400">
                  ⚠️ Connect Razorpay to collect payment - orders will be confirmed without collecting payment until then.
                </p>
              )}

            </CardContent>
          </Card>

          <BrandingCard
            projectId={projectId}
            config={config}
            isAdmin={isAdmin}
            hasActiveOffers={hasActiveOffers}
            onBrandingSaved={(b) => setConfig(c => ({ ...c, ...b }))}
          />

          <TaxInvoiceCard projectId={projectId} isAdmin={isAdmin} />

          {/* Save button */}
          <div className="md:col-span-2">
            <Button onClick={handleSaveConfig} disabled={savingConfig} className="w-full md:w-auto">
              {savingConfig ? <><Loader2 size={14} className="animate-spin mr-2" />Saving...</> : "Save Settings"}
            </Button>
            {configSaved && <span className="ml-3 text-sm text-green-600 font-medium">✓ Saved</span>}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════
          PRODUCTS TAB
      ════════════════════════════════════════ */}
      {activeTab === "catalogs" && (
        <>
          {/* One flat list of everything you sell, grouped the way the
              customer sees it. There used to be a catalog level above this
              that the customer could only ever see one of. */}
          <div className="space-y-4">
              {/* Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-gray-900">
                    {products.length === 0 ? "Products" : `${products.length} product${products.length === 1 ? "" : "s"}`}
                  </span>
                  {groupedProducts.length > 1 && (
                    <span className="text-xs text-gray-400">
                      in {groupedProducts.length} categories
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => { setShowProductForm(true); setEditingProduct(null); setProductForm(emptyProductForm()); }}>
                    <Plus size={13} className="mr-1" /> Add Product
                  </Button>
                </div>
              </div>

              {/* Product form */}
              {showProductForm && (
                <Card>
                  <CardContent className="p-6 space-y-4">
                    <h3 className="font-semibold text-gray-900">
                      {editingProduct ? "Edit Product" : "Add Product"}
                    </h3>
                    {isShopifyManaged && (
                      <div className="flex items-start gap-2 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                        <Lock size={13} className="text-blue-500 mt-0.5 shrink-0" />
                        <p className="text-xs text-blue-700">
                          Name, description, price, image, and availability are managed by Shopify -
                          edit them in your Shopify admin and they'll sync here automatically.
                          Category, GST %, and sort order are yours to set.
                        </p>
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-3">
                        <div>
                          <label className="text-xs text-gray-500 mb-1 block">Product Name *</label>
                          <Input placeholder="e.g. Ghee Pongal" disabled={isShopifyManaged}
                            value={productForm.name}
                            onChange={e => setProductForm(f => ({ ...f, name: e.target.value }))} />
                        </div>
                        <div>
                          <label className="text-xs text-gray-500 mb-1 block">Description</label>
                          <Input placeholder="Short description (optional)" disabled={isShopifyManaged}
                            value={productForm.description}
                            onChange={e => setProductForm(f => ({ ...f, description: e.target.value }))} />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-gray-500 mb-1 block">Price *</label>
                            <Input type="number" min="0" placeholder="115" disabled={isShopifyManaged}
                              value={productForm.price}
                              onChange={e => setProductForm(f => ({ ...f, price: e.target.value }))} />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500 mb-1 block">GST %</label>
                            <Input type="number" min="0" max="100" step="any"
                              placeholder={config?.gst_percent != null ? `Shop rate (${config.gst_percent}%)` : "Shop rate"}
                              value={productForm.gst_percent}
                              onChange={e => setProductForm(f => ({ ...f, gst_percent: e.target.value }))} />
                            <p className="text-[11px] text-gray-400 mt-1">Leave empty to use the shop rate. Type 0 for no GST on this item.</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-gray-500 mb-1 block">Category</label>
                            {/* Pick an existing one so a typo can't split a
                                group in two on the customer's menu; the free
                                text is only for genuinely new categories. */}
                            {categoryNames.length > 0 && (
                              <select
                                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm mb-1.5"
                                value={categoryNames.includes(productForm.category) ? productForm.category : "__new"}
                                onChange={e => setProductForm(f => ({
                                  ...f, category: e.target.value === "__new" ? "" : e.target.value,
                                }))}
                              >
                                <option value="">Other (ungrouped)</option>
                                {categoryNames.map(c => <option key={c} value={c}>{c}</option>)}
                                <option value="__new">+ New category…</option>
                              </select>
                            )}
                            {(categoryNames.length === 0 || !categoryNames.includes(productForm.category)) && (
                              <Input placeholder="e.g. Keychains (optional)"
                                value={productForm.category}
                                onChange={e => setProductForm(f => ({ ...f, category: e.target.value }))} />
                            )}
                            <p className="text-[11px] text-gray-400 mt-1">
                              Customers use this to filter your menu. Leave empty to list it under Other.
                            </p>
                          </div>
                          <div>
                            <label className="text-xs text-gray-500 mb-1 block">Sort Order</label>
                            <Input type="number" min="0" placeholder="0"
                              value={productForm.sort_order}
                              onChange={e => setProductForm(f => ({ ...f, sort_order: e.target.value }))} />
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <label className="text-sm text-gray-700">Available</label>
                          <button disabled={isShopifyManaged}
                            onClick={() => setProductForm(f => ({ ...f, is_available: !f.is_available }))}
                            className={isShopifyManaged ? "opacity-40 cursor-not-allowed" : ""}>
                            {productForm.is_available
                              ? <ToggleRight size={24} className="text-green-600" />
                              : <ToggleLeft size={24} className="text-gray-400" />}
                          </button>
                        </div>
                      </div>

                      {/* Image upload */}
                      <div className="space-y-3">
                        <label className="text-xs text-gray-500 mb-1 block">Product Image</label>
                        {productForm.image_url ? (
                          <div className="relative">
                            <img src={productForm.image_url} alt="product"
                              className="w-full h-40 object-cover rounded-lg border" />
                            {!isShopifyManaged && (
                              <button onClick={() => setProductForm(f => ({ ...f, image_url: "" }))}
                                className="absolute top-2 right-2 bg-white border rounded-full p-1 shadow-sm hover:bg-red-50">
                                <Trash2 size={12} className="text-red-500" />
                              </button>
                            )}
                          </div>
                        ) : isShopifyManaged ? (
                          <div className="flex items-center justify-center w-full h-40 border-2 border-dashed rounded-lg text-xs text-gray-400">
                            No image set in Shopify
                          </div>
                        ) : (
                          <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-dashed rounded-lg cursor-pointer hover:bg-gray-50 transition-colors">
                            {uploadingImage
                              ? <Loader2 size={20} className="animate-spin text-gray-400" />
                              : <>
                                  <Upload size={20} className="text-gray-300 mb-2" />
                                  <p className="text-xs text-gray-400">Click to upload image</p>
                                  <p className="text-xs text-gray-300">JPG, PNG, WEBP · Max 5MB</p>
                                </>
                            }
                            <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                          </label>
                        )}
                        {!isShopifyManaged && (
                          <div>
                            <label className="text-xs text-gray-400 mb-1 block">Or paste image URL</label>
                            <Input placeholder="https://..."
                              value={productForm.image_url}
                              onChange={e => setProductForm(f => ({ ...f, image_url: e.target.value }))} />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex gap-2 pt-2 border-t">
                      <Button onClick={handleSaveProduct} disabled={savingProduct || !productForm.name || !productForm.price}>
                        {savingProduct ? <><Loader2 size={13} className="animate-spin mr-1" />Saving...</> : editingProduct ? "Update Product" : "Add Product"}
                      </Button>
                      <Button variant="outline" onClick={() => { setShowProductForm(false); setEditingProduct(null); setProductForm(emptyProductForm()); }}>
                        Cancel
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Products list */}
              {loadingProducts ? (
                <div className="flex items-center justify-center h-20">
                  <Loader2 size={18} className="animate-spin text-gray-400" />
                </div>
              ) : products.length === 0 ? (
                <div className="border-2 border-dashed rounded-xl p-12 text-center">
                  <Package size={32} className="mx-auto text-gray-300 mb-2" />
                  <p className="text-sm text-gray-400">No products yet</p>
                  <p className="text-xs text-gray-300 mt-1">Add your first product — you can group them later</p>
                  <Button className="mt-4" onClick={() => { setShowProductForm(true); setEditingProduct(null); setProductForm(emptyProductForm()); }}>
                    <Plus size={14} className="mr-1" /> Add Product
                  </Button>
                </div>
              ) : (
                <div className="space-y-6">
                  {groupedProducts.map(([groupName, groupProducts]) => (
                    <div key={groupName} className="space-y-2">
                      {/* Category heading: renaming or removing it here moves
                          every product under it, which is what the merchant
                          means by "rename a category". */}
                      <div className="flex items-center gap-2 group/cat">
                        {categoryEdit?.from === groupName ? (
                          <>
                            <Input autoFocus className="h-8 max-w-[220px]"
                              value={categoryEdit.to}
                              onChange={e => setCategoryEdit(c => ({ ...c, to: e.target.value }))}
                              onKeyDown={e => {
                                if (e.key === "Enter") saveCategoryRename();
                                if (e.key === "Escape") setCategoryEdit(null);
                              }} />
                            <Button size="sm" onClick={saveCategoryRename} disabled={savingCategory}>
                              {savingCategory ? <Loader2 size={13} className="animate-spin" /> : "Save"}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setCategoryEdit(null)}>Cancel</Button>
                          </>
                        ) : (
                          <>
                            <h4 className="text-sm font-semibold text-gray-700">{groupName}</h4>
                            <span className="text-xs text-gray-400">{groupProducts.length}</span>
                            {groupName !== UNGROUPED && (
                              <div className="flex items-center gap-1 opacity-0 group-hover/cat:opacity-100 focus-within:opacity-100 transition-opacity">
                                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs text-gray-500"
                                  onClick={() => setCategoryEdit({ from: groupName, to: groupName })}>
                                  Rename
                                </Button>
                                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs text-gray-500"
                                  onClick={() => setCategoryToClear(groupName)}>
                                  Remove
                                </Button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                  {groupProducts.map(product => (
                    <div key={product.id}
                      className="flex items-center gap-3 border rounded-xl px-4 py-3 bg-white hover:border-gray-300 transition-colors">
                      {product.image_url
                        ? <img src={product.image_url} alt={product.name} className="w-12 h-12 object-cover rounded-lg shrink-0" />
                        : <div className="w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center shrink-0">
                            <Package size={16} className="text-gray-400" />
                          </div>
                      }
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-gray-900 text-sm flex items-center gap-1.5">
                          {product.name}
                          {product.shopify_product_id && (
                            <span title="Synced from Shopify"><Lock size={11} className="text-gray-300" /></span>
                          )}
                        </p>
                        {/* No category here: the heading above the group
                            already says it. */}
                        <p className="text-xs text-gray-400">{config.currency || "₹"}{product.price}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-xs px-2 py-0.5 rounded-full border ${
                          product.is_available
                            ? "bg-green-50 text-green-700 border-green-200"
                            : "bg-gray-50 text-gray-400 border-gray-200"
                        }`}>
                          {product.is_available ? "Available" : "Unavailable"}
                        </span>
                        <Button variant="ghost" size="sm" onClick={() => {
                          setEditingProduct(product);
                          setProductForm({
                            name: product.name,
                            description: product.description || "",
                            price: product.price,
                            category: product.category || "",
                            gst_percent: product.gst_percent == null ? "" : String(product.gst_percent),
                            image_url: product.image_url || "",
                            is_available: product.is_available,
                            sort_order: product.sort_order || 0,
                          });
                          setShowProductForm(true);
                        }}>
                          ✏️
                        </Button>
                        {product.shopify_product_id ? (
                          <span title="Remove it in Shopify instead - deleting here would just be re-added on the next sync">
                            <Button variant="ghost" size="sm" disabled className="text-gray-300 cursor-not-allowed">
                              <Trash2 size={13} />
                            </Button>
                          </span>
                        ) : (
                          <Button variant="ghost" size="sm"
                            onClick={() => { setProductToDelete(product); setDeleteProductOpen(true); }}
                            className="text-red-400 hover:text-red-600 hover:bg-red-50">
                            <Trash2 size={13} />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                    </div>
                  ))}
                </div>
              )}
          </div>
        </>
      )}

      {/* ════════════════════════════════════════
          ORDERS TAB
      ════════════════════════════════════════ */}
      {activeTab === "orders" && (
        <div className="space-y-4">
          {/* Notify preference */}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input type="checkbox" checked={notifyCustomer} onChange={e => toggleNotify(e.target.checked)} />
              Notify customer on WhatsApp
            </label>
          </div>
          <p className="text-xs text-gray-400 -mt-2">
            Add the &quot;Order Status Update&quot; and &quot;Order Cancelled&quot; templates in{" "}
            <a href={`/dashboard/${projectId}/templates`} className="underline font-medium hover:text-gray-600">Templates</a>{" "}
            so updates reach every customer. Without them, messages only reach people who messaged you in the last 24 hours.
          </p>

          {/* Filter tabs */}
          <div className="flex gap-2 flex-wrap">
            {ORDER_FILTERS.map(([f, label]) => (
              <button key={f} onClick={() => setOrderFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                  orderFilter === f
                    ? "bg-gray-900 text-white border-gray-900"
                    : "bg-white text-gray-500 border-gray-200 hover:border-gray-400"
                }`}>
                {label}
                {f === "all" ? ` (${orders.length})` : ` (${orders.filter(o => normalizeStatus(o.status) === f).length})`}
              </button>
            ))}
            <Button variant="outline" size="sm" onClick={fetchOrders} className="ml-auto">
              Refresh
            </Button>
          </div>

          {loadingOrders ? (
            <div className="flex items-center justify-center h-20">
              <Loader2 size={18} className="animate-spin text-gray-400" />
            </div>
          ) : ordersError ? (
            <div className="text-center py-10 border border-red-200 bg-red-50 rounded-xl text-sm">
              <p className="text-red-700 font-medium">{ordersError}</p>
              <button onClick={fetchOrders} className="mt-2 text-xs underline text-gray-500">Try again</button>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="border-2 border-dashed rounded-xl p-12 text-center">
              <ClipboardList size={32} className="mx-auto text-gray-300 mb-2" />
              <p className="text-sm text-gray-400">
                {orders.length === 0 ? "No orders yet" : "No orders with this status"}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map(order => (
                <OrderCard
                  key={order.id}
                  order={order}
                  currency={config.currency || "₹"}
                  busy={orderBusy === order.id}
                  onAction={handleOrderAction}
                  isNew={isNewOrder(order)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Delete dialogs */}
      <AppAlertDialog
        open={!!categoryToClear}
        title={`Remove the "${categoryToClear}" category?`}
        description={<>Its products move to <strong>Other</strong> and stay on sale. Nothing is deleted.</>}
        confirmText="Remove category"
        cancelText="Cancel"
        onConfirm={confirmClearCategory}
        onCancel={() => setCategoryToClear(null)}
      />
      <AppAlertDialog
        open={deleteProductOpen}
        title="Delete product?"
        description={<><strong>{productToDelete?.name}</strong> will be permanently deleted.</>}
        confirmText="Delete"
        cancelText="Cancel"
        onConfirm={confirmDeleteProduct}
        onCancel={() => { setDeleteProductOpen(false); setProductToDelete(null); }}
      />
    </div>
  );
}