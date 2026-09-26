/**
 * The React Query key of `GET /rider/jobs/active`. Three things read or
 * invalidate it — Home's active-job card, the job screen, and a push that says
 * a job was assigned or cancelled (`push/apply.ts`) — and a key typed three
 * times is a push that quietly refreshes nothing the day one of them changes.
 */
export const ACTIVE_JOB_QUERY_KEY = ["rider", "jobs", "active"] as const;
