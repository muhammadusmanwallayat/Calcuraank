"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} = require("@firebase/rules-unit-testing");

const PROJECT_ID = "gen-lang-client-0350460940";
const DATABASE_ID = "ai-studio-android-calcuran-f3c4c97c-1716-4624-af5e-3c71fa686175";

let testEnv;

function recentTs(offsetMs = -1000) {
  return new Date(Date.now() + offsetMs);
}

test.before(async () => {
  const [host, portStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      databaseId: DATABASE_ID,
      rules: fs.readFileSync("firestore.rules", "utf8"),
      host,
      port: Number(portStr)
    }
  });
});

test.after(async () => {
  if (testEnv) await testEnv.cleanup();
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
});

test("unauthenticated users are denied read/write across all user collections", async () => {
  const anonDb = testEnv.unauthenticatedContext().firestore(DATABASE_ID);
  await assertFails(anonDb.doc("users/alice").get());
  await assertFails(
    anonDb.doc("users/alice").set({
      uid: "alice",
      preferredCurrency: "USD",
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );
  await assertFails(anonDb.doc("users/alice/reports/r1").get());
  await assertFails(anonDb.doc("users/alice/membership/status").get());
});

test("owner can create, read, and update valid profile while cross-user and tampered timestamp access fails", async () => {
  const aliceDb = testEnv.authenticatedContext("alice", { email: "alice@example.com", email_verified: true }).firestore(DATABASE_ID);
  const bobDb = testEnv.authenticatedContext("bob", { email: "bob@example.com", email_verified: true }).firestore(DATABASE_ID);

  await assertSucceeds(
    aliceDb.doc("users/alice").set({
      uid: "alice",
      email: "alice@example.com",
      displayName: "Alice",
      preferredCurrency: "PKR",
      numberFormat: "auto",
      theme: "dark",
      favoriteTools: ["/tools/loan-calculator/"],
      recentTools: ["/tools/loan-calculator/"],
      checklistTasks: ["robots_verified"],
      customDomain: "https://calcurank.com",
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );

  await assertSucceeds(aliceDb.doc("users/alice").get());
  await assertFails(bobDb.doc("users/alice").get());
  await assertFails(bobDb.doc("users/alice").update({ preferredCurrency: "EUR", updatedAt: recentTs() }));
  await assertSucceeds(aliceDb.doc("users/alice").update({ preferredCurrency: "EUR", updatedAt: recentTs() }));

  // Reject future tampered timestamp
  await assertFails(aliceDb.doc("users/alice").update({ preferredCurrency: "GBP", updatedAt: recentTs(60000) }));

  // Reject unexpected extra fields & uid mutation
  await assertFails(aliceDb.doc("users/alice").update({ isAdmin: true, updatedAt: recentTs() }));
  await assertFails(aliceDb.doc("users/alice").update({ uid: "bob", updatedAt: recentTs() }));
});

test("owner CRUD on reports & notifications succeeds while forged owner fails", async () => {
  const aliceDb = testEnv.authenticatedContext("alice").firestore(DATABASE_ID);
  const bobDb = testEnv.authenticatedContext("bob").firestore(DATABASE_ID);

  await assertSucceeds(
    aliceDb.doc("users/alice/reports/rep1").set({
      ownerUid: "alice",
      title: "PKR Home Loan Plan",
      calculatorType: "loan",
      calculatorSlug: "/tools/loan-calculator/",
      currency: "PKR",
      locale: "en-US",
      primaryLabel: "Total Interest",
      primaryValue: "PKR 82,450",
      inputsSummary: "Amount=250000, APR=12, Years=5",
      notes: "Conservative scenario",
      fxAttribution: "Active Currency: PKR (Inputs entered directly in PKR)",
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );

  await assertFails(bobDb.doc("users/alice/reports/rep1").get());
  await assertFails(bobDb.doc("users/alice/reports/rep1").delete());
  await assertFails(
    aliceDb.doc("users/alice/reports/rep_forged").set({
      ownerUid: "bob",
      title: "Spoof",
      calculatorType: "loan",
      currency: "USD",
      primaryValue: "$100",
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );
  await assertSucceeds(aliceDb.doc("users/alice/reports/rep1").update({ title: "Updated Loan Plan", updatedAt: recentTs() }));
  await assertSucceeds(aliceDb.doc("users/alice/reports/rep1").delete());

  // Notifications
  await assertSucceeds(
    aliceDb.doc("users/alice/notifications/n1").set({
      ownerUid: "alice",
      title: "Pending Review",
      body: "Workpaper A-1 is awaiting independent sign-off.",
      severity: "warning",
      read: false,
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );
  await assertFails(bobDb.doc("users/alice/notifications/n1").get());
  await assertSucceeds(aliceDb.doc("users/alice/notifications/n1").update({ read: true, updatedAt: recentTs() }));
});

test("membership privilege escalation & support request tampering are denied", async () => {
  const aliceDb = testEnv.authenticatedContext("alice").firestore(DATABASE_ID);
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore(DATABASE_ID).doc("users/alice/membership/status").set({
      tier: "free",
      status: "inactive",
      provider: "none"
    });
  });

  await assertSucceeds(aliceDb.doc("users/alice/membership/status").get());
  await assertFails(aliceDb.doc("users/alice/membership/status").set({ tier: "pro", status: "active", provider: "forged" }));
  await assertFails(aliceDb.doc("users/alice/membership/status").delete());

  await assertSucceeds(
    aliceDb.doc("users/alice/supportRequests/req1").set({
      ownerUid: "alice",
      name: "Alice",
      email: "alice@example.com",
      topic: "Currency Engine",
      message: "Need help checking PKR formatting.",
      status: "submitted",
      createdAt: recentTs()
    })
  );
  await assertFails(aliceDb.doc("users/alice/supportRequests/req1").update({ status: "resolved" }));
  await assertFails(aliceDb.doc("users/alice/supportRequests/req1").delete());
});

test("audit suite blocks modules/leadSchedules & modules/reports bypass, enforces workpapers RBAC & collaborator queries", async () => {
  const partnerDb = testEnv.authenticatedContext("partner1", { email: "partner@firm.com", email_verified: true }).firestore(DATABASE_ID);
  const reviewerDb = testEnv.authenticatedContext("reviewer1", { email: "rev@firm.com", email_verified: true }).firestore(DATABASE_ID);
  const seniorDb = testEnv.authenticatedContext("senior1", { email: "senior@firm.com", email_verified: true }).firestore(DATABASE_ID);
  const clientRoDb = testEnv.authenticatedContext("client1", { email: "cfo@client.com", email_verified: true }).firestore(DATABASE_ID);
  const outsiderDb = testEnv.authenticatedContext("outsider1", { email: "other@evil.com", email_verified: true }).firestore(DATABASE_ID);

  await assertSucceeds(
    partnerDb.doc("auditClients/cl1").set({
      ownerUid: "partner1",
      legalName: "Alpha Manufacturing Ltd",
      reportingCurrency: "PKR",
      memberRoles: { partner1: "partner", senior1: "senior" },
      memberUids: ["partner1", "senior1"],
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );

  await assertSucceeds(
    partnerDb.doc("auditEngagements/eng1").set({
      ownerUid: "partner1",
      clientId: "cl1",
      engagementNumber: "AUD-2025-01",
      title: "FY2025 Statutory Audit",
      engagementType: "statutory",
      auditPeriod: "FY2025",
      status: "Fieldwork",
      requireIndependentReview: true,
      completionBlocked: true,
      memberRoles: {
        partner1: "partner",
        reviewer1: "reviewer",
        senior1: "senior",
        client1: "client_readonly"
      },
      memberUids: ["partner1", "reviewer1", "senior1", "client1"],
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );

  // Collaborator queries (array-contains on memberUids) succeed for collaborators and fail for outsider
  await assertSucceeds(seniorDb.collection("auditClients").where("memberUids", "array-contains", "senior1").get());
  await assertSucceeds(reviewerDb.collection("auditEngagements").where("memberUids", "array-contains", "reviewer1").get());
  await assertFails(outsiderDb.collection("auditEngagements").where("memberUids", "array-contains", "senior1").get());

  // CRITICAL SECURITY FIX: Attempting to write leadSchedules or reports into modules/ to bypass review signoff MUST FAIL
  await assertFails(
    seniorDb.doc("auditEngagements/eng1/modules/leadSchedules").set({
      data: [{ code: "A-1", reviewStatus: "Approved" }],
      updatedAt: recentTs()
    })
  );
  await assertFails(
    seniorDb.doc("auditEngagements/eng1/modules/reports").set({
      data: [{ status: "Final" }],
      updatedAt: recentTs()
    })
  );

  // Valid generic module (e.g. materiality) succeeds for senior
  await assertSucceeds(
    seniorDb.doc("auditEngagements/eng1/modules/materiality").set({
      data: { overall: 500000 },
      updatedAt: recentTs()
    })
  );

  // Authoritative workpapers/{code}: Senior can mark Prepared, CANNOT approve; Partner CANNOT self-approve; Reviewer CAN approve
  await assertSucceeds(
    seniorDb.doc("auditEngagements/eng1/workpapers/A-1").set({
      code: "A-1",
      reviewStatus: "Prepared",
      preparedByUid: "senior1",
      openingBalance: 1000,
      adjustments: 250,
      closingBalance: 1250,
      updatedAt: recentTs()
    })
  );
  await assertFails(
    seniorDb.doc("auditEngagements/eng1/workpapers/A-1").set({
      code: "A-1",
      reviewStatus: "Approved",
      preparedByUid: "senior1",
      reviewedByUid: "reviewer1",
      updatedAt: recentTs()
    })
  );
  await assertFails(
    partnerDb.doc("auditEngagements/eng1/workpapers/B-1").set({
      code: "B-1",
      reviewStatus: "Approved",
      preparedByUid: "partner1",
      reviewedByUid: "partner1",
      updatedAt: recentTs()
    })
  );
  await assertSucceeds(
    reviewerDb.doc("auditEngagements/eng1/workpapers/A-1").set({
      code: "A-1",
      reviewStatus: "Approved",
      preparedByUid: "senior1",
      reviewedByUid: "reviewer1",
      updatedAt: recentTs()
    })
  );

  // Client Read-Only denied writes
  await assertSucceeds(clientRoDb.doc("auditEngagements/eng1").get());
  await assertFails(
    clientRoDb.doc("auditEngagements/eng1/workpapers/A-1").set({
      reviewStatus: "Prepared",
      preparedByUid: "client1",
      updatedAt: recentTs()
    })
  );

  // Completion blocker
  await assertFails(
    partnerDb.doc("auditEngagements/eng1").update({
      status: "Completed",
      completionBlocked: true,
      updatedAt: recentTs()
    })
  );

  // Immutable raw dataset & append-only auditLogs
  await assertSucceeds(
    partnerDb.doc("auditEngagements/eng1/datasets/tb_raw_1").set({
      uploadedByUid: "partner1",
      fileName: "tb.xlsx",
      createdAt: recentTs()
    })
  );
  await assertFails(partnerDb.doc("auditEngagements/eng1/datasets/tb_raw_1").update({ fileName: "tampered.xlsx" }));

  await assertSucceeds(
    partnerDb.doc("auditEngagements/eng1/auditLogs/log1").set({
      actorUid: "partner1",
      action: "TB_IMPORTED",
      module: "trial_balance",
      summary: "Imported original trial balance",
      timestamp: recentTs()
    })
  );
  await assertFails(
    partnerDb.doc("auditEngagements/eng1/auditLogs/log_forged").set({
      actorUid: "reviewer1",
      action: "FORGED",
      module: "trial_balance",
      summary: "Spoof",
      timestamp: recentTs()
    })
  );
  await assertFails(partnerDb.doc("auditEngagements/eng1/auditLogs/log1").update({ summary: "Edited history" }));
  await assertFails(partnerDb.doc("auditEngagements/eng1/auditLogs/log1").delete());
});

test("invitations & evidence SHA-256 / 10MB byte boundary enforcement", async () => {
  const partnerDb = testEnv.authenticatedContext("partner1", { email: "partner@firm.com", email_verified: true }).firestore(DATABASE_ID);
  const inviteeDb = testEnv.authenticatedContext("invitee1", { email: "colleague@firm.com", email_verified: true }).firestore(DATABASE_ID);
  const strangerDb = testEnv.authenticatedContext("stranger1", { email: "stranger@firm.com", email_verified: true }).firestore(DATABASE_ID);

  await assertSucceeds(
    partnerDb.doc("auditEngagements/eng2").set({
      ownerUid: "partner1",
      clientId: "cl2",
      engagementNumber: "AUD-2025-02",
      title: "Tax Compliance",
      engagementType: "compliance",
      auditPeriod: "FY2025",
      status: "Planning",
      requireIndependentReview: true,
      memberRoles: { partner1: "partner" },
      memberUids: ["partner1"],
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );

  // Partner creates Pending invitation
  await assertSucceeds(
    partnerDb.doc("auditEngagements/eng2/invitations/inv1").set({
      invitedByUid: "partner1",
      invitedEmail: "colleague@firm.com",
      collaboratorUid: "",
      role: "senior",
      status: "Pending",
      expiresAt: "2026-12-31T00:00:00Z",
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );

  // Invited user can read & accept, stranger cannot
  await assertSucceeds(inviteeDb.doc("auditEngagements/eng2/invitations/inv1").get());
  await assertFails(strangerDb.doc("auditEngagements/eng2/invitations/inv1").get());
  await assertFails(strangerDb.doc("auditEngagements/eng2/invitations/inv1").update({ status: "Accepted", updatedAt: recentTs() }));
  await assertSucceeds(
    inviteeDb.doc("auditEngagements/eng2/invitations/inv1").update({
      status: "Accepted",
      respondedByUid: "invitee1",
      updatedAt: recentTs()
    })
  );

  // Evidence sizeBytes exact < 10*1024*1024 (10485760) & sha256 validation
  const validSha = "a".repeat(64);
  await assertSucceeds(
    partnerDb.doc("auditEngagements/eng2/evidence/ev1").set({
      engagementId: "eng2",
      workpaperCode: "A-1",
      uploadedByUid: "partner1",
      fileName: "bank_confirm.pdf",
      storagePath: "engagements/eng2/attachments/partner1/123_bank_confirm.pdf",
      sizeBytes: 10485759,
      mimeType: "application/pdf",
      sha256: validSha,
      version: 1,
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );
  // Exact 10485760 fails (< 10485760)
  await assertFails(
    partnerDb.doc("auditEngagements/eng2/evidence/ev_too_big").set({
      engagementId: "eng2",
      workpaperCode: "A-1",
      uploadedByUid: "partner1",
      fileName: "huge.pdf",
      storagePath: "engagements/eng2/attachments/partner1/huge.pdf",
      sizeBytes: 10485760,
      mimeType: "application/pdf",
      sha256: validSha,
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );
  // Tampering sha256 on update fails
  await assertFails(
    partnerDb.doc("auditEngagements/eng2/evidence/ev1").update({
      sha256: "b".repeat(64),
      updatedAt: recentTs()
    })
  );
});

test("siteConfig/public allows public read and restricts writes strictly to verified owner muhusman074@gmail.com", async () => {
  const anonDb = testEnv.unauthenticatedContext().firestore(DATABASE_ID);
  const nonOwnerDb = testEnv.authenticatedContext("user1", { email: "visitor@example.com", email_verified: true }).firestore(DATABASE_ID);
  const unverifiedOwnerDb = testEnv.authenticatedContext("owner_unverified", { email: "muhusman074@gmail.com", email_verified: false }).firestore(DATABASE_ID);
  const ownerDb = testEnv.authenticatedContext("owner_verified", { email: "muhusman074@gmail.com", email_verified: true }).firestore(DATABASE_ID);

  const validPayload = {
    ownerName: "Muhammad Usman",
    ownerEmail: "muhusman074@gmail.com",
    seoDefaultTitleSuffix: "CalcuRank",
    seoDefaultDescription: "Precision financial & audit tools.",
    googleSiteVerification: "gsc-token-12345",
    announcementEnabled: true,
    announcementText: "All 24 calculators & Audit Suite updated.",
    featuredToolSlug: "/tools/currency-converter/",
    auditSuiteNotice: "",
    auditSuiteMaintenance: false,
    updatedByEmail: "muhusman074@gmail.com",
    updatedAt: recentTs()
  };

  await assertFails(anonDb.doc("siteConfig/public").set(validPayload));
  await assertFails(nonOwnerDb.doc("siteConfig/public").set(validPayload));
  await assertFails(unverifiedOwnerDb.doc("siteConfig/public").set(validPayload));
  await assertFails(ownerDb.doc("siteConfig/private").set(validPayload));

  await assertSucceeds(ownerDb.doc("siteConfig/public").set(validPayload));
  await assertSucceeds(ownerDb.doc("siteConfig/public").update({ announcementText: "Updated banner text", updatedAt: recentTs() }));
  await assertFails(ownerDb.doc("siteConfig/public").update({ arbitraryScript: "<script>alert(1)</script>", updatedAt: recentTs() }));

  await assertSucceeds(anonDb.doc("siteConfig/public").get());
  await assertSucceeds(nonOwnerDb.doc("siteConfig/public").get());
  await assertFails(ownerDb.doc("siteConfig/public").delete());
});

test("Locked workpaper protection, email_verified enforcement, and findings validation work strictly", async () => {
  const partnerDb = testEnv.authenticatedContext("partner1", { email: "partner@firm.com", email_verified: true }).firestore(DATABASE_ID);
  const reviewerDb = testEnv.authenticatedContext("reviewer1", { email: "rev@firm.com", email_verified: true }).firestore(DATABASE_ID);
  const seniorDb = testEnv.authenticatedContext("senior1", { email: "senior@firm.com", email_verified: true }).firestore(DATABASE_ID);
  const unverifiedPartnerDb = testEnv.authenticatedContext("partner_unv", { email: "unv@firm.com", email_verified: false }).firestore(DATABASE_ID);

  // Unverified email user cannot create Audit Suite engagements
  await assertFails(
    unverifiedPartnerDb.doc("auditEngagements/eng_unv").set({
      ownerUid: "partner_unv",
      clientId: "cl1",
      engagementNumber: "AUD-UNV",
      title: "Unverified Test",
      engagementType: "statutory",
      auditPeriod: "FY2025",
      status: "Planning",
      requireIndependentReview: true,
      memberRoles: { partner_unv: "partner" },
      memberUids: ["partner_unv"],
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );

  await assertSucceeds(
    partnerDb.doc("auditEngagements/eng_lock").set({
      ownerUid: "partner1",
      clientId: "cl1",
      engagementNumber: "AUD-LOCK-1",
      title: "Lock & Finding Check",
      engagementType: "statutory",
      auditPeriod: "FY2025",
      status: "Fieldwork",
      requireIndependentReview: true,
      memberRoles: { partner1: "partner", reviewer1: "reviewer", senior1: "senior" },
      memberUids: ["partner1", "reviewer1", "senior1"],
      createdAt: recentTs(),
      updatedAt: recentTs()
    })
  );

  // Reviewer locks workpaper A-1 (prepared by senior1) -> Senior cannot overwrite Locked workpaper
  await assertSucceeds(
    reviewerDb.doc("auditEngagements/eng_lock/workpapers/A-1").set({
      code: "A-1",
      reviewStatus: "Locked",
      preparedByUid: "senior1",
      reviewedByUid: "reviewer1",
      updatedAt: recentTs()
    })
  );
  await assertFails(
    seniorDb.doc("auditEngagements/eng_lock/workpapers/A-1").set({
      code: "A-1",
      reviewStatus: "Prepared",
      preparedByUid: "senior1",
      updatedAt: recentTs()
    })
  );

  // Findings validation accepts valid CCCE finding and rejects invalid riskClassification
  await assertSucceeds(
    seniorDb.doc("auditEngagements/eng_lock/findings/fnd1").set({
      findingCode: "FND-01",
      title: "Inventory NRV exception",
      auditArea: "Inventories (C-1)",
      riskClassification: "Medium",
      resolutionStatus: "Open",
      financialImpact: 2000000,
      updatedAt: recentTs()
    })
  );
  await assertFails(
    seniorDb.doc("auditEngagements/eng_lock/findings/fnd_bad").set({
      findingCode: "FND-BAD",
      title: "Invalid risk level",
      riskClassification: "Catastrophic",
      updatedAt: recentTs()
    })
  );
});
