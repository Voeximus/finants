"use client";

import { useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { useFinAnts } from "@/context/FinAntsProvider";
import {
  completePlaidRepair,
  exchangePlaidPublicToken,
  getStoredPlaidSession,
  isPlaidOAuthReturn,
} from "@/lib/plaidBridge";

/**
 * Mounted at the top of FinAnts so OAuth banks (Bank of America, Chase, Capital One, etc.)
 * seamlessly resume Plaid Link right after redirecting back with `?oauth_state_id=...`.
 */
export function PlaidOAuthHandler() {
  const { refreshLiveData, notify } = useFinAnts();
  const [oauthState, setOauthState] = useState<{
    isReturn: boolean;
    token: string | null;
    connectionId: string | null;
    owner: "Joint" | "Gino" | "Xinyan";
    redirectUri: string | undefined;
  }>({
    isReturn: false,
    token: null,
    connectionId: null,
    owner: "Joint",
    redirectUri: undefined,
  });

  useEffect(() => {
    if (isPlaidOAuthReturn()) {
      const saved = getStoredPlaidSession();
      setOauthState({
        isReturn: true,
        token: saved.token,
        connectionId: saved.connectionId,
        owner: saved.owner,
        redirectUri: window.location.href,
      });
    }
  }, []);

  const { open, ready } = usePlaidLink({
    token: oauthState.token,
    receivedRedirectUri: oauthState.redirectUri,
    onSuccess: async (publicToken, metadata) => {
      if (oauthState.connectionId) {
        const res = await completePlaidRepair(oauthState.connectionId);
        if (res.ok) notify("Bank login repaired & synced!");
        else notify(res.error || "Repair failed", "error");
      } else {
        const res = await exchangePlaidPublicToken({
          publicToken,
          owner: oauthState.owner,
          institution: metadata?.institution?.name,
        });
        if (res.ok) notify(`Connected ${metadata?.institution?.name || "bank"}!`);
        else notify(res.error || "Connection failed", "error");
      }
      window.history.replaceState({}, "", window.location.pathname);
      await refreshLiveData();
    },
  });

  useEffect(() => {
    if (oauthState.isReturn && oauthState.token && ready) {
      open();
    }
  }, [oauthState, ready, open]);

  return null;
}
