"use client";

import { useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Home, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hasProjectTabAccess } from "@/lib/project-access";
import { getBusinessType } from "@/lib/business-types";
import { TAB_CONFIG } from "./tabs-config";
import { useNewOrderCount } from "@/lib/newOrders";

// Fixed-size + always-rendered (opacity toggle only) so it never shifts the
// label next to it — Next's own guidance for useLinkStatus, since a
// pop-in/pop-out element here would nudge the tab label sideways on click.
function PendingDot() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`pending-dot ${pending ? "is-pending" : ""}`} />;
}

// Shown for every business type: you can't run anything without a channel.
const ALWAYS_MAIN = ["integrations"];

export default function TabNav({ project }) {
  const pathname = usePathname();
  // Red count on Shop for orders that arrived since Shop > Orders was last opened.
  const newOrders = useNewOrderCount(project.id, hasProjectTabAccess(project, "shop"));

  const visible = TAB_CONFIG.filter((tab) => hasProjectTabAccess(project, tab.key));
  const mainKeys = getBusinessType(project)?.mainTabs;
  const isActive = (segment) => {
    const href = `/dashboard/${project.id}/${segment}`;
    return pathname === href || pathname.startsWith(href + "/");
  };

  let main = visible;
  let more = [];
  if (mainKeys) {
    const wanted = new Set([...ALWAYS_MAIN, ...mainKeys]);
    // Main tabs follow the business type's order, so the first thing in the
    // sidebar is the thing that business uses most.
    main = [...ALWAYS_MAIN, ...mainKeys]
      .map((k) => visible.find((t) => t.key === k))
      .filter(Boolean);
    more = visible.filter((t) => !wanted.has(t.key));
  }
  // An agent granted only "More" tabs would otherwise see a collapsed list.
  if (main.length === 0) { main = more; more = []; }

  const [moreOpen, setMoreOpen] = useState(() => more.some((t) => isActive(t.segment)));

  const renderTab = (tab) => {
    const href = `/dashboard/${project.id}/${tab.segment}`;
    const Icon = tab.icon;
    return (
      <Button
        key={tab.key}
        asChild
        variant={isActive(tab.segment) ? "default" : "ghost"}
        size="sm"
        className="flex items-center gap-2 justify-start w-full"
      >
        <Link href={href} data-tour={tab.tourId ? `tab-${tab.tourId}` : undefined}>
          <Icon size={13} />
          {tab.label}
          <PendingDot />
          {tab.key === "shop" && newOrders > 0 && (
            <span className="ml-auto min-w-[18px] rounded-full bg-red-500 px-1.5 text-center text-[10px] font-semibold leading-[18px] text-white"
              title={`${newOrders} new order${newOrders === 1 ? "" : "s"}`}>
              {newOrders > 99 ? "99+" : newOrders}
            </span>
          )}
        </Link>
      </Button>
    );
  };

  return (
    <div className="flex flex-col gap-1 border-r pr-3">
      {hasProjectTabAccess(project, "home") && renderTab({ key: "home", segment: "home", label: "Home", icon: Home })}
      {main.map(renderTab)}
      {more.length > 0 && (
        <>
          <button
            onClick={() => setMoreOpen((o) => !o)}
            className="flex items-center gap-2 px-3 py-1.5 mt-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {moreOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            More
          </button>
          {moreOpen && more.map(renderTab)}
        </>
      )}
    </div>
  );
}
