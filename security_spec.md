# CalcuRank Audit Suite — Security Rules Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every path not explicitly matched is denied for both read and write.
2. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Path Variable Hardening**: Single-document operations validate `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. **Master Gate RBAC**: Sub-resources under `/auditEngagements/{engagementId}/...` derive membership and role synchronously from the parent engagement's `memberRoles` map via `get()`. Revoking a member immediately revokes access to all sub-collections.
5. **Independent Review Segregation of Duties**: When `requireIndependentReview == true`, no preparer can approve or sign off their own working paper (`reviewedByUid != preparedByUid` and `approvedByUid != preparedByUid`), and only `partner`, `manager`, or `reviewer` roles can transition to `Reviewed`, `Approved`, or `Locked`.
6. **Terminal State Locking**: Once a working paper is `Locked` or an engagement is `Completed`, unauthorized edits are rejected; only a Partner/Owner can manage terminal locks.
7. **Immutable Audit Trail**: `/auditLogs/{logId}` is strictly append-only (`allow update, delete: if false;`) and enforces `actorUid == request.auth.uid`.
8. **Evidence Integrity**: Evidence metadata enforces 64-character SHA-256 hash immutability and `< 10,485,760` byte limits.
9. **Owner Site Config**: `/siteConfig/public` is publicly readable and writable strictly by verified owner (`muhusman074@gmail.com` or `muw6634@gmail.com`).

## 2. "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/u1` or `/auditEngagements/eng1`.
2. Cross-user read of `/users/alice` by authenticated user `bob`.
3. Shadow-field injection (`{ isAdmin: true }`) on `/users/alice` update.
4. Forged `ownerUid` on `/auditClients/cl1` create (`ownerUid: "victim"`).
5. Oversized ID poisoning (`1500`-char document ID or invalid characters `../etc`).
6. Self-approval bypass: preparer (`senior1`) setting `reviewStatus: "Approved"` on `/workpapers/A-1` when `requireIndependentReview == true`.
7. Module bypass: writing `modules/leadSchedules` or `modules/reports` to bypass workpaper sign-off rules.
8. Read-only client collaborator (`client_readonly`) attempting to create a finding or edit a workpaper.
9. Evidence SHA-256 tampering on update or exceeding `10485760` bytes on create.
10. Audit trail tampering: updating or deleting an existing `/auditLogs/{logId}` record, or spoofing `actorUid`.
11. Unverified email spoofing: setting `email: "muhusman074@gmail.com"` with `email_verified: false` to mutate `/siteConfig/public`.
12. Query scraping: non-member running a list query on `/auditEngagements` without membership in `resource.data.memberUids`.
