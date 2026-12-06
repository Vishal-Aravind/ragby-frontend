"use client";

import { useEffect, useMemo, useState } from "react";
import { Joyride, STATUS } from "react-joyride";
import { Button } from "@/components/ui/button";
import { hasProjectTabAccess } from "@/lib/project-access";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import TabNav from "./TabNav";
import AlertsButton from "@/components/AlertsButton";
import { useRouter, usePathname } from "next/navigation";
import { BUSINESS_TYPES, BUSINESS_TYPE_BY_KEY, getBusinessType } from "@/lib/business-types";
import {
  FileText, Plug, GitBranch, ShoppingBag, Inbox, BarChart2, PartyPopper,
  Sparkles, X, ArrowRight, Pencil, Camera, Menu,
} from "lucide-react";

// Same bounds as the create-project form (src/app/dashboard/new/page.js) —
// this is the only other place a logo file ever reaches the browser, and an
// unbounded upload here could fill storage or crash the tab on a huge image
// exactly the same way that route's missing checks would have.
const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

// Guided tour copy — kept short and benefit-oriented on purpose (covers the
// tabs needed to get a bot live, not every tab) rather than a step per tab.
// Praised onboarding tours (Linear, Notion) teach a handful of high-value
// things at high attention; touring all 13 tabs on first login reads as
// "features dumped on users," which the research consistently flags as the
// difference between a tour people finish and one they skip.
const TOUR_STEPS = [
  {
    target: "body",
    placement: "center",
    icon: Sparkles,
    title: "Welcome to Zavo",
    content: "Let's take a 60-second look around your dashboard.",
    access: null,
  },
  {
    target: '[data-tour="tab-documents"]',
    tourId: "documents",
    icon: FileText,
    title: "Documents",
    content: "This is where your bot learns - connect a website, PDF, spreadsheet, or your Shopify catalog.",
    access: "documents",
  },
  {
    target: '[data-tour="tab-integrations"]',
    tourId: "integrations",
    icon: Plug,
    title: "Integrations",
    content: "Go live by connecting WhatsApp, Telegram, or Shopify here.",
    access: "integrations",
  },
  {
    target: '[data-tour="tab-flows"]',
    tourId: "flows",
    icon: GitBranch,
    title: "Flows",
    content: "Build automated conversation flows - no code needed. Inside a flow, pick a node type from the panel on the right to add it, and click any node on the canvas to edit its settings.",
    access: "flows",
  },
  {
    target: '[data-tour="tab-shop"]',
    tourId: "shop",
    icon: ShoppingBag,
    title: "Shop",
    content: "Sell products and take orders directly inside chat.",
    access: "shop",
  },
  {
    target: '[data-tour="tab-conversations"]',
    tourId: "conversations",
    icon: Inbox,
    title: "Conversations",
    content: "Every real customer conversation lands here - reply anytime.",
    access: null,
  },
  {
    target: '[data-tour="tab-analytics"]',
    tourId: "analytics",
    icon: BarChart2,
    title: "Analytics",
    content: "Track usage and see what your bot couldn't answer.",
    access: "analytics",
  },
  {
    target: "body",
    placement: "center",
    icon: PartyPopper,
    title: "That's the tour!",
    content: "Click Tour anytime to see it again.",
    access: null,
  },
];

// Custom tooltip — react-joyride's default card is plain (system font,
// square corners, generic buttons). This reuses the app's own Button
// component and icon set so the tour reads as part of Zavo's own design
// system rather than a bolted-on library widget.
function TourTooltip({ index, size, step, isLastStep, backProps, closeProps, primaryProps, skipProps }) {
  const Icon = step.icon || Sparkles;
  return (
    <div className="w-[340px] rounded-2xl border bg-white p-5 shadow-2xl shadow-black/10">
      <div className="flex items-start justify-between">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-neutral-800 to-neutral-950 text-white">
          <Icon size={17} />
        </div>
        <button
          {...closeProps}
          className="rounded-md p-1 text-muted-foreground/60 transition-colors hover:bg-neutral-100 hover:text-foreground"
        >
          <X size={15} />
        </button>
      </div>

      <h3 className="mt-3 text-[15px] font-semibold text-foreground">{step.title}</h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{step.content}</p>

      <div className="mt-4 flex items-center justify-between">
        <div className="flex gap-1">
          {Array.from({ length: size }).map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all ${
                i === index ? "w-4 bg-neutral-900" : "w-1.5 bg-neutral-200"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-3">
          {index > 0 && (
            <button {...backProps} className="text-[13px] font-medium text-muted-foreground hover:text-foreground">
              Back
            </button>
          )}
          {!isLastStep && (
            <button {...skipProps} className="text-[13px] font-medium text-muted-foreground/70 hover:text-foreground">
              Skip
            </button>
          )}
          <Button {...primaryProps} size="sm" className="gap-1.5">
            {isLastStep ? "Done" : "Next"}
            {!isLastStep && <ArrowRight size={13} />}
          </Button>
        </div>
      </div>
    </div>
  );
}

const TOUR_STYLES = {
  options: {
    overlayColor: "rgba(15, 15, 15, 0.55)",
    zIndex: 10000,
  },
  overlay: {
    backdropFilter: "blur(1.5px)",
  },
};

export default function DashboardShell({ project, children }) {
  // --------------------------------------------------
  // GUIDED TOUR
  // --------------------------------------------------
  // Steps are filtered by hasProjectTabAccess so an agent with only
  // Conversations+Leads gets a short tour, not one pointing at tabs they
  // can't see. All targets are on TabNav's own buttons, never on tab
  // content, so this stays correct across route navigations.
  const tourSteps = useMemo(
    () => {
      // Tabs folded under "More" have no button to point at.
      const main = getBusinessType(project)?.mainTabs;
      return TOUR_STEPS.filter((s) => !s.access || hasProjectTabAccess(project, s.access))
        .filter((s) => !main || !s.access || s.access === "integrations" || main.includes(s.access));
    },
    [project]
  );
  const [runTour, setRunTour] = useState(false);
  // Remounts <Joyride> on replay (see restartTour) so its internal step
  // cursor resets cleanly — deliberately NOT passing a controlled
  // `stepIndex` prop alongside `continuous`. That combination is a known
  // react-joyride footgun: manually advancing stepIndex from the callback
  // can double-advance or desync from Joyride's own internal state,
  // leaving the dark overlay stuck on screen with no tooltip and blocking
  // all further clicks (reproduced this exact failure while testing).
  const [tourKey, setTourKey] = useState(0);
  // Which tab is currently spotlighted, if any — used below to lift that
  // one tab above Joyride's blurred overlay. react-joyride's overlay div
  // covers the full page and applies backdrop-filter to itself; the
  // spotlight "hole" only cuts a transparent gap in the dark tint's SVG
  // fill, which doesn't stop the blur (a CSS filter on the overlay div)
  // from still sampling whatever's behind it, including the "revealed"
  // area. Raising the actual target element's z-index above the overlay's
  // is what makes it paint crisp — the blur simply can't affect something
  // rendered on top of it.
  const [activeTourTargetId, setActiveTourTargetId] = useState(null);
  const tourSeenKey = `zavo_tour_seen_${project.id}_${project.myRole || "owner"}`;

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.localStorage.getItem(tourSeenKey)) return;
    // On a phone the tabs are inside the closed menu drawer, so the tour has
    // nothing to point at. It still runs on their first desktop visit.
    if (window.matchMedia("(max-width: 767px)").matches) return;
    // Short delay so the tab panel has actually rendered before the first
    // spotlight target is measured — an instant tour on mount can spotlight
    // the wrong position if layout hasn't settled yet.
    const timer = setTimeout(() => setRunTour(true), 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourSeenKey]);

  const handleTourCallback = (data) => {
    const { status, step } = data;
    setActiveTourTargetId(step?.tourId || null);
    if (status === STATUS.FINISHED || status === STATUS.SKIPPED) {
      setRunTour(false);
      setActiveTourTargetId(null);
      window.localStorage.setItem(tourSeenKey, "1");
    }
  };

  const restartTour = () => {
    setTourKey((k) => k + 1);
    setRunTour(true);
  };

  const isOwnerOrAdmin = (project.myRole || "owner") === "owner" || (project.myRole || "owner") === "admin";

  // --------------------------------------------------
  // BUSINESS TYPE — auto-saves on change. Sets the AI's domain too; for
  // "Other" the merchant types what the business is instead.
  // --------------------------------------------------
  const router = useRouter();
  const [businessType, setBusinessType] = useState(project.business_type || "");
  const [domain, setDomain] = useState(project.domain || "");
  const [savingDomain, setSavingDomain] = useState(false);
  const [domainSaved, setDomainSaved] = useState(false);
  const knownDomains = BUSINESS_TYPES.map((t) => t.domain).filter(Boolean);
  const [customDomain, setCustomDomain] = useState(knownDomains.includes(domain) ? "" : domain);
  const pickingCustom = businessType === "other";

  const patchProject = async (body) => {
    setSavingDomain(true);
    setDomainSaved(false);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      setDomainSaved(true);
      setTimeout(() => setDomainSaved(false), 2000);
      return true;
    } catch {
      toast.error("Could not save. Try again.");
      return false;
    } finally {
      setSavingDomain(false);
    }
  };

  const saveBusinessType = async (key) => {
    const type = BUSINESS_TYPE_BY_KEY[key];
    if (!type) return;
    const body = { business_type: key };
    if (type.domain) body.domain = type.domain;
    if (await patchProject(body)) {
      setBusinessType(key);
      if (type.domain) setDomain(type.domain);
      // The sidebar and the Home checklist both depend on the type.
      router.refresh();
    }
  };

  const handleCustomDomainSave = async () => {
    const trimmed = customDomain.trim();
    if (!trimmed || trimmed === domain) return;
    if (await patchProject({ domain: trimmed })) setDomain(trimmed);
  };

  // --------------------------------------------------
  // PROJECT NAME — auto-created with a default (see dashboard/page.js),
  // renamable here. Shows up on the public chat widget, so it's a real
  // field, not just an internal label.
  // --------------------------------------------------
  const [projectName, setProjectName] = useState(project.name || "");
  const [editingName, setEditingName] = useState(false);
  const [savingName, setSavingName] = useState(false);

  const handleNameSave = async () => {
    const trimmed = projectName.trim();
    if (!trimmed || trimmed === project.name) {
      setProjectName(project.name || "");
      setEditingName(false);
      return;
    }
    setSavingName(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (!res.ok) {
        // The save failed, so the displayed name (below, rendered from
        // this same state) must not keep showing text the server never
        // actually stored.
        toast.error("Could not rename the project.");
        setProjectName(project.name || "");
        return;
      }
      setProjectName(trimmed);
    } finally {
      setSavingName(false);
      setEditingName(false);
    }
  };

  // --------------------------------------------------
  // LOGO — the create-project form is a one-time chance to set this; there
  // was no way to add, change, or remove it afterward. Shows up on the
  // public chat widget, same as the name, so it's worth fixing.
  // --------------------------------------------------
  const [logoUrl, setLogoUrl] = useState(project.logo_url || null);
  const [savingLogo, setSavingLogo] = useState(false);

  const handleLogoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file later
    if (!file) return;

    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
      toast.error("Logo must be a PNG, JPEG, WEBP, or GIF image.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error("Logo must be 5MB or smaller.");
      return;
    }

    setSavingLogo(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const ext = file.name.split(".").pop();
      const path = `logos/${user.id}_${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("logos")
        .upload(path, file, { upsert: true });
      if (uploadError) {
        toast.error("Logo upload failed: " + uploadError.message);
        return;
      }

      const { data: urlData } = supabase.storage.from("logos").getPublicUrl(path);

      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logo_url: urlData.publicUrl }),
      });
      if (!res.ok) {
        toast.error("Could not save the new logo.");
        return;
      }
      setLogoUrl(urlData.publicUrl);
      toast.success("Logo updated.");
    } finally {
      setSavingLogo(false);
    }
  };

  const handleLogoRemove = async () => {
    setSavingLogo(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logo_url: null }),
      });
      if (!res.ok) {
        toast.error("Could not remove the logo.");
        return;
      }
      setLogoUrl(null);
    } finally {
      setSavingLogo(false);
    }
  };

  // Closes the phone menu after a tab is picked.
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  // Makes the dashboard installable as a phone app (see public/sw.js).
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  const navBody = (
    <>
      {/* Business type — auto-saves on change. Settings, owner/admin only. */}
      {isOwnerOrAdmin && (
        <div className="space-y-1">
          <select
            value={businessType}
            onChange={(e) => saveBusinessType(e.target.value)}
            disabled={savingDomain}
            className="w-full border rounded-lg px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-200 text-gray-700 disabled:opacity-60 cursor-pointer"
          >
            {!businessType && <option value="">Pick your business type</option>}
            {BUSINESS_TYPES.map((t) => (
              <option key={t.key} value={t.key}>{t.emoji} {t.label}</option>
            ))}
          </select>
          {pickingCustom && (
            <input
              type="text"
              placeholder="What is your business? e.g. Real estate"
              value={customDomain}
              disabled={savingDomain}
              onChange={(e) => setCustomDomain(e.target.value)}
              onBlur={handleCustomDomainSave}
              onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
              className="w-full border rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:opacity-60"
            />
          )}
          {savingDomain && <span className="text-xs text-muted-foreground">Saving...</span>}
          {domainSaved && <span className="text-xs text-emerald-600 font-medium">✓ Saved</span>}
        </div>
      )}

      <TabNav project={project} />
    </>
  );

  return (
    <div className="space-y-6">
      <Joyride
        key={tourKey}
        steps={tourSteps}
        run={runTour}
        continuous
        showProgress
        showSkipButton
        disableScrolling={false}
        onEvent={handleTourCallback}
        tooltipComponent={TourTooltip}
        styles={TOUR_STYLES}
      />
      {activeTourTargetId && (
        <style>{`[data-tour="tab-${activeTourTargetId}"]{position:relative;z-index:100000;}`}</style>
      )}

      {/* Project header */}
      <div className="flex items-center gap-3">
        {isOwnerOrAdmin ? (
          <label
            className={`group relative h-10 w-10 shrink-0 flex items-center justify-center rounded-lg border p-0.5 ${savingLogo ? "opacity-60" : "cursor-pointer"}`}
            title={logoUrl ? "Change logo" : "Add a logo"}
          >
            {logoUrl ? (
              <img src={logoUrl} alt={project.name} className="h-full w-full object-contain" />
            ) : (
              <Camera size={16} className="text-muted-foreground/50" />
            )}
            <span className="absolute inset-0 hidden items-center justify-center rounded-lg bg-black/40 group-hover:flex">
              <Camera size={14} className="text-white" />
            </span>
            <input
              type="file"
              accept={ALLOWED_LOGO_TYPES.join(",")}
              className="hidden"
              disabled={savingLogo}
              onChange={handleLogoChange}
            />
          </label>
        ) : (
          logoUrl && (
            <img
              src={logoUrl}
              alt={project.name}
              className="h-10 w-10 object-contain rounded-lg border p-0.5"
            />
          )
        )}
        {isOwnerOrAdmin && logoUrl && !savingLogo && (
          <button
            onClick={handleLogoRemove}
            className="text-xs text-muted-foreground/60 hover:text-red-500 transition-colors -ml-1"
            title="Remove logo"
          >
            <X size={13} />
          </button>
        )}
        {editingName ? (
          <input
            autoFocus
            value={projectName}
            disabled={savingName}
            maxLength={100}
            onChange={(e) => setProjectName(e.target.value)}
            onBlur={handleNameSave}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.target.blur();
              if (e.key === "Escape") { setProjectName(project.name || ""); setEditingName(false); }
            }}
            className="text-2xl font-semibold border-b border-dashed outline-none bg-transparent disabled:opacity-60"
          />
        ) : (
          <h1
            className={`text-2xl font-semibold ${isOwnerOrAdmin ? "flex items-center gap-2 group cursor-pointer" : ""}`}
            onClick={() => isOwnerOrAdmin && setEditingName(true)}
          >
            {projectName}
            {isOwnerOrAdmin && (
              <Pencil size={14} className="text-muted-foreground/40 group-hover:text-muted-foreground transition-colors" />
            )}
          </h1>
        )}
        <Button variant="ghost" size="sm" className="hidden md:inline-flex gap-1.5 text-muted-foreground" onClick={restartTour}>
          <Sparkles size={13} />Tour
        </Button>
        <div className="ml-auto">
          <AlertsButton projectId={project.id} />
        </div>
      </div>

      {/* ── Phone: the sidebar opens as a drawer ── */}
      <div className="md:hidden">
        <button onClick={() => setMenuOpen(true)} className="flex items-center gap-2 border rounded-lg px-3 py-2 text-sm bg-white">
          <Menu size={16} /> Menu
        </button>
      </div>
      {menuOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-72 max-w-[85%] bg-white p-4 overflow-y-auto space-y-4 shadow-xl">
            <div className="flex justify-end">
              <button onClick={() => setMenuOpen(false)} className="p-1 text-muted-foreground" aria-label="Close menu"><X size={18} /></button>
            </div>
            {navBody}
          </div>
        </div>
      )}

      <div className="flex gap-6 items-start">
        {/* ── Vertical tab sidebar (desktop) ── */}
        <nav className="hidden md:block w-56 shrink-0 space-y-4">{navBody}</nav>

        {/* ── Tab content ── */}
        <div className="flex-1 min-w-0">{children}</div>
      </div>
    </div>
  );
}
