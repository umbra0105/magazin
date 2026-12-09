"use client";

import { useEffect, useRef } from "react";
import type { Ga4Event } from "@ecom/shared/ga4";
import {
  CONSENT_CHANGED_EVENT,
  registerPublicItems,
  sendEvent,
  sendPurchaseOnce,
  type PublicItem,
} from "@/lib/analytics-client";

/** După o schimbare a alegerii, poarta consimțământului are nevoie de un moment să pună scriptul și semnalele; evenimentul pleacă apoi. */
const AFTER_CONSENT_MS = 400;

/**
 * Trimite UN eveniment GA4 pregătit pe server, când pagina se afișează (Faza 17d). Nu face nimic fără acordul pentru «analitice»
 * (verificat la fiecare trimitere); dacă acordul vine după afișare, evenimentul pleacă atunci, o singură dată. `purchase` trece
 * prin dedublarea pe numărul comenzii. Produsele publice primite se rețin pentru evenimentele din coș.
 */
export function AnalyticsEvent({
  event,
  known,
  purchase = false,
}: {
  event: Ga4Event;
  known?: readonly PublicItem[];
  purchase?: boolean;
}) {
  const sent = useRef(false);
  const key = JSON.stringify(event);

  useEffect(() => {
    if (known) registerPublicItems(known);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = () => {
      if (sent.current) return;
      sent.current = purchase ? sendPurchaseOnce(event) : sendEvent(event);
    };
    const onConsent = () => {
      if (sent.current) return;
      clearTimeout(timer);
      timer = setTimeout(attempt, AFTER_CONSENT_MS);
    };
    attempt();
    window.addEventListener(CONSENT_CHANGED_EVENT, onConsent);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(CONSENT_CHANGED_EVENT, onConsent);
    };
    // `event` e identificat prin conținutul lui (`key`): un obiect nou cu același conținut nu retrimite
  }, [key, purchase]);

  return null;
}
