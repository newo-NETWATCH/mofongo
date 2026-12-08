import { Link, useLocation, useParams } from "react-router-dom";
import type { NewItem } from "../api";
import { CATEGORIES } from "../vocab";
import "./finder.css";

function categoryLabel(value: string): string {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

/**
 * Confirmation shown right after a found item is posted. PostItemScreen navigates here with the
 * created item in router state; on a refresh/direct visit the state is gone, so fall back to a
 * generic message and still offer the item by its id from the URL.
 */
export function ItemAddedScreen() {
  const { itemId = "" } = useParams();
  const state = useLocation().state as { item?: NewItem } | null;
  const item = state?.item;

  return (
    <section className="posted">
      <div className="posted-badge" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          width="40"
          height="40"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </div>

      <h1>Item posted</h1>
      <p className="posted-lead">
        {item ? <strong>{item.title}</strong> : "Your found item"} is now listed. We’ll alert anyone
        whose lost-item report matches it.
      </p>
      {item && (
        <p className="muted posted-meta">
          {categoryLabel(item.category)} · Found at {item.foundLocation}
        </p>
      )}

      <div className="posted-actions">
        <Link className="button primary" to={`/items/${itemId}`}>
          View item
        </Link>
        <Link className="button" to="/post">
          Post another item
        </Link>
        <Link className="linklike" to="/">
          Back to browse
        </Link>
      </div>
    </section>
  );
}
