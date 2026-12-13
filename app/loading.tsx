export default function Loading(){
  return <main className="loading-screen" aria-busy="true">
    <div className="panel loading-skeleton">
      <p role="status">Opening the estate workspace…</p>
      <div aria-hidden="true"><i className="skeleton-heading"/><div className="skeleton-grid"><i/><i/><i/><i/></div></div>
    </div>
  </main>
}
