import CategoryIcon from "./CategoryIcon";

/** Three overlapping plates used as the hero illustration. */
export default function PlateStack({ items }: { items: [string, string, string] }) {
  return (
    <div className="plate-stack" aria-hidden="true">
      {items.map((name) => <span key={name}><CategoryIcon name={name} /></span>)}
    </div>
  );
}
