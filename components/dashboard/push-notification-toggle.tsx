"use client";

import { useState, useEffect, useCallback } from "react";
import { Bell, BellRing, CheckCircle2, ShieldAlert, RefreshCw, HelpCircle } from "lucide-react";

export default function PushNotificationToggle() {
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [supported, setSupported] = useState(true);
  const [showDeniedHelp, setShowDeniedHelp] = useState(false);
  const [checking, setChecking] = useState(false);

  const syncPermission = useCallback(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      const current = Notification.permission;
      setPermission(current);
      if (current !== "denied") {
        setShowDeniedHelp(false);
      }
      return current;
    }
    setSupported(false);
    return null;
  }, []);

  useEffect(() => {
    const initial = syncPermission();
    if (initial === null) return;

    let permStatus: PermissionStatus | null = null;
    if ("permissions" in navigator && navigator.permissions.query) {
      navigator.permissions
        .query({ name: "notifications" as PermissionName })
        .then((status) => {
          permStatus = status;
          status.onchange = () => {
            syncPermission();
          };
        })
        .catch(() => {
          // Some browsers (e.g. Safari/iOS) do not support querying "notifications"
        });
    }

    const handleVisibilityOrFocus = () => {
      syncPermission();
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      if (permStatus) permStatus.onchange = null;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [syncPermission]);

  const sendWelcomeNotification = async () => {
    const title = "Synapse Notifications Enabled";
    const options: NotificationOptions = {
      body: "You will receive alerts for study goal targets, streak reminders, and deck review schedules.",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
    };

    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.showNotification(title, options);
          return;
        }
      }
      new Notification(title, options);
    } catch (err) {
      console.error("Error showing test notification:", err);
    }
  };

  const requestNotificationPermission = async () => {
    if (!supported) return;

    // Browsers silently ignore Notification.requestPermission() once denied;
    // still try in case the user reset permissions externally, then show instructions if still denied.
    try {
      const status = await Notification.requestPermission();
      setPermission(status);

      if (status === "granted") {
        setShowDeniedHelp(false);
        await sendWelcomeNotification();
      } else if (status === "denied") {
        setShowDeniedHelp((prev) => !prev || true);
      }
    } catch (err) {
      console.error("Error requesting notification permission:", err);
      if (Notification.permission === "denied") {
        setShowDeniedHelp(true);
      }
    }
  };

  const handleRecheck = async () => {
    setChecking(true);
    const current = syncPermission();
    if (current === "default") {
      await requestNotificationPermission();
    } else if (current === "granted") {
      await sendWelcomeNotification();
    }
    setTimeout(() => setChecking(false), 300);
  };

  if (!supported) {
    return (
      <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3.5 text-xs text-amber-500 flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>
          Browser notifications are not supported in this browser. On iOS, add Synapse to your Home Screen first to enable PWA alerts.
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card/60 p-4 backdrop-blur-xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start sm:items-center gap-3">
          <div className="rounded-lg bg-indigo-500/10 p-2 text-indigo-500 shrink-0">
            {permission === "granted" ? <BellRing className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
          </div>
          <div>
            <h4 className="text-xs font-bold text-foreground">Desktop &amp; PWA Push Notifications</h4>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Receive native system alerts for daily study goals, streaks, and flashcard review windows.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={
            permission === "denied"
              ? () => setShowDeniedHelp((prev) => !prev)
              : requestNotificationPermission
          }
          disabled={permission === "granted"}
          className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition shrink-0 ${
            permission === "granted"
              ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 cursor-default"
              : permission === "denied"
              ? "bg-rose-500/10 text-rose-500 border border-rose-500/30 hover:bg-rose-500/20 cursor-pointer"
              : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20 cursor-pointer"
          }`}
        >
          {permission === "granted" ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Enabled</span>
            </>
          ) : permission === "denied" ? (
            <>
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Permission Blocked — How to Fix</span>
            </>
          ) : (
            <>
              <Bell className="h-3.5 w-3.5" />
              <span>Enable Alerts</span>
            </>
          )}
        </button>
      </div>

      {permission === "denied" && showDeniedHelp && (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5 text-[11px] text-muted-foreground space-y-2.5 animate-fade-in">
          <p className="font-semibold text-foreground">
            Browsers prevent apps from re-opening the permission popup once blocked. To reverse it:
          </p>
          <ul className="list-disc pl-4 space-y-1">
            <li>
              <strong>Android / Chrome:</strong> Tap the lock or settings icon in the browser bar (or <strong>Phone Settings &rarr; Apps &rarr; Synapse &rarr; Notifications</strong>) and set Notifications to <strong>Allow</strong>.
            </li>
            <li>
              <strong>iPhone / iPad (PWA):</strong> Open <strong>iOS Settings &rarr; Notifications &rarr; Synapse</strong> and turn on <strong>Allow Notifications</strong>.
            </li>
            <li>
              <strong>Desktop Browser:</strong> Click the tune/lock icon to the left of the URL &rarr; set <strong>Notifications</strong> to <strong>Allow</strong> (or <strong>Reset permission</strong>).
            </li>
          </ul>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleRecheck}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted transition cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${checking ? "animate-spin" : ""}`} />
              <span>Recheck Permission</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
