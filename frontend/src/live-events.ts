import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { apiBaseUrl, refreshSession } from "./api/client";
import { getNotifications, notificationsKey, type Notifications } from "./api/handoffs";
import { activityLink, activityText, handoffActor, handoffText } from "./handoffs";

interface TaskChange {
  groupId: string;
  groupName: string;
  actorId: string;
  actorName: string;
  kind: "created" | "updated" | "deleted";
}

/**
 * Keeps task lists live: the server streams a "tasks" event whenever a project's tasks change.
 * EventSource reconnects by itself; after a drop everything is refetched, since events may have been missed.
 */
export function useLiveEvents(myId: string | undefined) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation();
  // navigate changes on every route change: read it from a ref, or each tab switch would reopen the stream.
  const latest = useRef({ navigate, t });
  latest.current = { navigate, t };
  useEffect(() => {
    if (!myId) return;
    let source: EventSource;
    let stopped = false;
    let dropped = false;
    let planned = false;
    const connect = () => {
      source = new EventSource(`${apiBaseUrl}/events`, { withCredentials: true });
      // The server ends each stream after a while so its auth check runs again; that reconnect needs no refetch.
      source.addEventListener("bye", () => (planned = true));
      source.addEventListener("error", () => {
        dropped = !planned;
        planned = false;
        // CLOSED means the server refused the reconnect (expired access token): renew the session and connect again.
        if (source.readyState === EventSource.CLOSED && !stopped) {
          dropped = true;
          void refreshSession().then((ok) => ok && !stopped && connect());
        }
      });
      source.addEventListener("open", () => {
        if (dropped) void queryClient.invalidateQueries();
        dropped = false;
      });
      source.addEventListener("tasks", (event) => {
        const change = JSON.parse((event as MessageEvent<string>).data) as TaskChange;
        void queryClient.invalidateQueries({ queryKey: ["me", "tasks"] });
        void queryClient.invalidateQueries({ queryKey: ["me", "releases"] });
        void queryClient.invalidateQueries({ queryKey: ["groups", change.groupId] });
        // Another member's change may be news for me (a handoff, a release, a mark on my track): refresh and toast it.
        if (change.actorId !== myId)
          void getNotifications().then((fresh) => {
            const old = queryClient.getQueryData<Notifications>(notificationsKey);
            queryClient.setQueryData(notificationsKey, fresh);
            const known = new Set(old?.items.map((h) => `${h.id}:${h.state}`));
            const news = fresh.items.find((h) => !known.has(`${h.id}:${h.state}`) && handoffActor(h) !== myId);
            if (old && news)
              toast(handoffText(news, myId, latest.current.t), {
                action: { label: latest.current.t("handoff.open"), onClick: () => latest.current.navigate("/notifications") },
                duration: 10000,
              });
            const seen = new Set(old?.activity.map((a) => a.id));
            const activity = fresh.activity.find((a) => !seen.has(a.id));
            if (old && activity)
              toast(activityText(activity, latest.current.t), {
                description: activity.text ?? undefined,
                action: { label: latest.current.t("handoff.open"), onClick: () => latest.current.navigate(activityLink(activity)) },
                duration: 10000,
              });
          }, () => undefined);
        if (change.actorId !== myId && change.kind === "created")
          toast(latest.current.t("live.created", { name: change.actorName, project: change.groupName }), {
            action: { label: latest.current.t("live.open"), onClick: () => latest.current.navigate(`/p/${change.groupId}`) },
            duration: 8000,
          });
      });
    };
    connect();
    return () => {
      stopped = true;
      source.close();
    };
  }, [myId, queryClient]);
}
