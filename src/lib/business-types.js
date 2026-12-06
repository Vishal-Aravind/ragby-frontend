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
const PLAN = { key: "plan", title: "Create a reminder plan", body: "E.g. \"Monthly membership\" or \"RO service every 3 months\". Customers get WhatsApp reminders and renew or book in one tap.", tab: "reminders", cta: "Create plan", check: "plans" };
const EVENT = { key: "event", title: "Create your first event", body: "A registration page with payment, shared on WhatsApp.", tab: "events", cta: "Create event", check: "events", link: "events" };
const WEBINAR = { ...EVENT, key: "webinar", title: "Create a webinar or workshop", body: "A registration page with payment. Attendees get WhatsApp confirmations." };
const BATCH = { ...EVENT, key: "batch", title: "Create a batch or workshop", body: "A registration page for a new batch, demo class or workshop." };

export const BUSINESS_TYPES = [
  { key: "restaurant", emoji: "🍽️", label: "Restaurant / Cloud kitchen", domain: "Restaurant / Cloud kitchen",
    mainTabs: ["shop", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, MENU, FLOW, INFO, TEST] },
  { key: "clinic_salon", emoji: "💇", label: "Clinic / Salon", domain: "Clinic / Salon",
    mainTabs: ["appointments", "reminders", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, SERVICES, FLOW, INFO, TEST] },
  { key: "service_repair", emoji: "🔧", label: "Service / Repair", hint: "RO, AC, pest control", domain: "Home service and repair (RO, AC, pest control)",
    mainTabs: ["reminders", "appointments", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, PLAN, SERVICES, FLOW, TEST] },
  { key: "retail", emoji: "🛍️", label: "Retail shop", domain: "Retail shop",
    mainTabs: ["shop", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, PRODUCTS, FLOW, INFO, TEST] },
  { key: "tuition", emoji: "📚", label: "Tuition / Coaching", domain: "Tuition and coaching classes",
    mainTabs: ["appointments", "events", "reminders", "leads", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, { ...SERVICES, title: "Add demo classes and timings" }, BATCH, FLOW, TEST] },
  { key: "events_company", emoji: "🎉", label: "Event management", domain: "Event management company",
    mainTabs: ["events", "appointments", "leads", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, EVENT, FLOW, INFO, TEST] },
  { key: "consultant", emoji: "💻", label: "Online consultant / Webinars", hint: "Consultations, coaching calls, webinars", domain: "Online consultations and webinars",
    mainTabs: ["appointments", "events", "leads", "conversations", "flows", "campaigns", "documents"], steps: [CONNECT, { ...SERVICES, title: "Add consultation types and hours" }, WEBINAR, FLOW, TEST] },
  { key: "other", emoji: "✨", label: "Other", domain: null,
    mainTabs: null, steps: [CONNECT, INFO, FLOW, TEST] },
];

export const BUSINESS_TYPE_BY_KEY = Object.fromEntries(BUSINESS_TYPES.map((t) => [t.key, t]));

export function getBusinessType(project) {
  return BUSINESS_TYPE_BY_KEY[project?.business_type] || null;
}

// Starter WhatsApp flow per type: welcome text ({name} = business name) and
// the first menu button. The other two buttons are always "Ask a question"
// (AI) and "Talk to us" (human). Nothing here needs merchant details filled
// in, so a flow activated unedited never sends a placeholder to customers.
// Button labels must stay within WhatsApp's 20 characters.
const SHOP_ACTION = (label) => ({ label, type: "message_shop",
  content: { body: "Here's our menu 🛒 Pick your items, choose delivery or pickup and pay - all in a few taps.", button_text: "View Menu", catalog_id: "" } });
const BOOK_ACTION = (label, body) => ({ label, type: "message_booking", content: { body, button_text: "Book Now" } });

const STARTERS = {
  restaurant: { welcome: "👋 Welcome to {name}! Hungry? Order your favourites in a few taps 🍛", action: SHOP_ACTION("🍽️ Menu") },
  retail: { welcome: "👋 Welcome to {name}! Browse our products and order right here on WhatsApp 🛍️", action: SHOP_ACTION("🛍️ Shop now") },
  clinic_salon: { welcome: "👋 Welcome to {name}! Book your visit in under a minute 📅",
    action: BOOK_ACTION("📅 Book appointment", "Pick a date and time that suits you 📅 You'll get a confirmation and a reminder on WhatsApp.") },
  service_repair: { welcome: "👋 Hi! Welcome to {name}. Need a service or repair? 🔧",
    action: BOOK_ACTION("🔧 Book a visit", "Pick a date and time for our technician's visit 🔧 You'll get a confirmation on WhatsApp.") },
  tuition: { welcome: "👋 Welcome to {name}! Want to join a class or try a free demo? 📚",
    action: BOOK_ACTION("📚 Book demo class", "Pick a time for your demo class 📚 You'll get a confirmation on WhatsApp.") },
  consultant: { welcome: "👋 Hi! Welcome to {name}. Book a consultation in a few taps 💻",
    action: BOOK_ACTION("📅 Book a call", "Pick a time for your consultation 📅 You'll get the details on WhatsApp.") },
  events_company: { welcome: "👋 Welcome to {name}! Check out our upcoming events 🎉",
    action: { label: "🎟️ Events", type: "message_event", content: { body: "", event_id: "", button_text: "Register Now", banner_url: "", contact_phone: "" } } },
  other: { welcome: "👋 Welcome to {name}! How can we help you today?", action: null },
};

export function starterFlowFor(project) {
  const type = getBusinessType(project);
  const preset = STARTERS[type?.key] || STARTERS.other;
  const name = (project?.name || "").trim() || "us";
  return { welcome: preset.welcome.replace("{name}", name), action: preset.action };
}
