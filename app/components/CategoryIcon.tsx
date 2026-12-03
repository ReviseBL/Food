/* eslint-disable @next/next/no-img-element */

export const CATEGORY_ICON_PATHS: Record<string, string> = {
  pizza: "/category-icons/pizza.png",
  american: "/category-icons/burger.png",
  italian: "/category-icons/pasta.png",
  mexican: "/category-icons/mexican.png",
  japanese: "/category-icons/japanese.png",
  vietnamese: "/category-icons/vietnamese.png",
  kebab: "/category-icons/kebab.png",
  asian: "/category-icons/asian.png",
  indian: "/category-icons/indian.png",
  georgian: "/category-icons/georgian.png",
  polish: "/category-icons/polish.png",
  vege: "/category-icons/vege.png",
  pubs: "/category-icons/beer.png",
  cocktails: "/category-icons/cocktail.png",
  clubs: "/category-icons/club.png",
  wine: "/category-icons/wine.png",
  "alcohol-shops": "/category-icons/alcohol-shop.png",
  other: "/category-icons/other.png",
};

export default function CategoryIcon({ name, className = "" }: { name: string; className?: string }) {
  const source = CATEGORY_ICON_PATHS[name] ?? CATEGORY_ICON_PATHS.pizza;
  return (
    <span className={`food-icon ${className}`.trim()} aria-hidden="true">
      <img src={source} alt="" width={96} height={96} decoding="async" draggable={false} />
    </span>
  );
}
