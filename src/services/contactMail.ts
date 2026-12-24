// A "mailto:" link to the data provider's help desk with the facts they ask for already filled in (file name,
// address, product, date: coastwatch.noaa.gov "Contact us"). Pure. It never holds anything about the user.
import type { ContactConfig } from "../core/types";

export interface MailFacts {
  title: string;
  layerId: string;
  /** The selected day, as shown ("22 Dec 2026"). */
  date: string;
  /** Address of the layer's file for that day, when it has one. */
  fileUrl?: string | null;
  /** What this site found, one sentence. */
  finding: string;
  /** "NOAA NNVL: 1993-01-04 to 2026-09-06", one per service that has data. */
  dates?: string[];
  /** This page, with the layer and date selected. */
  pageUrl: string;
}

export function contactMail(contact: ContactConfig, f: MailFacts): string {
  const file = f.fileUrl?.split("/").pop();
  const lines = [
    "Hello,",
    "",
    "I have a question about this layer:",
    "",
    `Layer: ${f.title} (${f.layerId})`,
    `Date selected: ${f.date}`,
    ...(file ? [`File name: ${file}`, `File URL: ${f.fileUrl}`] : []),
    `What I see: ${f.finding}`,
    ...(f.dates?.length ? [`Data found elsewhere: ${f.dates.join("; ")}`] : []),
    `Page: ${f.pageUrl}`,
    "",
    "My question: ",
    "",
  ];
  const q = `subject=${encodeURIComponent(`Data availability: ${f.title}`)}&body=${encodeURIComponent(lines.join("\r\n"))}`;
  return `mailto:${contact.email}?${q}`;
}
