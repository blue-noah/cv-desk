// The privacy note, in Italian and English (spec §4). The wording is the approved text:
// only the controller's name, the contact address and the retention period come from the
// configuration. Change PRIVACY_VERSION whenever the text changes: every stored request
// records the version its sender saw.
import { escapeHtml, html } from './html.ts';
import { retentionMonths } from './retention.ts';

export const PRIVACY_VERSION = '2027-01-02';

interface NoteValues {
  controller: string;
  contact: string;
  months: number;
}

function values(env: Env): NoteValues {
  return {
    controller: escapeHtml(env.CONTROLLER_NAME),
    contact: escapeHtml(env.PRIVACY_CONTACT),
    months: retentionMonths(env)
  };
}

function italian({ controller, contact, months }: NoteValues): string {
  const period = `${String(months)} ${months === 1 ? 'mese' : 'mesi'}`;
  return `<nav><a href="/en/privacy" hreflang="en" lang="en">English</a></nav>
<h1>Privacy: richieste di CV</h1>
<p><strong>Chi tratta i tuoi dati.</strong> Io, ${controller}. Per qualsiasi domanda sui tuoi dati scrivimi a <a href="mailto:${contact}">${contact}</a>.</p>
<p><strong>Quali dati.</strong> Quelli che scrivi nel modulo: nome, email, motivo, messaggio e, se li indichi, azienda, ruolo e link. Registro anche da quale sito e in quale lingua hai compilato il modulo. Quando usi il modulo o apri queste pagine, i registri tecnici di Cloudflare annotano anche il tuo indirizzo IP, il browser che usi e la tua posizione approssimativa.</p>
<p><strong>Perché.</strong> Per valutare la tua richiesta, mandarti il CV e risponderti. Non li uso per altro, non li vendo e non ti iscrivo a nessuna lista.</p>
<p><strong>Su quale base.</strong> Il tuo consenso, che dai con la casella del modulo. Puoi ritirarlo quando vuoi scrivendomi: cancello la richiesta.</p>
<p><strong>Dove finiscono.</strong></p>
<ul>
<li>In un database Cloudflare con sede nell'Unione europea.</li>
<li>In un'email di avviso nella mia casella personale.</li>
<li>Cloudflare gestisce anche il controllo anti-bot (Turnstile), che verifica che tu sia una persona senza usare cookie di profilazione.</li>
</ul>
<p>Cloudflare usa i segnali di Turnstile anche per migliorare il controllo anti-bot, come titolare autonomo: i dettagli sono nella sua <a href="https://www.cloudflare.com/it-it/turnstile-privacy-policy">informativa su Turnstile</a>.</p>
<p>Cloudflare è un'azienda statunitense: se i dati passano negli Stati Uniti, sono protetti dalla sua adesione all'EU-US Data Privacy Framework.</p>
<p><strong>Per quanto tempo.</strong> ${period} dall'ultimo contatto tra noi, poi la richiesta viene cancellata in automatico. I registri tecnici si cancellano da soli dopo 7 giorni. Le copie di sicurezza del database, che uso solo per recuperarlo dopo un guasto, conservano una richiesta cancellata ancora per 30 giorni al massimo. Le email che ci scambiamo restano nelle rispettive caselle.</p>
<p><strong>I tuoi diritti.</strong> Puoi chiedere di vedere, correggere, cancellare o ricevere i tuoi dati, oppure di limitarne o contestarne l'uso. Se pensi che li tratti male, puoi rivolgerti al Garante per la protezione dei dati personali (<a href="https://www.garanteprivacy.it/">garanteprivacy.it</a>).</p>
<footer>Versione del ${PRIVACY_VERSION}</footer>`;
}

function english({ controller, contact, months }: NoteValues): string {
  const period = `${String(months)} ${months === 1 ? 'month' : 'months'}`;
  return `<nav><a href="/privacy" hreflang="it" lang="it">Italiano</a></nav>
<h1>Privacy: CV requests</h1>
<p><strong>Who handles your data.</strong> Me, ${controller}. For any question about your data, write to <a href="mailto:${contact}">${contact}</a>.</p>
<p><strong>What data.</strong> What you write in the form: name, email, reason, message and, if you add them, company, role and link. I also record which site and which language you used the form in. When you use the form or open these pages, Cloudflare's technical logs also record your IP address, the browser you use and your approximate location.</p>
<p><strong>Why.</strong> To assess your request, send you my CV and reply to you. I use them for nothing else, I don't sell them and I don't add you to any list.</p>
<p><strong>On what basis.</strong> Your consent, which you give with the form's checkbox. You can withdraw it at any time by writing to me: I delete the request.</p>
<p><strong>Where they go.</strong></p>
<ul>
<li>To a Cloudflare database located in the European Union.</li>
<li>To a notice email in my personal inbox.</li>
<li>Cloudflare also runs the anti-bot check (Turnstile), which checks that you are a person without using profiling cookies.</li>
</ul>
<p>Cloudflare also uses Turnstile's signals to improve its anti-bot check, as an independent controller: details are in its <a href="https://www.cloudflare.com/turnstile-privacy-policy/">Turnstile privacy notice</a>.</p>
<p>Cloudflare is a US company: if the data reaches the United States, it is covered by Cloudflare's certification under the EU-US Data Privacy Framework.</p>
<p><strong>How long.</strong> ${period} from our last contact, then the request is deleted automatically. The technical logs delete themselves after 7 days. The database's backups, which I use only to recover it after a failure, keep a deleted request for up to 30 more days. The emails we exchange stay in our respective inboxes.</p>
<p><strong>Your rights.</strong> You can ask to see, correct, delete or receive your data, or to restrict or object to its use. If you think I handle it badly, you can complain to the Italian data protection authority, the Garante per la protezione dei dati personali (<a href="https://www.garanteprivacy.it/">garanteprivacy.it</a>), or to the one in your own country.</p>
<footer>Version of ${PRIVACY_VERSION}</footer>`;
}

export function privacyPage(env: Env, lang: 'it' | 'en'): Response {
  const note = values(env);
  return lang === 'it'
    ? html({ lang, title: 'Privacy: richieste di CV', body: italian(note) })
    : html({ lang, title: 'Privacy: CV requests', body: english(note) });
}
