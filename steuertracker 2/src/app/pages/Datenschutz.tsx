/**
 * Datenschutzhinweise (Art. 13 DSGVO) – öffentlich erreichbar, auch ohne Anmeldung.
 * Entwurf; vom Verantwortlichen zu prüfen. Angaben zum Verantwortlichen in config.ts.
 */
import { DATENSCHUTZ } from '../config';

const fill = (v: string, platzhalter: string) => (v.trim() ? v : `[${platzhalter} – bitte in config.ts eintragen]`);

export function DatenschutzText() {
  return (
    <div className="legal-text">
      <p className="muted small">Stand: {DATENSCHUTZ.stand}</p>

      <h3>1. Verantwortlicher</h3>
      <p>{fill(DATENSCHUTZ.verantwortlicher, 'Name')}<br />Kontakt: {fill(DATENSCHUTZ.kontakt, 'E-Mail-Adresse')}</p>
      <p>Die Anwendung ist ein privates, unentgeltliches Werkzeug für einen geschlossenen Kreis von Rechtsreferendarinnen und Rechtsreferendaren. Der Zugang setzt einen persönlich weitergegebenen Zugangscode voraus.</p>

      <h3>2. Welche Daten verarbeitet werden</h3>
      <ul>
        <li><b>Kontodaten:</b> E-Mail-Adresse und Passwort (nur als verschlüsselter Hash gespeichert).</li>
        <li><b>Deine Eingaben:</b> z. B. Tagesabläufe, Orte, Fahrten, Stationen, Ausgaben, Arbeitsmittel und Erstattungen. Diese Angaben können Rückschlüsse auf Aufenthaltsorte und persönliche Verhältnisse zulassen. Berechnete Beträge werden nicht gespeichert, sondern in deinem Browser berechnet.</li>
        <li><b>Technische Daten:</b> Beim Aufruf der Seite verarbeiten die Hosting-Dienste technisch notwendige Verbindungsdaten (insbesondere IP-Adresse, Zeitpunkt, abgerufene Datei) in Server-Protokollen.</li>
      </ul>

      <h3>3. Zwecke und Rechtsgrundlagen</h3>
      <ul>
        <li>Bereitstellung der Anwendung, Anmeldung und Speicherung deiner Eingaben auf deinen Wunsch: Art. 6 Abs. 1 lit. b DSGVO (Nutzungsverhältnis).</li>
        <li>Sicherer Betrieb und Abwehr von Missbrauch (Server-Protokolle, Prüfung des Zugangscodes): Art. 6 Abs. 1 lit. f DSGVO.</li>
      </ul>

      <h3>4. Gastmodus</h3>
      <p>Im Gastmodus bleiben deine Eingaben ausschließlich im Speicher deines Browsers auf deinem Gerät. An den Server wird nur der Zugangscode zur Prüfung übermittelt. Meldest du dich an, werden die Gast-Eingaben in dein Konto übernommen.</p>

      <h3>5. Empfänger und Auftragsverarbeiter</h3>
      <ul>
        <li><b>Supabase</b> (Datenbank und Anmeldung). Speicherort der Daten: Rechenzentrum in Irland (EU).</li>
        <li><b>Netlify</b> (Auslieferung der Website).</li>
      </ul>
      <p>Mit beiden Anbietern bestehen bzw. werden Verträge zur Auftragsverarbeitung nach Art. 28 DSGVO geschlossen. Da es sich um Unternehmen mit Sitz bzw. Konzernverbindung in den USA handelt, ist ein Zugriff aus Drittländern nicht ausgeschlossen; er erfolgt nur auf Grundlage geeigneter Garantien nach Art. 44 ff. DSGVO (z. B. Standardvertragsklauseln). Eine Weitergabe an sonstige Dritte, Werbung oder Auswertung findet nicht statt.</p>

      <h3>6. Speicherung im Browser</h3>
      <p>Die Anwendung speichert im Browser nur, was für ihre Funktion erforderlich ist (Anmeldestatus, lokale Kopie deiner Eingaben, Gastmodus). Es gibt keine Tracking- oder Werbe-Cookies. Grundlage: § 25 Abs. 2 Nr. 2 TDDDG.</p>

      <h3>7. Speicherdauer</h3>
      <p>Deine Daten werden gespeichert, bis du dein Konto löschst. Die Datenbank bewahrt zusätzlich die letzten 50 Stände deiner Eingaben als Sicherung auf; sie werden mit dem Konto gelöscht. Server-Protokolle werden von den Anbietern nach deren Fristen gelöscht.</p>

      <h3>8. Deine Rechte</h3>
      <p>Du hast das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch (Art. 21 DSGVO). Löschen kannst du dein Konto samt aller Daten jederzeit selbst unter <i>Einstellungen → Konto &amp; Sicherung</i>; dort kannst du deine Eingaben auch als Datei herunterladen. Außerdem kannst du dich bei einer Datenschutzaufsichtsbehörde beschweren, z. B. beim Bayerischen Landesamt für Datenschutzaufsicht (BayLDA).</p>

      <h3>9. Hinweis</h3>
      <p>Die Anwendung dient der Dokumentation und rechnerischen Aufbereitung. Sie ersetzt keine Steuerberatung und keine eigene Prüfung der steuerlichen Voraussetzungen.</p>
    </div>
  );
}
