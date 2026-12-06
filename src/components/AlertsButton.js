"use client";

// "Turn on alerts" for this phone/computer: new orders, bookings and chats
// needing a reply arrive as notifications (see public/sw.js, backend push.py).
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell, BellOff, Loader2 } from "lucide-react";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function supportState() {
  if (typeof window === "undefined") return "loading";
  if (!VAPID_PUBLIC_KEY) return "off";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const installed = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  // iPhone only allows alerts for apps added to the Home Screen.
  if (ios && !installed) return "ios-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "ok";
}

export default function AlertsButton({ projectId }) {
  const [support, setSupport] = useState("loading");
  const [subscription, setSubscription] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const s = supportState();
    setSupport(s);
    if (s !== "ok") return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then(setSubscription)
      .catch(() => {});
  }, []);

  if (support === "loading" || support === "off" || support === "unsupported") return null;

  if (support === "ios-install") {
    return (
      <button
        onClick={() => toast("To get alerts on iPhone: tap Share → Add to Home Screen, then open Zavo from the icon and turn on alerts.", { duration: 8000 })}
        className="flex items-center gap-1.5 text-xs border rounded-lg px-2.5 py-1.5 text-muted-foreground hover:bg-gray-50"
      >
        <Bell size={13} /> Alerts
      </button>
    );
  }

  const turnOn = async () => {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.error("Alerts are blocked. Allow notifications for askzavo.com in your browser settings.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, subscription: sub.toJSON() }),
      });
      if (!res.ok) throw new Error();
      setSubscription(sub);
      toast.success("Alerts on. You'll get new orders, bookings and chats needing a reply on this device.");
    } catch {
      toast.error("Could not turn on alerts. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
      await subscription.unsubscribe();
      setSubscription(null);
      toast.success("Alerts off on this device.");
    } catch {
      toast.error("Could not turn off alerts.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={subscription ? turnOff : turnOn}
      disabled={busy}
      title={subscription ? "Alerts are on for this device. Tap to turn off." : "Get new orders, bookings and chats needing a reply as phone alerts"}
      className={`flex items-center gap-1.5 text-xs border rounded-lg px-2.5 py-1.5 disabled:opacity-60 ${subscription ? "text-emerald-700 border-emerald-200 bg-emerald-50" : "text-indigo-700 border-indigo-200 bg-indigo-50 hover:bg-indigo-100"}`}
    >
      {busy ? <Loader2 size={13} className="animate-spin" /> : subscription ? <Bell size={13} /> : <BellOff size={13} />}
      {subscription ? "Alerts on" : "Turn on alerts"}
    </button>
  );
}
