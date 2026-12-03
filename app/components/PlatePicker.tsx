import CategoryIcon from "./CategoryIcon";
import type { Category } from "../lib/types";

type Props<Id extends string> = {
  items: Array<Category<Id>>;
  selected: Id[];
  onPick: (id: Id) => void;
  badges?: Partial<Record<Id, string>>;
  cookingId?: Id | null;
  disabled?: boolean;
  label: string;
  compact?: boolean;
};

/** Categories served as plates: the sticker sits on a round plate, the picked one gets a saffron rim. */
export default function PlatePicker<Id extends string>({ items, selected, onPick, badges, cookingId, disabled, label, compact }: Props<Id>) {
  return (
    <div className={`plates${compact ? " plates-compact" : ""}`} role="group" aria-label={label} style={{ ["--count" as string]: items.length, ["--cols" as string]: items.length > 9 ? Math.ceil(items.length / 2) : items.length }}>
      {items.map((item, index) => {
        const isSelected = selected.includes(item.id);
        const badge = badges?.[item.id];
        return (
          <button
            type="button"
            key={item.id}
            className={`plate${isSelected ? " is-selected" : ""}${cookingId === item.id ? " is-cooking" : ""}`}
            style={{ ["--i" as string]: index }}
            onClick={() => onPick(item.id)}
            disabled={disabled}
            aria-pressed={isSelected}
          >
            <span className="plate-dish" aria-hidden="true">
              <CategoryIcon name={item.id} className="plate-food" />
              {badge && <span className="plate-badge">{badge}</span>}
            </span>
            <span className="plate-label">{item.label}</span>
            <span className="plate-desc">{item.description}</span>
          </button>
        );
      })}
    </div>
  );
}
