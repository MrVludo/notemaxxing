import { Link } from '../lib/router'

export const Missing = ({ what }: { what: string }) => (
  <div className="page-scroll">
    <p className="empty">This {what} has been deleted. <Link to="/">Back to the calendar</Link></p>
  </div>
)
