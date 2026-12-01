# ONEPOINT payment and payout server

Current release preparation: 2026-12-01. Live charging and bank transfers remain disabled. No real payment or transfer has been performed. Ordinary platform deployment uses platform_index and never needs a payment secret.

## Verification

Use Node.js 22. Run npm ci and npm test in functions. Run npm test in security-tests with Java 21 to exercise actual Firestore/Storage rules and workflow transactions against isolated demo emulators. No production users or lessons are test fixtures.

Completion is a shared workflow for paid and unpaid lessons: a valid scheduled end must have passed; the coach requests confirmation; the student confirms or disputes. Confirmation awards once, frees booking resources, and marks a verified paid record ready for settlement. Pausing new charges does not stop refunds or reconciliation. Payment mode and key prefixes must match.

## Payment setup after keys are issued

1. Obtain matching Toss test client and secret keys. Never put secrets in Dart, Firestore, Git, command arguments, or chat.
2. Register TOSS_PAYMENT_SECRET_KEY through the Firebase CLI secure prompt: security-tests/node_modules/.bin/firebase.cmd functions:secrets:set TOSS_PAYMENT_SECRET_KEY --project onlyonepoint-lesson.
3. Review tool/deploy-commerce.ps1 -Kind payments -Mode test -PlanOnly. This stages curated exports and performs no cloud mutation.
4. Approve config/commerce-policy.json only after the owner decides the refund rules and payout cadence. Fill effectiveOn, mark status approved and approvalRequired false, regenerate public pages with node tool/generate-public-policies.mjs, and publish them before live activation.
5. Deploy the test entry point with a matching public ClientKey. Deployment defaults to inactive. The operator can use -Activate in test mode for merchant testing while the financial policy remains a draft; live mode requires the approved and published policy. The separate test feature flag stays off until the deployed test checkout has been verified.
6. For live mode, complete the PG contract, supply live keys, and set private commerce_settings/active: matching policyVersion, policyApprovedAt (server timestamp), contractVerified true, paymentsEnabled true. The service requires all gates; public client flags alone cannot enable real charges. Payment acceptance records the policy version and amount server-side.
7. Test approval, replay, transport timeout/reconciliation, cancellation, full/partial refund, student confirmation and coupon funding with the actual merchant test account before live use.

The public feature flags are paymentTestEnabled and paymentLiveEnabled. The live flag is for live mode only. Keep both false during preparation, and keep lessonTestModeEnabled true for the currently authorized unpaid testing. Server parameters and private commerce settings are separate from these UI flags.

Old TOSS_TEST_CLIENT_KEY / TOSS_TEST_SECRET_KEY names have been replaced before any key registration by TOSS_PAYMENT_CLIENT_KEY / TOSS_PAYMENT_SECRET_KEY. No existing real keys were migrated.

## Payout setup after a separate payout contract

Toss payout v2 uses API individual keys (test_sk_ or live_sk_) and a 64-hex security key. Widget gsk keys cannot be used. Store TOSS_PAYOUT_SECRET_KEY and TOSS_PAYOUT_SECURITY_KEY in Secret Manager through separate secure CLI prompts. No bank account details are stored in the client or payout ledger.

Register sellers through the contracted Toss merchant workflow/API, using the canonical refSellerId shown in the admin payment detail. Complete seller KYC there. The admin links a provider-verified seller ID to an active approved coach; this does not accept a caller-supplied bank account.

Review tool/deploy-commerce.ps1 -Kind payouts -Mode test -PlanOnly. Deploying the payout entry point defaults to disabled; it is intentionally not part of the normal platform deploy. Before activation, configure private commerce_settings/active with the approved policy version, contract verification, payoutsEnabled true and reviewed payoutHoldDays (integer 0?30). Reauthenticate the administrator within five minutes of payout actions.

Payouts require student-confirmed completion, ended schedule, elapsed hold, no refund/dispute, approved seller and the server ledger amount. An ambiguous request is reconciled rather than posted again, even after idempotency expiry. Only a provider-verified failed attempt may receive a new recorded attempt; unknown outcomes never permit a blind retry. Provider COMPLETED is required for paid status and paid totals. Scheduled reconciliation never submits payouts automatically. Operators execute the agreed weekly cadence after review; the draft is seven days after confirmation and weekly review, not an active financial policy.

Refunds are blocked while a transfer is processing or completed. External merchant-console refunds or post-payout adjustments require operator reconciliation. A provider timeout before a payout ID is known may require manual lookup and reconcileCoachPayout with that verified provider ID. No automatic assumption of failure is made.

## Release limits

Real PG approval/refund, real payout, Apple signing/APNs, native social login and physical-device deep-link testing remain pending external setup. Static tests and emulators do not establish production merchant readiness. The public policies currently describe the prelaunch service truthfully; privacy retention/overseas processing details and business-registration disclosures must be finalized before paid launch.

Official references: https://docs.tosspayments.com/guides/v2/payouts and https://docs.tosspayments.com/reference/additional.
