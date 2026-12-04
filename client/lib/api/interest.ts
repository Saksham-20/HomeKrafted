import { http, isMockMode } from "./http";

/**
 * Hands raised for things not on sale yet (2026-11-29): the app waitlist,
 * The Salt Magic, Home Services, franchise enquiries. `POST
 * /interest-signups` is public; the admin list is `/admin/interest-signups`.
 */
export type InterestTopic = "app" | "salt_magic" | "home_services" | "franchise";

export const INTEREST_TOPIC_LABEL: Record<InterestTopic, string> = {
  app: "App waitlist",
  salt_magic: "The Salt Magic",
  home_services: "Home Services",
  franchise: "Franchise",
};

export interface InterestSignupInput {
  topic: InterestTopic;
  name?: string;
  email?: string;
  phone?: string;
  city?: string;
  message?: string;
}

export interface InterestReceipt {
  id: string;
  topic: InterestTopic;
  createdAt: string;
}

export interface InterestSignup extends InterestSignupInput {
  id: string;
  createdAt: string;
}

export interface InterestSignupList {
  items: InterestSignup[];
  counts: Partial<Record<InterestTopic, number>>;
}

/** Mock mode's table, deduplicated the way the server is: one row per topic + contact. */
const mockSignups: InterestSignup[] = [];

/**
 * Records the ask. **Rejects on refusal** (the `silent-failure` rule): a
 * form that says "You're on the list" after a 400 is a lie to the one
 * person who asked. Asking twice is not a refusal — the server returns the
 * first row.
 */
export async function submitInterest(input: InterestSignupInput): Promise<InterestReceipt> {
  if (isMockMode()) {
    if (!input.email && !input.phone) throw new Error("Leave an email address or a phone number so we can tell you");
    const phone = input.phone?.replace(/[\s-]/g, "") || undefined;
    const existing = mockSignups.find(
      (row) => row.topic === input.topic && ((input.email && row.email === input.email) || (phone && row.phone === phone)),
    );
    const row = existing ?? { ...input, phone, id: `int-${Date.now()}`, createdAt: new Date().toISOString() };
    if (!existing) mockSignups.unshift(row);
    return { id: row.id, topic: row.topic, createdAt: row.createdAt };
  }
  return http.post<InterestReceipt>("/interest-signups", input, { auth: false });
}

/** Admin: newest first, optionally one topic. Throws on failure — the screen shows a Notice, never "nobody yet". */
export async function getInterestSignups(topic?: InterestTopic, q?: string): Promise<InterestSignupList> {
  const term = q?.trim();
  if (isMockMode()) {
    const needle = term?.toLowerCase();
    const items = mockSignups
      .filter((row) => !topic || row.topic === topic)
      .filter((row) => !needle || [row.name, row.email, row.phone, row.city].some((s) => s?.toLowerCase().includes(needle)));
    const counts: Partial<Record<InterestTopic, number>> = {};
    for (const row of mockSignups) counts[row.topic] = (counts[row.topic] ?? 0) + 1;
    return { items, counts };
  }
  const query: Record<string, string> = {};
  if (topic) query.topic = topic;
  if (term) query.q = term;
  return http.get<InterestSignupList>("/admin/interest-signups", {
    query: Object.keys(query).length ? query : undefined,
  });
}
