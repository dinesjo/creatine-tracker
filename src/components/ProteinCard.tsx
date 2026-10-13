import { formatQuantity } from "../domain/format";
import { Icon } from "./Icon";
export function ProteinCard({
  total,
  goal,
  onLog,
}: {
  total: number;
  goal: number;
  onLog: () => void;
}) {
  const format = formatQuantity;
  return (
    <section className="paper protein-card" aria-labelledby="protein-title">
      <div className="card-top">
        <h2 id="protein-title">Daily protein</h2>
        <span className="quiet">Food & supplements</span>
      </div>
      <div className="protein-reading">
        <div>
          <strong>{format(total)}</strong>
          <span> / {format(goal)} g</span>
        </div>
        <button
          type="button"
          className="button secondary small"
          onClick={onLog}
          aria-label="Log protein"
        >
          <Icon name="plus" size={16} />
          Add
        </button>
      </div>
      <div
        className="protein-track"
        role="progressbar"
        aria-label="Protein recorded toward your chosen daily goal"
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={Math.min(goal, total)}
        aria-valuetext={`${format(total)} grams recorded; chosen goal ${format(goal)} grams`}
      >
        <span style={{ width: `${Math.min(100, (total / goal) * 100)}%` }} />
      </div>
      <p>{total > 0 ? "Protein recorded today." : "No protein entries yet."}</p>
    </section>
  );
}
