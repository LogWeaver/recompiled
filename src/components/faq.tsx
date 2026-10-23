import type { FaqItem } from "../../catalog/schema";
import { JsonLd } from "./json-ld";

/**
 * A visible FAQ plus the matching FAQPage JSON-LD. The same items feed both
 * so what an answer engine quotes is what a reader sees.
 */
export function Faq({ items }: { items: FaqItem[] }) {
  if (items.length === 0) return null;
  return (
    <section id="faq" aria-labelledby="faq-heading">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: items.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }}
      />
      <h2 id="faq-heading" className="text-xl font-semibold tracking-tight">
        Questions people ask
      </h2>
      <dl className="mt-4 space-y-5">
        {items.map((f) => (
          <div key={f.q}>
            <dt className="font-medium">{f.q}</dt>
            <dd className="mt-1 text-sm text-dim">{f.a}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
