"use client";

import { useEffect, useState } from "react";
import { parseConsent, readConsentCookie, type ConsentChoices } from "@/lib/consent";
import { consentModeState } from "@/lib/consent-mode";
import { planScripts, type ThirdPartyScript } from "@/lib/third-party-scripts";

/**
 * Poarta scripturilor altor firme (Faza 16d): un script intră în pagină DOAR după acordul pe categoria lui. La retragere,
 * un script deja rulat nu se poate opri din mers: se scoate și pagina se reîncarcă, de data asta fără el. Alegerea se
 * recitește când bannerul o schimbă, când o schimbă altă filă și când fila redevine vizibilă.
 */
const CHANGED_EVENT = "ecom:consent-changed";
const CHANNEL = "ecom:consent";

/** Anunță pagina aceasta și celelalte file că alegerea s-a schimbat (apelată de banner după ce scrie cookie-ul). */
export function announceConsentChange(): void {
  window.dispatchEvent(new CustomEvent(CHANGED_EVENT));
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage("changed");
  channel.close();
}

/** Scripturile pornite în pagina aceasta (un script își poate șterge singur eticheta, deci nu se caută în document). */
const started = new Set<string>();
let defaultSent = false;
let lastUpdate = "";

type DataLayerWindow = Window & { dataLayer?: unknown[] };

const gtag: (...command: unknown[]) => void = function () {
  const target = window as DataLayerWindow;
  target.dataLayer ??= [];
  // Google citește obiectul `arguments`, nu un șir de valori
  // eslint-disable-next-line prefer-rest-params
  target.dataLayer.push(arguments);
};

function sendConsentMode(choices: ConsentChoices | null): void {
  if (!defaultSent) {
    gtag("consent", "default", consentModeState(null));
    defaultSent = true;
  }
  if (!choices) return;
  const state = consentModeState(choices);
  const key = JSON.stringify(state);
  if (key === lastUpdate) return;
  gtag("consent", "update", state);
  lastUpdate = key;
}

function start(script: ThirdPartyScript): void {
  const element = document.createElement("script");
  element.dataset["consentScript"] = script.id;
  if (script.src) {
    element.src = script.src;
    element.async = true;
  } else {
    element.text = script.code ?? "";
  }
  // Pe paginile cu politică strictă un script inline rulează doar cu nonce-ul documentului; browserul îl ascunde din
  // atribut, dar îl dă prin proprietate. Paginile din cache n-au nonce și nu au nevoie de el.
  const nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
  if (nonce) element.nonce = nonce;
  started.add(script.id);
  document.head.appendChild(element);
}

function apply(scripts: readonly ThirdPartyScript[], choices: ConsentChoices | null): void {
  const plan = planScripts(scripts, started, choices);
  if (plan.stop.length > 0) {
    for (const id of plan.stop)
      document.querySelector(`script[data-consent-script="${id}"]`)?.remove();
    window.location.reload();
    return;
  }
  // semnalele Google pleacă înaintea oricărei etichete Google
  if (scripts.some((script) => script.google)) sendConsentMode(choices);
  for (const script of plan.start) start(script);
}

export function ConsentGate({ scripts }: { scripts: readonly ThirdPartyScript[] }) {
  // `undefined` = cookie-ul încă necitit
  const [choices, setChoices] = useState<ConsentChoices | null | undefined>(undefined);
  const empty = scripts.length === 0;

  useEffect(() => {
    if (empty) return;
    const read = () => setChoices(parseConsent(readConsentCookie(document.cookie)));
    read();
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
    if (channel) channel.onmessage = read;
    window.addEventListener(CHANGED_EVENT, read);
    document.addEventListener("visibilitychange", read);
    return () => {
      channel?.close();
      window.removeEventListener(CHANGED_EVENT, read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [empty]);

  useEffect(() => {
    if (choices !== undefined) apply(scripts, choices);
  }, [scripts, choices]);

  return null;
}
