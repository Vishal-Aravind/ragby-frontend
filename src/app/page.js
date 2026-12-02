import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { MessageCircle, ShoppingBag, CalendarDays, FileText, Megaphone, Users } from "lucide-react";

// Public home page. Google's OAuth verification reviews this page: it must
// be reachable without logging in, describe what the app does, link the
// privacy policy, and show the same app name as the OAuth consent screen
// ("Askzavo"). A login-only splash here failed that review.
export const metadata = {
  title: "Askzavo - WhatsApp orders, bookings and AI chat for small businesses",
  description:
    "Askzavo helps small businesses take orders and appointment bookings on WhatsApp and their website, without marketplace commission.",
};

const FEATURES = [
  {
    icon: ShoppingBag,
    title: "Orders on WhatsApp",
    body: "Share your menu or catalog, let customers build a cart and pay online. No 20–30% marketplace commission.",
  },
  {
    icon: CalendarDays,
    title: "Appointment booking",
    body: "Customers pick a free slot and book in a few taps. Reminders and confirmations go out on WhatsApp.",
  },
  {
    icon: MessageCircle,
    title: "AI assistant",
    body: "Answers customer questions from your own documents, website and price lists - on WhatsApp, Telegram and your website.",
  },
  {
    icon: FileText,
    title: "Event registrations",
    body: "Build a registration page for your event or workshop and collect sign-ups, including paid ones.",
  },
  {
    icon: Megaphone,
    title: "Campaigns",
    body: "Send approved WhatsApp template messages to your customers, scheduled or recurring.",
  },
  {
    icon: Users,
    title: "Leads and team inbox",
    body: "Every conversation and contact in one place, with your team able to take over from the bot.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-gray-900">
      <header className="border-b">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <Image src="/logo.png" alt="Askzavo logo" width={32} height={32} />
            <span className="text-lg font-semibold">Askzavo</span>
          </Link>
          <nav className="flex items-center gap-2 sm:gap-3">
            <Link href="/pricing" className="hidden sm:inline text-sm text-gray-600 hover:text-gray-900 px-2">
              Pricing
            </Link>
            <Link href="/login">
              <Button variant="ghost" size="sm">Login</Button>
            </Link>
            <Link href="/signup">
              <Button size="sm">Sign up</Button>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="max-w-4xl mx-auto px-4 sm:px-6 pt-16 pb-12 text-center">
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight">Askzavo</h1>
          <p className="mt-4 text-xl sm:text-2xl text-gray-700">
            Take orders and bookings on WhatsApp - without the commission
          </p>
          <p className="mt-4 text-gray-600 max-w-2xl mx-auto">
            Askzavo is a business-automation platform for small businesses - restaurants, salons,
            clinics, shops and service providers. Your customers order, book and get answers on
            WhatsApp and your website, and you manage everything from one dashboard.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/signup">
              <Button size="lg">Get started free</Button>
            </Link>
            <Link href="/login">
              <Button size="lg" variant="outline">Login</Button>
            </Link>
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-16">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-xl border p-6">
                <Icon className="h-6 w-6 text-blue-600" />
                <h2 className="mt-3 font-semibold">{title}</h2>
                <p className="mt-2 text-sm text-gray-600">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-gray-50 border-y">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
            <h2 className="text-2xl font-semibold">How Askzavo uses Google Calendar</h2>
            <p className="mt-3 text-gray-700">
              Connecting Google Calendar is optional. When a business connects it, Askzavo only:
            </p>
            <ul className="mt-3 list-disc pl-6 space-y-1 text-gray-700">
              <li>reads busy and free times on the calendar the business chooses, so customers are never offered a slot that is already taken;</li>
              <li>adds each confirmed booking as an event on that calendar;</li>
              <li>removes that same event if the booking is cancelled or rescheduled.</li>
            </ul>
            <p className="mt-3 text-gray-700">
              Askzavo does not read the contents of other events, does not share calendar data with
              anyone, and does not change events it did not create. The business can disconnect
              Google Calendar at any time from its dashboard. See our{" "}
              <Link href="/privacy" className="text-blue-600 underline">Privacy Policy</Link> for details.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between text-sm text-gray-600">
          <p>© {new Date().getFullYear()} Askzavo</p>
          <nav className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/privacy" className="hover:text-gray-900">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-gray-900">Terms of Service</Link>
            <Link href="/pricing" className="hover:text-gray-900">Pricing</Link>
            <a href="mailto:support@askzavo.com" className="hover:text-gray-900">support@askzavo.com</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
