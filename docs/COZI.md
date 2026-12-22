# Cozile de lucru și reîncercarea manuală (Faza 20c)

Ecranul **Sistem → Cozi de lucru** (`/admin/sistem/cozi`) cere `system.update` (implicit doar Owner), verificată în
serviciu (`packages/core/src/system/queue-monitor.ts`). Arată, pentru fiecare coadă BullMQ: în așteptare, în lucru,
amânate, eșuate, și cel mult 20 de lucrări eșuate, cu identificator, moment, număr de încercări și **un cod de motiv**.
Conținutul lucrării (`data`) și textul erorii nu ies niciodată din server: dintr-un motiv se păstrează doar codul de la
început (`EMAIL_SEND_FAILED: …` → `EMAIL_SEND_FAILED`); dacă nu există cod, apare «eroare tehnică».

Dacă Redis nu răspunde în 3 secunde, coada apare «nu răspunde». Dacă niciun lucrător nu e conectat la o coadă, ecranul
spune asta. Sarcinile periodice ale lucrătorului (măturătoare, curățări) nu sunt cozi BullMQ și nu apar aici.

## Regula butonului

Buton «Reîncearcă» există doar unde o a doua rulare e dovedit inofensivă. O coadă unde o rulare în plus ar putea
trimite, emite, încasa sau aplica ceva a doua oară nu are buton, iar serviciul refuză reîncercarea și dacă e chemată
direct (`QUEUE_NOT_RETRYABLE`).

| Coada                   | Ce face lucrarea                              | Dacă rulează de două ori                                                                                                                                                  | Dovada (cod și test)                                                                                                                                                                                                  | Buton |
| ----------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `media`                 | Generează variantele unei imagini             | Aceleași variante, aceleași chei (hash pe conținut); nimic în plus. Un singur procesor per fișier (lacăt).                                                                | `media/processing.ts`; `processing.test.ts`: «o a doua rulare a aceluiași fișier…», «un fișier rămas `failed`…», «același fișier nu se procesează în paralel»                                                          | **Da** |
| `product-import-images` | Aduce imaginile unui import încheiat          | Ia doar imaginile rămase «de adus»; o imagine e unică după hash-ul sursei; atașează doar ce lipsește. Reverifică permisiunea celui care a pornit importul.                | `import/woo/image-importer.ts`; `description-images-importer.test.ts`: «a doua rulare nu descarcă nimic și nu scrie nimic»; `woo-images.integration.test.ts`: «idempotență»                                             | **Da** |
| `emails`                | Trimite un email                              | **Al doilea email.** Serverul SMTP poate primi mesajul și totuși să răspundă cu eroare; la reluare pleacă iar.                                                            | `email-processor.ts`; `email-processor.test.ts`: «emailul a plecat, dar ștergerea eșuează… (o reîncercare ar trimite din nou)»                                                                                         | Nu    |
| `invoices`              | Emite proforma, factura sau stornoul          | Risc de document fiscal dublu. Preluarea e atomică, dar un apel întrerupt are rezultat nesigur și se verifică de om în contul furnizorului, din comandă.                  | `invoice-queue.ts` (`attempts: 1`); `invoice-service.ts` (`processById`, `recoverStale`); `invoice-service.integration.test.ts`: «proces căzut în timpul emiterii…»                                                     | Nu    |
| `payment-events`        | Aplică o notificare de plată                  | Procesarea e idempotentă, dar poate porni o rambursare automată. Se reia deja singură (măturătorul), deci un buton nu adaugă nimic și rămâne exclus.                      | `payment-processor.ts` (`sweepPaymentEvents`); `payment-processor.integration.test.ts`: «procesarea repetată a aceluiași eveniment…»                                                                                    | Nu    |
| `product-import`        | Aplică importul de produse verificat          | Un import rămas «în rulare» s-ar relua peste starea de acum și ar putea suprascrie modificări făcute între timp de la mână. Se încarcă și se verifică din nou.            | `import-service.ts` (`runQueued`)                                                                                                                                                                                     | Nu    |
| `nir-import`            | Aplică prețurile de intrare (cost)            | Un import deja preluat nu se mai reia, deci butonul ar fi fără efect; o reluare forțată ar putea pune un cost mai vechi peste unul mai nou.                              | `nir-service.ts` (`runQueued`), `nir-store.ts` (`claim`)                                                                                                                                                               | Nu    |

## Protecția reîncercării

- o singură lucrare odată; nu există «reîncearcă tot», editare sau ștergere;
- confirmare în ecran, apoi verificare de permisiune în acțiune și din nou în serviciu;
- mutarea din «eșuate» în «în așteptare» e atomică în Redis: la dublu clic sau din două instanțe ale aplicației reușește o
  singură cerere (`queue-monitor-port.integration.test.ts`);
- reîncercarea reușită lasă în jurnal `queue.job.retry` (cine, coada, identificatorul lucrării).

La o lucrare reluată, contorul de încercări nu pornește de la zero: dacă eșuează iar, se întoarce direct în «eșuate».
