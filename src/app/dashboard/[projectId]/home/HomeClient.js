"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Circle, Copy, Loader2, ArrowRight } from "lucide-react";
import { BUSINESS_TYPES, getBusinessType } from "@/lib/business-types";

function BusinessTypePicker({ project, onPicked, current }) {
  const [saving, setSaving] = useState(null);

  const pick = async (type) => {
    setSaving(type.key);
    try {
      const body = { business_type: type.key };
      // "Other" keeps whatever the merchant already typed as their domain.
      if (type.domain) body.domain = type.domain;
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      onPicked();
    } catch {
      toast.error("Could not save. Try again.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">What kind of business is this?</h1>
        <p className="text-sm text-muted-foreground mt-1">
          We&apos;ll show only what you need and set things up for you. You can change this anytime.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {BUSINESS_TYPES.map((t) => (
          <button
            key={t.key}
            onClick={() => pick(t)}
            disabled={!!saving}
            className={`text-left border rounded-xl p-4 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 transition-colors disabled:opacity-60 ${current === t.key ? "border-indigo-500 ring-2 ring-indigo-100" : ""}`}
          >
            <div className="text-2xl">{t.emoji}</div>
            <p className="text-sm font-medium mt-2">{t.label}</p>
            {t.hint && <p className="text-xs text-muted-foreground mt-0.5">{t.hint}</p>}
            {saving === t.key && <Loader2 size={14} className="animate-spin mt-2 text-indigo-500" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function shareLink(step, project, status) {
  if (typeof window === "undefined") return null;
  const origin = window.location.origin;
  if (step.link === "shop" && status.products > 0) return { label: "Your shop link", url: `${origin}/shop/${project.id}` };
  if (step.link === "booking" && status.services > 0) {
    return { label: "Your booking link", url: `${origin}/book/${status.bookingSlug || project.id}` };
  }
  return null;
}

export default function HomeClient({ project }) {
  const router = useRouter();
  const type = getBusinessType(project);
  const [changing, setChanging] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!type) return;
    fetch(`/api/projects/${project.id}/setup-status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStatus(d || {}))
      .catch(() => setStatus({}));
  }, [project.id, type?.key]);

  if (!type || changing) {
    return (
      <BusinessTypePicker
        project={project}
        current={project.business_type}
        onPicked={() => { setChanging(false); setStatus(null); router.refresh(); }}
      />
    );
  }

  const steps = type.steps;
  const doneCount = status ? steps.filter((s) => (status[s.check] || 0) > 0).length : 0;
  const allDone = status && doneCount === steps.length;

  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy");
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">{allDone ? "You're all set 🎉" : "Get started"}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {type.emoji} {type.label} ·{" "}
            <button onClick={() => setChanging(true)} className="underline hover:text-foreground">Change</button>
          </p>
        </div>
        {status && (
          <div className="text-right shrink-0">
            <p className="text-sm font-medium">{doneCount} of {steps.length} done</p>
            <div className="w-40 h-2 bg-gray-100 rounded-full mt-1.5 overflow-hidden">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
            </div>
          </div>
        )}
      </div>

      {!status ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={14} className="animate-spin" /> Checking your setup...</div>
      ) : (
        <div className="border rounded-xl bg-white divide-y">
          {steps.map((step, i) => {
            const done = (status[step.check] || 0) > 0;
            const link = shareLink(step, project, status);
            return (
              <div key={step.key} className="flex items-start gap-3 px-4 py-4">
                {done
                  ? <CheckCircle2 size={20} className="text-emerald-500 shrink-0 mt-0.5" />
                  : <Circle size={20} className="text-gray-300 shrink-0 mt-0.5" />}
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium ${done ? "text-gray-500" : ""}`}>{i + 1}. {step.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{step.body}</p>
                  {link && (
                    <div className="mt-2 flex items-center gap-2 text-xs">
                      <span className="text-muted-foreground">{link.label}:</span>
                      <code className="bg-gray-50 border rounded px-1.5 py-0.5 truncate max-w-[18rem]">{link.url}</code>
                      <button onClick={() => copy(link.url)} className="text-indigo-600 hover:underline flex items-center gap-1"><Copy size={12} />Copy</button>
                    </div>
                  )}
                </div>
                {step.tab && !done && (
                  <Link href={`/dashboard/${project.id}/${step.tab}`}
                    className="shrink-0 text-xs bg-indigo-600 text-white rounded-lg px-3 py-1.5 hover:bg-indigo-700 flex items-center gap-1">
                    {step.cta} <ArrowRight size={12} />
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
