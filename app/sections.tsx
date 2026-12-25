type Props = {
  label: string;
  items: string[];
  value: number;
  onChange: (index: number) => void;
};
export function Sections({ label, items, value, onChange }: Props) {
  return (
    <div className="section-nav" role="group" aria-label={label}>
      {items.map((title, index) => (
        <button type="button" key={title} aria-pressed={index === value} onClick={() => onChange(index)}>
          {title}
        </button>
      ))}
    </div>
  );
}
