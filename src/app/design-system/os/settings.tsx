"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import { AdminShell } from "@/components/admin-shell";
import { SettingsView, type SettingsStart } from "@/components/settings-view";
import { VzLoading } from "@/components/vz/loading";
import type { CurrentUser } from "@/lib/current-user";
import type { SendRequest } from "@/lib/send-request";
import { demoMe, demoPeople, settingsRequest } from "./demo-settings";

const subscribe = () => () => {};

/** `team`: como a Erika, do criativo, vê. */
export function DemoSettings({ start, team }: { start: SettingsStart; team: boolean }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  return ready ? <Ready start={start} id={team ? "m2" : "m4"} /> : <VzLoading label="Abrindo prévia…" />;
}

function Ready({ start, id }: { start: SettingsStart; id: string }) {
  const [user, setUser] = useState<CurrentUser>(() => demoMe(id));
  const request = useMemo<SendRequest>(() => async (url, init) => {
    const response = await settingsRequest(id)(url, init);
    if (url === "/api/me" || url === `/api/members/${id}`) setUser(demoMe(id));
    return response;
  }, [id]);
  const [people] = useState(() => (id === "m4" ? demoPeople() : undefined));
  return <AdminShell active="configuracoes" user={user} preview><SettingsView user={user} people={people} start={start} base="/design-system/os" request={request} preview /></AdminShell>;
}
