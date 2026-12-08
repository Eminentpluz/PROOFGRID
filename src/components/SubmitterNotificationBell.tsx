"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Notice = { id: string; proofId: string; proofTitle: string; senderName: string; message: string; createdAt: string; readAt: string | null };

function notificationPreview(message: string) {
  const clean = message.replace(/\\s+/g, " ").trim();
  return clean.length > 112 ? clean.slice(0, 109).trimEnd() + "…" : clean;
}

function notificationTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(date);
}

export default function SubmitterNotificationBell({ token }: { token: string }) {
  const [items, setItems] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch("/api/notifications", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error ?? "Notifications unavailable.");
      setItems(data.notifications ?? []);
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Notifications unavailable."); }
  }, [token]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    window.addEventListener("focus", load);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", load); };
  }, [load]);
  async function openNotice(item: Notice) {
    if (!item.readAt) {
      await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ messageIds: [item.id] }) }).catch(() => undefined);
      setItems(current => current.map(value => value.id === item.id ? { ...value, readAt: new Date().toISOString() } : value));
    }
    window.location.href = "/my-submissions?proofId=" + encodeURIComponent(item.proofId);
  }
  const unread = items.filter(item => !item.readAt).length;
  return <div className="pg-notification-wrap">
    <button type="button" className="pg-notification-trigger" aria-label={unread ? unread + " unread notifications" : "Notifications"} aria-expanded={open} onClick={() => { setOpen(value => !value); if (!open) void load(); }}>
      <span aria-hidden="true">🔔</span>{unread > 0 && <b>{unread > 9 ? "9+" : unread}</b>}
    </button>
    {open && <div className="pg-notification-popover" role="dialog" aria-label="Notifications">
      <div className="pg-notification-head"><strong>Notifications</strong><span>{unread} unread</span></div>
      {error && <p className="error">{error}</p>}
      {items.length === 0 ? <p className="pg-notification-empty">No application updates yet. Admin replies will appear here.</p> : items.map(item => <button type="button" key={item.id} className={"pg-notification-item " + (!item.readAt ? "unread" : "")} onClick={() => void openNotice(item)} aria-label={"Open admin reply for " + item.proofTitle}>
        <span className="pg-notification-dot" aria-hidden="true" />
        <span className="pg-notification-content">
          <span className="pg-notification-context"><strong>ADMIN REPLY</strong><time dateTime={item.createdAt}>{notificationTime(item.createdAt)}</time></span>
          <strong className="pg-notification-proof">{item.proofTitle}</strong>
          <span className="pg-notification-preview" title={item.message}>{notificationPreview(item.message)}</span>
          <span className="pg-notification-open">OPEN CONVERSATION <span aria-hidden="true">↗</span></span>
        </span>
      </button>)}
      <Link href="/my-submissions" className="pg-notification-footer">VIEW ALL APPLICATIONS <span aria-hidden="true">↗</span></Link>
    </div>}
  </div>;
}
