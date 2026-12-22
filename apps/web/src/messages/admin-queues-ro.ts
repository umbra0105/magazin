/** Panoul «Cozi» (Faza 20c): lucrările din fundal și reîncercarea celor eșuate. */
export const adminQueuesRo = {
  title: "Cozi de lucru",
  description:
    "Lucrările pe care aplicația le face în fundal. Aici vezi ce așteaptă și ce a eșuat. Conținutul lucrărilor nu se afișează.",
  refresh: "Reîncarcă",
  unavailable:
    "Coada nu răspunde. Verifică dacă serviciul Redis și lucrătorul (worker) sunt pornite.",
  noWorker: "Niciun lucrător nu e conectat: lucrările așteaptă până pornește lucrătorul (worker).",
  counts: {
    waiting: "În așteptare",
    active: "În lucru",
    delayed: "Amânate",
    failed: "Eșuate",
  },
  queues: {
    emails: "Emailuri",
    media: "Imagini din bibliotecă",
    "product-import": "Import de produse",
    "nir-import": "Import de prețuri de intrare (NIR)",
    "product-import-images": "Imaginile importului de produse",
    "payment-events": "Notificări de plată",
    invoices: "Facturare",
  },
  noRetry: {
    emails: "Fără reîncercare de aici: același email ar putea pleca a doua oară.",
    "product-import":
      "Fără reîncercare de aici: se încarcă din nou fișierul în ecranul de import și se verifică.",
    "nir-import": "Fără reîncercare de aici: se încarcă din nou fișierul, din ecranul de import.",
    "payment-events":
      "Fără reîncercare de aici: notificările neprocesate se reiau singure. Plățile de verificat sunt în ecranul «Plăți».",
    invoices:
      "Fără reîncercare de aici: ar putea ieși a doua factură sau al doilea storno. Se reia din comandă.",
  },
  failedTitle: (name: string) => `Lucrări eșuate: ${name}`,
  noFailed: "Nicio lucrare eșuată.",
  truncated: (shown: number, total: number) => `Se arată cele mai recente ${shown} din ${total}.`,
  columns: { job: "Lucrarea", when: "Când", attempts: "Încercări", reason: "Motivul" },
  unknownReason: "eroare tehnică (vezi jurnalele serverului)",
  retry: "Reîncearcă",
  retryOf: (id: string) => `Reîncearcă lucrarea ${id}`,
  confirmTitle: "Reîncerci lucrarea?",
  confirmBody: (queue: string, id: string) =>
    `Lucrarea ${id} din «${queue}» trece din nou în așteptare și rulează o dată.`,
  confirm: "Reîncearcă acum",
  cancel: "Anulează",
  close: "Închide",
  done: "Lucrarea a fost pusă din nou în așteptare.",
  failed: "Nu a mers. Încearcă din nou.",
};
