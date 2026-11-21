export function Stars({ rating, reviews }: { rating: number | null; reviews?: number | null }) {
  if (rating == null) return null
  const full = Math.round(rating)
  return (
    <span className="stars" aria-label={`${rating} out of 5 stars`}>
      <span aria-hidden="true">
        {'★'.repeat(full)}
        <span className="stars-off">{'★'.repeat(5 - full)}</span>
      </span>
      <span className="stars-num">{rating.toFixed(1)}</span>
      {reviews != null && <span className="muted">({reviews.toLocaleString()})</span>}
    </span>
  )
}
