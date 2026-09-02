"use client";

import { useEffect, useState, type ReactNode } from "react";
import { clearOfflineStudyData, prepareOfflineWorkspaceForUser } from "@/features/offline/local-db";
import { synchronizeCloudState } from "@/features/offline/sync-queue";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export function AccountSessionSync({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setReady(true);
      return;
    }

    let disposed = false;
    const synchronize = () => {
      if (disposed || !navigator.onLine) return;
      void synchronizeCloudState().catch(() => undefined);
    };

    const initialize = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (data.user) {
          await prepareOfflineWorkspaceForUser(data.user.id);
          synchronize();
        }
      } finally {
        if (!disposed) setReady(true);
      }
    };

    void initialize();

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        void clearOfflineStudyData();
        return;
      }

      if (session?.user && (event === "INITIAL_SESSION" || event === "SIGNED_IN")) {
        void prepareOfflineWorkspaceForUser(session.user.id).then(synchronize).catch(() => undefined);
      }
    });

    const handleOnline = () => synchronize();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") synchronize();
    };

    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      data.subscription.unsubscribe();
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  if (!ready) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-6" role="status" aria-live="polite">
        <div className="text-center">
          <span className="mx-auto block size-10 animate-spin rounded-full border-4 border-primary-100 border-t-primary" aria-hidden="true" />
          <p className="mt-4 font-semibold text-slate-700">Preparando seu espaço de estudos...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
