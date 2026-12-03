import Link from "next/link";

type Section = "food" | "near" | "vote" | "drinks";

const LINKS: Array<{ id: Section; href: string; label: string; short: string; joke: string }> = [
  { id: "food", href: "/", label: "Lokale w okolicy", short: "Lokale", joke: "dla zdecydowanych" },
  { id: "near", href: "/blisko", label: "Blisko mnie", short: "Blisko", joke: "dla niezdecydowanych" },
  { id: "vote", href: "/glosowanie", label: "Głosowanie grupowe", short: "Głosowanie", joke: "gdy nikt nie chce wybierać" },
  { id: "drinks", href: "/drinki", label: "na drinka? - nayebka", short: "Na drinka", joke: "tylko jeden, obiecuję" },
];

export default function SiteHeader({ active }: { active?: Section }) {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link className="brand" href="/" aria-label="Co dziś jemy? — strona główna">
          <span className="brand-plate" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="22" height="22"><path d="M10 5v9a3 3 0 0 0 2 2.8V27h2V16.8A3 3 0 0 0 16 14V5h-1.6v7.5h-1.2V5h-1.6v7.5h-1.2V5Zm12 0c-2.2 0-4 3-4 7.2 0 2.6 1.1 4.3 3 4.7V27h2V5Z" fill="currentColor" /></svg>
          </span>
          <span className="brand-name">Co dziś jemy?</span>
        </Link>
        {active && (
          <nav className="segmented" aria-label="Tryb aplikacji">
            {LINKS.map((link) => (
              <Link key={link.id} href={link.href} className={link.id === active ? "is-active" : undefined} aria-current={link.id === active ? "page" : undefined}>
                <span className="seg-long">{link.label}<small className="seg-joke">{link.joke}</small></span>
                <span className="seg-short">{link.short}</span>
              </Link>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}
