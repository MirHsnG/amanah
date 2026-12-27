/** Soft blurred blobs behind every page (pure CSS classes, no inline styles). */
export function Background() {
  return (
    <div className="page-bg" aria-hidden="true">
      <div className="blob-lavender -left-24 -top-24" />
      <div className="blob-blue -right-32 top-40" />
      <div className="blob-lavender bottom-0 left-1/3" />
    </div>
  )
}
