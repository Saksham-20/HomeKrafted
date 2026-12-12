/**
 * The query client, plus the offline cache and the two things that stop
 * it doing harm.
 *
 * **Polling stops when the app is not in front of somebody.** iOS
 * suspends a backgrounded app and Android may not, so a 30-second order
 * poll can keep firing from a pocket — against an IP-keyed throttler
 * shared with everybody else on the same carrier NAT. `focusManager` is
 * wired to `AppState` so every interval in the tree pauses together
 * rather than each screen remembering to.
 *
 * **Only allowlisted roots reach the disk.** See `PERSISTED_ROOTS` in
 * `client.ts` — the default is memory-only, so a query key nobody thought
 * about does not silently write somebody's order history to a plaintext
 * file.
 */
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { focusManager, onlineManager } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import NetInfo from "@react-native-community/netinfo";

import { createQueryClient, shouldPersist } from "./client";

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: "hk_query_cache_v1",
});

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(createQueryClient);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (status) => {
      // `focused` gates every refetch and interval in the tree at once.
      if (Platform.OS !== "web") focusManager.setFocused(status === "active");
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    // Without this, TanStack assumes it is always online and every query
    // on a dead connection burns its full retry budget before saying so.
    return onlineManager.setEventListener((setOnline) =>
      NetInfo.addEventListener((state) => {
        setOnline(state.isInternetReachable ?? state.isConnected ?? true);
      }),
    );
  }, []);

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{ persister, dehydrateOptions: { shouldDehydrateQuery: shouldPersist } }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
