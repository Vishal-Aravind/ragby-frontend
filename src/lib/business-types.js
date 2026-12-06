// One entry per business type. `mainTabs` are shown in the sidebar; every
// other tab moves under "More" (nothing is ever hidden for good). `domain`
// is what the AI is told the business is. `steps` are the Home checklist,
// in order; each `check` names a count from /api/projects/[id]/setup-status.
// Keys must match the projects_business_type_check constraint.

const CONNECT = { key: "whatsapp", title: "Connect WhatsApp", body: "Link your business number so customers can message you.", tab: "integrations", cta: "Connect", check: "whatsapp" };
const INFO = { key: "info", title: "Add your business info", body: "Upload a price list, FAQ or website so the AI can answer questions.", tab: "documents", cta: "Add info", check: "knowledge" };
const FLOW = { key: "flow", title: "Set up your welcome message", body: "Create a WhatsApp flow - it comes ready-made for your business, just edit and turn it on.", tab: "flows", cta: "Create flow", check: "activeFlow" };
const TEST = { key: "test", title: "Send a test message", body: "From another phone, send \"hi\" to your WhatsApp business number.", check: "chats" };

const MENU = { key: "menu", title: "Add your menu", body: "Add items with prices and photos. Customers order and pay from WhatsApp.", tab: "shop", cta: "Add items", check: "products", link: "shop" };
const PRODUCTS = { ...MENU, title: "Add your products" };
const SERVICES = { key: "services", title: "Add your services and hours", body: "Customers pick a time on your booking page. It syncs with Google Calendar.", tab: "appointments", cta: "Add services", check: "services", link: "booking" };
const PLAN = { key: "plan", title: "Create a reminder plan", body: "E.g. \"RO service every 3 months\". Customers get WhatsApp reminders and book or renew in one tap.", tab: "reminders", cta: "Create plan", check: "plans" };
const EVENT = { key: "event", title: "Create your first event", body: "A registration page with payment, shared on WhatsApp.", tab: "events", cta: "Create event", check: "events", link: "events" };
const WEBINAR = { ...EVENT, key: "webinar", title: "Create a webinar or workshop", body: "A registration page with payment. Attendees get WhatsApp confirmations." };
const BATCH = { ...EVENT, key: "batch", title: "Create a batch or workshop", body: "A registration page for a new batch, demo class or workshop." };

export const BUSINESS_TYPES = [
  { key: "restaurant", emoji: "🍽️", label: "Restaurant / Cloud kitchen", domain: "Restaurant / Cloud kitchen",
    mainTabs: ["shop", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, MENU, FLOW, INFO, TEST], starter: "shop" },
  { key: "clinic_salon", emoji: "💇", label: "Clinic / Salon", domain: "Clinic / Salon",
    mainTabs: ["appointments", "reminders", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, SERVICES, FLOW, INFO, TEST], starter: "booking" },
  { key: "service_repair", emoji: "🔧", label: "Service / Repair", hint: "RO, AC, pest control", domain: "Home service and repair (RO, AC, pest control)",
    mainTabs: ["reminders", "appointments", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, PLAN, SERVICES, FLOW, TEST], starter: "booking" },
  { key: "retail", emoji: "🛍️", label: "Retail shop", domain: "Retail shop",
    mainTabs: ["shop", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, PRODUCTS, FLOW, INFO, TEST], starter: "shop" },
  { key: "tuition", emoji: "📚", label: "Tuition / Coaching", domain: "Tuition and coaching classes",
    mainTabs: ["appointments", "events", "reminders", "leads", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, { ...SERVICES, title: "Add demo classes and timings" }, BATCH, FLOW, TEST], starter: "booking" },
  { key: "events_company", emoji: "🎉", label: "Event management", domain: "Event management company",
    mainTabs: ["events", "appointments", "leads", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, EVENT, FLOW, INFO, TEST], starter: "event" },
  { key: "consultant", emoji: "💻", label: "Online consultant / Webinars", hint: "Consultations, coaching calls, webinars", domain: "Online consultations and webinars",
    mainTabs: ["appointments", "events", "leads", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, { ...SERVICES, title: "Add consultation types and hours" }, WEBINAR, FLOW, TEST], starter: "booking" },
  { key: "other", emoji: "✨", label: "Other", domain: null,
    mainTabs: null, steps: [CONNECT, INFO, FLOW, TEST], starter: null },
];

export const BUSINESS_TYPE_BY_KEY = Object.fromEntries(BUSINESS_TYPES.map((t) => [t.key, t]));

export function getBusinessType(project) {
  return BUSINESS_TYPE_BY_KEY[project?.business_type] || null;
}
