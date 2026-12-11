import { createClerkClient } from "@clerk/backend";
import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { maskEmail } from "./admin-crypto.js";

export interface AdminIdentity {
  displayName: string;
  emailMasked: string | null;
}
interface Profile {
  clerkUserId: string;
  displayName?: unknown;
  email?: unknown;
  status?: unknown;
}
interface ClerkIdentity {
  id: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  primaryEmailAddressId: string | null;
  emailAddresses: { id: string; emailAddress: string }[];
}
type Lookup = (ids: string[]) => Promise<ClerkIdentity[]>;
type SearchLookup = (query: string) => Promise<{ data: ClerkIdentity[]; totalCount: number }>;
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

/** Read-only enrichment. Cache contains display names and masked email only. */
export class AdminIdentityResolver {
  private readonly cache = new Map<string, { value: AdminIdentity; expiresAt: number }>();
  constructor(private readonly lookup: Lookup = async ids => {
    if (!process.env.CLERK_SECRET_KEY) return [];
    const result = await createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }).users.getUserList({ userId: ids, limit: 100 });
    return result.data;
  }, private readonly now = () => Date.now(), private readonly searchLookup: SearchLookup = async query => {
    if (!process.env.CLERK_SECRET_KEY) return { data: [], totalCount: 0 };
    const params = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(query) ? { emailAddress: [query] } : { query };
    return createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }).users.getUserList({ ...params, limit: 100 });
  }) {}

  async matchingIds(query: string): Promise<string[]> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([this.searchLookup(query), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Identity search timed out")), 3_000);
      })]);
      if (result.totalCount > 100) throw new BadRequestException({ code: "ADMIN_USER_SEARCH_TOO_BROAD", message: "Use a more specific name, full email or account ID." });
      return result.data.map(user => user.id);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException({ code: "ADMIN_IDENTITY_SEARCH_UNAVAILABLE", message: "Identity search unavailable. Retry or search by account ID." });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async resolve(profiles: Profile[]): Promise<Map<string, AdminIdentity>> {
    const result = new Map<string, AdminIdentity>();
    const missing = new Set<string>();
    for (const profile of profiles) {
      const id = profile.clerkUserId;
      const cached = profile.status === "deleted" ? undefined : this.cache.get(id);
      const remote = cached && cached.expiresAt > this.now() ? cached.value : undefined;
      const identity = {
        displayName: text(profile.displayName) || remote?.displayName || "",
        emailMasked: maskEmail(text(profile.email) || null) || remote?.emailMasked || null,
      };
      result.set(id, identity);
      if ((!identity.displayName || !identity.emailMasked) && !remote && profile.status !== "deleted" && /^user_[a-zA-Z0-9]+$/.test(id)) missing.add(id);
    }
    const ids = [...missing];
    // Pagination limits each caller to 100 identities; no per-row upstream requests.
    for (let offset = 0; offset < ids.length; offset += 100) {
      const batch = ids.slice(offset, offset + 100);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const rows = await Promise.race([
          this.lookup(batch),
          new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Identity lookup timed out")), 3_000); }),
        ]);
        for (const id of batch) {
          const user = rows.find(row => row.id === id);
          const email = user?.emailAddresses.find(row => row.id === user.primaryEmailAddressId)?.emailAddress;
          const value: AdminIdentity = {
            displayName: user ? [text(user.firstName), text(user.lastName)].filter(Boolean).join(" ") || text(user.username) : "",
            emailMasked: maskEmail(email || null),
          };
          this.cache.delete(id);
          this.cache.set(id, { value, expiresAt: this.now() + (user ? 60_000 : 10_000) });
          const local = result.get(id)!;
          result.set(id, { displayName: local.displayName || value.displayName, emailMasked: local.emailMasked || value.emailMasked });
        }
      } catch {
        // Keep local metadata readable if Clerk is unavailable. No raw identity/error logging.
        for (const id of batch) this.cache.set(id, { value: { displayName: "", emailMasked: null }, expiresAt: this.now() + 5_000 });
      } finally {
        if (timer) clearTimeout(timer);
        while (this.cache.size > 1_000) this.cache.delete(this.cache.keys().next().value!);
      }
    }
    return result;
  }
}
