/* eslint-disable @next/next/no-img-element */

const CATEGORY_ICON_PATHS: Record<string, string> = {
  pizza: "/category-icons/pizza.png",
  american: "/category-icons/burger.png",
  italian: "/category-icons/pasta.png",
  kebab: "/category-icons/kebab.png",
  asian: "/category-icons/asian.png",
  indian: "/category-icons/indian.png",
  georgian: "/category-icons/georgian.png",
  polish: "/category-icons/polish.png",
  vege: "/category-icons/vege.png",
  pubs: "/category-icons/beer.png",
  cocktails: "/category-icons/cocktail.png",
  wine: "/category-icons/wine.png",
  "alcohol-shops": "/category-icons/alcohol-shop.png",
};

export default function CategoryIcon({ name, className = "" }: { name: string; className?: string }) {
  const source = CATEGORY_ICON_PATHS[name] ?? CATEGORY_ICON_PATHS.pizza;
  return <span className={`food-icon illustrated-icon ${className}`.trim()} aria-hidden="true">
    <img src={source} alt="" width={80} height={80} loading="eager" />
  </span>;
}
