# RMNCAH Backend

Backend API for the RMNCAH platform, providing shared platform services and two major programme domains:

- **MPDSR** — Maternal and Perinatal Death Surveillance and Response.
- **EmONC** — Emergency Obstetric and Newborn Care mentorship and training.

This repository contains the NestJS API, TypeORM entities and migrations, authentication and authorization, workflow services, scheduled processing, and API documentation.

> **Documentation note:** This README describes the agreed architecture and workflows recorded for this project. The live API contract is exposed by Swagger at `/api/docs` (when Swagger is enabled). Always use the current controllers, DTOs, guards, and Swagger output as the authority for exact endpoint paths and request/response schemas. Do not treat conceptual workflow descriptions as proof that every optional feature is deployed or enabled.

## Table of contents

1. [Technology stack](#technology-stack)
2. [Architecture](#architecture)
3. [Repository layout](#repository-layout)
4. [Getting started](#getting-started)
5. [Environment configuration](#environment-configuration)
6. [Database and migrations](#database-and-migrations)
7. [Shared platform services](#shared-platform-services)
8. [Authentication and account lifecycle](#authentication-and-account-lifecycle)
9. [Authorization, roles, and organizational scope](#authorization-roles-and-organizational-scope)
10. [MPDSR module](#mpdsr-module)
11. [EmONC module](#emonc-module)
12. [Files, notifications, and scheduled work](#files-notifications-and-scheduled-work)
13. [Audit trail](#audit-trail)
14. [API documentation](#api-documentation)
15. [Testing and quality checks](#testing-and-quality-checks)
16. [Security considerations](#security-considerations)
17. [Production deployment checklist](#production-deployment-checklist)
18. [Development conventions](#development-conventions)

## Technology stack

| Concern | Technology |
|---|---|
| Runtime | Node.js |
| Language | TypeScript |
| Backend framework | NestJS |
| Persistence | MySQL |
| ORM | TypeORM |
| Validation | class-validator, class-transformer, NestJS `ValidationPipe` |
| Authentication | JWT access tokens and refresh-token sessions |
| Password hashing | Argon2id |
| API documentation | Swagger / OpenAPI |
| Scheduled processing | NestJS Schedule |
| HTTP security | Helmet and configured CORS |
| Testing | Vitest and NestJS testing utilities |

The project is configured to use explicit TypeORM migrations. Entity synchronization and automatic migration execution are disabled in the application configuration:

```text
synchronize: false
migrationsRun: false
```

This is intentional. Database schema changes must be reviewed and applied through controlled migrations.

## Architecture

The backend is a modular NestJS application. Shared platform capabilities are reused by MPDSR and EmONC, while each domain owns its own business rules and data.

```text
React / Web client
       |
       | HTTPS + JSON
       v
NestJS API (/api)
       |
       +-- Authentication and sessions
       +-- Users, roles, permissions and organization assignments
       +-- Shared reference data and infrastructure
       |
       +-- MPDSR domain
       |     +-- Cases and case details
       |     +-- Reviews and contributing factors
       |     +-- Recommendations and assignments
       |     +-- Evidence, approvals and closure
       |     +-- Escalations, notifications and reports
       |
       +-- EmONC domain
       |     +-- Mentors, mentees and invitations
       |     +-- Cohorts and cohort membership
       |     +-- Training modules and sections
       |     +-- Learning materials and content library
       |     +-- Sessions, assessments and progress
       |     +-- Feedback, challenges and site assessments
       |
       +-- Shared audit trail
       +-- File storage
       +-- Scheduled/background processing
       |
       +--------------------+
       |                    |
       v                    v
     MySQL            Private file storage
```

### Architectural boundaries

- Shared identity, authentication, role and organization records must not be duplicated inside MPDSR or EmONC.
- MPDSR owns maternal/perinatal case surveillance and response workflows.
- EmONC owns mentorship, training, learning and competency workflows.
- A domain should use shared services through NestJS providers or explicit service interfaces rather than directly changing another domain's tables.
- MySQL is the durable source of truth for application records.
- Uploaded evidence and learning files should be stored through the configured file-storage service; database records retain metadata and storage references.

## Repository layout

The exact tree evolves as features are added. The following is a conceptual guide to the main areas:

```text
src/
├── auth/                   # Login, JWT, sessions, invitations and password flows
├── common/                 # Exception filter, response interceptor, shared DTOs and utilities
├── config/                 # Environment validation and configuration
├── database/               # TypeORM data source, migrations and seeds
├── shared/
│   ├── users/              # Shared user lifecycle and profile management
│   ├── user-organization-assignments/  # Where each user holds which role
│   ├── rbac/               # Roles, permissions, role-permissions and authorization guard
│   ├── invitations/        # Account invitations
│   ├── email/              # Email delivery
│   ├── file-storage/       # Private file storage
│   └── audit/              # Shared audit trail
├── locations/              # Counties, sub-counties and related reference data
├── facilities/             # Facilities and community units
├── mpdsr/
│   ├── cases/
│   ├── reviews/
│   ├── contributing-factors/
│   ├── causes-of-death/
│   ├── recommendations/
│   ├── recommendation-assignments/
│   ├── recommendation-activities/
│   ├── approvals/
│   ├── recommendation-escalations/
│   ├── notifications/
│   ├── reports/
│   └── ...
├── emonc/
│   ├── cohorts/
│   ├── mentors/
│   ├── mentees/
│   ├── learning/
│   ├── training/
│   ├── progress/
│   ├── assessments/
│   ├── feedback/
│   └── ...
├── app.module.ts
└── main.ts

test/                       # End-to-end tests
```

Use the actual source tree when locating a service or controller; this section is an orientation map, not a promise that every folder name above is identical in the current checkout.

## Getting started

### Prerequisites

Install and configure:

- A supported Node.js release compatible with the repository.
- npm.
- MySQL 8.x (the project has been developed against MySQL 8.4).
- Git.

### Install dependencies

```bash
npm install
```

Native modules (`argon2`, `bcrypt`) need their install scripts approved; the approvals are recorded under `allowScripts` in `package.json`.

### Configure the environment

Create a local environment file using the variable names and requirements in `src/config/env.validation.ts` and the configuration modules. Do not copy production secrets into development files or commit `.env` files.

At minimum, configure the database connection and the required frontend origin (`FRONTEND_URL`). Configure any mail, file-storage, JWT, and other provider settings required by the enabled modules.

### Set up the database

Before running setup, make sure that:

- `.env` is filled in (see `.env.example`).
- MySQL is running. The `DB_USERNAME` account must be allowed to create `DB_NAME`, unless the database already exists.
- File storage (`STORAGE_*`) is running. The module seed uploads the curriculum PDFs to it, so the source PDFs must be present.
- Dependencies, including development dependencies, are installed. The setup scripts build the project.

Create the database, apply migrations and load the reference data:

```bash
npm run db:setup
```

It stops at the first failing step and can be run again on an existing database.

Then create the first system administrator (interactive, once per database):

```bash
npm run bootstrap:admin
```

### Build

```bash
npm run build
```

### Start the application

For development:

```bash
npm run start:dev
```

For production, use the start script defined in `package.json` against the compiled build; check the repository's actual script names before relying on them.

### Swagger

When Swagger is enabled and the API is running, it is exposed at:

```text
/api/docs
```

Swagger is enabled by default outside production and disabled in production unless `SWAGGER_ENABLED=true`.

The global API prefix is:

```text
/api
```

## Environment configuration

Environment validation is centralized in `src/config/env.validation.ts`. Review that schema and the relevant configuration services before adding or changing environment variables.

Known security, throttling and login-lockout settings include:

| Variable | Purpose | Current default / behavior |
|---|---|---|
| `FRONTEND_URL` | Primary frontend origin | Required by the current configuration |
| `CORS_ORIGINS` | Additional/explicit allowed frontend origins | Comma-separated allowlist when configured |
| `TRUST_PROXY` | Number of trusted proxy hops | Defaults to `0` / no proxy trust |
| `SWAGGER_ENABLED` | Turns Swagger on or off | On outside production, off in production unless `true` |
| `BODY_LIMIT` | Maximum JSON/urlencoded request body size | `100kb` |
| `THROTTLE_LIMIT` | Default requests allowed per window for routes without a stricter limit | `300` |
| `THROTTLE_TTL_SECONDS` | Length of the default throttling window | `60` |
| `LOGIN_MAX_FAILED_ATTEMPTS` | Failed attempts before account lockout | `5` |
| `LOGIN_ATTEMPT_WINDOW_MINUTES` | Failed-attempt window | `15` |
| `LOGIN_LOCKOUT_MINUTES` | Account lockout duration | `15` |

Other required variables depend on the active database, JWT, email, and file-storage configuration. Confirm the exact names in the source before deployment; do not invent values or commit secrets.

### Proxy configuration

`TRUST_PROXY` must reflect the real reverse-proxy/load-balancer topology. Trusting forwarded headers from untrusted clients can allow IP spoofing and undermine IP-based throttling and request logging.

### CORS

CORS should allow only known frontend origins. The current API configuration includes the organization-assignment header used by scoped requests:

```text
X-Organization-Assignment-ID
```

Review `src/main.ts` before changing allowed origins, headers, methods, or credential behavior.

## Database and migrations

TypeORM entities define the application model. Migrations define the actual database schema changes.

### Important configuration

```text
synchronize: false
migrationsRun: false
```

Do not enable automatic schema synchronization in production.

### Baseline migration

The earlier migrations could not build an empty database and were replaced by a generated baseline, followed by a migration that adds the `CHECK` constraints.

- A database created before the baseline must not run it directly. Back it up, confirm its schema matches, then mark the migrations as applied with TypeORM's `migration:run --fake`.
- TypeORM does not generate `CHECK` constraints for MySQL. Add them in a hand-written migration.
- A generated migration can hard-code the database name. Search for it and use `queryRunner.connection.options.database` instead.

### Inspect migrations

```bash
find src/database/migrations -maxdepth 1 -type f -name '*.ts' | sort
```

### Build before migration execution

The configured production migration path uses compiled JavaScript under `dist/database/migrations`. Build the project before running migrations through the repository's configured TypeORM data source.

Inspect the scripts in `package.json` and the data-source configuration to determine the exact migration command for the current branch.

### Migration workflow

1. Review the migration file and its `up` and `down` methods.
2. Confirm it matches the entity change.
3. Build the project.
4. Back up the target database.
5. Apply migrations in a controlled environment.
6. Verify the schema and application behavior.
7. Record the migration result in the deployment/change record.

Never run an unreviewed migration against production. Do not assume a migration has been applied merely because its TypeScript file exists.

## Shared platform services

### Users

MPDSR and EmONC use the same platform user identity. Domain-specific roles and permissions determine what a user can do within each module.

### Organizations

The platform uses organizational scope such as:

- County
- Sub-county
- Facility
- Community

PCN is not an organizational level in the active MPDSR organization hierarchy. The `PCN_COORDINATOR` role is a role-only assignment (`organizationLevel: null`) and must not be treated as a general case-data access grant. Its access is limited to the explicitly authorized escalation responsibilities.

### Roles and permissions

The RBAC implementation separates role assignments from permission definitions. Permissions are checked by guards/decorators and may be scoped to an organization assignment.

A user's active organization assignment is supplied for normal scoped MPDSR operations using:

```text
X-Organization-Assignment-ID
```

Do not bypass service-level organization checks merely because a route has an authenticated user or a permission guard.

## Authentication and account lifecycle

The platform does not expose public self-registration.

### Account lifecycle

The shared account lifecycle includes administrator-managed account creation, invitation acceptance, password setup, activation, login, refresh-token rotation and session revocation.

The standard platform invitation flow uses a time-limited, one-use token. The user follows the invitation link, sets a password and activates the pending account.

EmONC also has a domain-specific mentor invitation flow with invitation status/expiry and OTP verification before password setup and activation. Follow the relevant EmONC invitation service and controller for its exact sequence.

### Password security

- Password hashes use Argon2id.
- Password reset and invitation tokens are generated using cryptographically secure random values.
- Only token hashes are stored for the relevant invitation/reset workflows.
- Password reset links are short-lived and one-use.
- Refresh tokens are stored hashed and rotated as part of the session lifecycle.
- Passwords and raw tokens must never be written to logs or audit records.

The current password policy for password creation/reset/change requires a sufficiently long password with uppercase, lowercase, digit and special character, and no whitespace. Login validation may allow a lower minimum for compatibility with existing accounts; do not change login constraints without an explicit migration/compatibility decision.

### Login protection

The authentication implementation includes:

- Generic login errors to avoid revealing whether an account exists or is active.
- Comparable password-hashing work for unavailable accounts.
- Failed-login tracking and temporary account lockout.
- A second lockout check before session creation to reduce races with concurrent login attempts.
- Request throttling by IP and normalized email for relevant authentication endpoints.

Account lockout counters are persisted in MySQL. HTTP throttling is a separate control.

## Authorization, roles, and organizational scope

Authorization is enforced through authentication guards, permission checks, role rules and service-level scope validation.

### Platform administrator

`SYSTEM_ADMIN` is a platform-level administrative role. It is not an ordinary facility/county assignment.

### MPDSR roles

The MPDSR role model includes roles such as:

- `FACILITY_CHAIR`
- `FACILITY_REPORTER`
- `FACILITY_IN_CHARGE`
- `SUBCOUNTY_COORDINATOR`
- `COUNTY_SURVEILLANCE_LEAD`
- `CHA`
- `PCN_COORDINATOR`

`CHA` is the community role code. Do not replace it with `CHP`.

`FACILITY_IN_CHARGE` remains a valid role and must not be removed from seeds, mappings, assignment rules or authorization logic without an explicit new decision.

`PCN_COORDINATOR` is not a broad case-review role. Its role-only assignment is intended for the authorized escalation workflow.

### EmONC roles

The EmONC role model includes:

- `PROGRAM_LEAD` — manages the learning-module/content library and publication workflow.
- `COUNTY_MENTOR_RH` — manages mentor/mentee account administration within authorized county scope and handles relevant county-level oversight.
- `MENTOR` — manages assigned cohorts, training delivery, mentee progress and assessments.
- `MENTEE` — participates in training, accesses learning content, completes assessments and submits feedback.
- `SYSTEM_ADMIN` — platform-level technical administration.

The current project decision is that County RH (`COUNTY_MENTOR_RH`) handles mentor/mentee account creation and management; `PROGRAM_LEAD` should not be treated as the account-creation role.

### Authorization principles

- Apply least privilege.
- Check both permission and organizational scope.
- Do not infer access from a role name alone.
- Do not allow a PCN coordinator role to expose general case records.
- Keep EmONC permissions distinct from MPDSR permissions while reusing the shared role/permission infrastructure.
- Preserve audit history for privileged account, role and permission changes.

## MPDSR module

MPDSR supports the surveillance, review and response process for maternal and perinatal deaths and facility near-miss cases.

### Case capture

The reporter records the case notification and relevant details. The model supports maternal, perinatal and near-miss case detail types.

Important workflow rules:

- A provisional ICD-11 cause is required at notification for maternal/perinatal cases.
- The Chair's final cause is recorded separately from the reporter's provisional cause.
- Near-miss cases are facility-only.
- Do not introduce a Verbal Autopsy workflow.
- Do not add KHIS upload/KHIS-specific fields back into the case workflow without an explicit product decision.
- Case numbering follows the agreed format: `MPDSR-{mflCode}-{Nairobi year}-{6-digit sequence}`
- Drafts and submitted notifications must be treated differently. Saving a draft must not trigger review, assignment, deadline, escalation or submission notifications.

### Case statuses

The workflow uses statuses including:

- `DRAFT`
- `NOTIFIED`
- `UNDER_REVIEW`
- `REVIEW_COMPLETED`
- `RESPONSE_IN_PROGRESS`
- `REOPENED`
- `CLOSED`
- `VOIDED`

Use the status transition logic in the current service layer; do not update case status directly from a controller or bypass transition validation.

### Review workflow

The Chair leads the review process. Review work includes the review record, contributing factors, final cause and recommendations.

Key rules:

- Review contributing factors through the batch `contributingFactorIds` contract.
- An active factor is required before finalizing a review.
- Each active selected reporter factor must have an active recommendation.
- Factors added by the Chair are final and cannot be removed through the reporter-factor editing path.
- The final cause is distinct from the provisional cause entered during notification.
- Review completion moves the case into the response phase.

### Recommendations and assignments

Recommendations represent actions intended to address identified contributing factors.

Assignments may be made at county, sub-county, facility or community level. The expected role mapping includes:

| Assignment level | Expected responsible role |
|---|---|
| Community | `CHA` |
| Facility | `FACILITY_REPORTER` or `FACILITY_IN_CHARGE` |
| Sub-county | `SUBCOUNTY_COORDINATOR` |
| County | `COUNTY_SURVEILLANCE_LEAD` |

All assignments require acceptance, including facility and community assignments.

Reassignment supports the applicable active, pending-acceptance or declined states and retains the previous assignment relationship. Due date and classification must be preserved where the workflow requires it. Assignment duration is limited to the agreed maximum of six months.

### Evidence and verification

- Evidence is uploaded through the file-storage service.
- Supported evidence formats are PDF, JPEG and PNG.
- The current per-file size limit is 10 MB.
- A maximum of five evidence files is accepted for the relevant submission.
- Evidence is private and accessed through authorized/signed download mechanisms.
- A Facility Chair verifies completion.
- A user must not verify their own submission.
- A successful verification completes the relevant assignment and resolves the applicable overdue escalation.

### Closure

Case closure is controlled by the approvals workflow. A case may close only after all latest active recommendation assignments have reached the required `VERIFIED` state.

The old case-closure rejection pathway was removed. Do not reintroduce a `REJECTED` case-closure state or notification preference without an explicit product decision.

### Escalations and reminders

The escalation scheduler runs on the Nairobi time zone and evaluates recommendation assignment events. Current rules include acceptance reminders, unaccepted/declined assignment escalation and overdue escalation.

Escalation records use types such as:

- `UNACCEPTED`
- `OVERDUE`
- `DECLINED`

The active escalation status model includes `OPEN` and `RESOLVED`.

Notifications should use the shared notification/recipient infrastructure rather than relying on email alone. PCN coordinator recipient lookup must respect its role-only assignment model and must not require a facility organization assignment.

### Reports

MPDSR reporting and dashboard queries must enforce the requesting user's organizational scope. Do not expose county-wide or cross-county data solely because a user has an MPDSR role.

## EmONC module

EmONC supports mentorship and training for Emergency Obstetric and Newborn Care. It combines mentor-led cohorts, a shared learning library, training sessions, competency assessments, progress tracking, feedback and assessment workflows.

### Learning modules and content library

`PROGRAM_LEAD` manages the master learning content, including:

- Creating and updating learning modules.
- Organizing modules into ordered sections.
- Uploading and managing learning materials.
- Publishing modules for mentor use.
- Maintaining the content library.

Only published modules should be selectable for cohort training. Draft or archived content should not become available through ordinary mentor selection flows unless explicitly allowed by the service rules.

Learning resources may include supported materials such as documents, presentations and videos, subject to the file-storage and validation rules implemented by the module.

### Mentors and mentees

`COUNTY_MENTOR_RH` manages mentor and mentee account administration within the authorized county scope.

The EmONC mentor invitation flow includes invitation creation/resending, token acceptance, OTP delivery and verification, then password setup and account activation. Invitation tokens and OTP values are stored hashed. The invitation record tracks lifecycle status, expiry, attempts and relevant accepted/verified/completed timestamps.

Mentors work with their assigned mentees and cohorts. Mentees access their learning materials, participate in training and complete required assessments.

### Cohorts and cohort-module assignments

Mentors create and manage their cohorts, add/invite mentees, and select published modules from the learning library.

Cohort functionality includes:

- Cohort creation and management.
- Cohort membership.
- Assignment of selected training modules.
- Training session planning and recording.
- Cohort completion submission and review/approval workflow where enabled.

A cohort is not complete merely because its training sessions have been scheduled. Completion depends on the progress and competency requirements of the applicable mentees.

### Training sessions

Training sessions represent planned or completed learning activities. The module supports session types and statuses, and associates sessions with the appropriate cohort and participants.

Theory and practical training can take place at different times for each mentee. Preserve the distinction between the two components in attendance, assessment and progress records.

### Competency assessments and progress

Progress is tracked at mentee, module and section level. Theory and practical competency are independent assessment components.

The completion rules are:

- A required section is complete only when all required competency components have a passing/competent result.
- A mentee-module is complete only when all required sections are complete.
- A cohort can be submitted as complete only when every applicable mentee has completed the required selected modules.
- Never infer one mentee's completion from another mentee's progress.
- Preserve assessment attempts and reassessment history.

Assessment records should retain relevant dates, assessors, results, evidence and comments as supported by the current entities and DTOs.

### Transfers and continuity

When a mentee changes mentor or cohort, preserve the mentee's historical training and assessment information.

Cohort reassignment and individual mentee transfer must retain a reason and audit history. A transfer must not silently erase module, section, theory, practical or assessment progress.

### Feedback and challenges

The EmONC module includes feedback/challenge workflows. These records support mentee feedback and the relevant mentor/county review and response process. Use the current controller and service rules for the exact statuses and response transitions.

### Facility/site assessments

The EmONC domain includes facility/site assessment functionality, including assessment records, responses/scoring, findings and recommendations. These workflows are distinct from MPDSR case review and should retain their own authorization, validation and audit rules.

### Mentor certification and cohort completion

Cohort completion submissions and mentor certification records are separate concepts. Certification applies to eligible mentors and is coordinated through the relevant county/MOH process; it must not be treated as an automatic mentee certificate.

## Files, notifications, and scheduled work

### File storage

Use the shared file-storage service rather than exposing filesystem paths or public URLs. Validate file type and size, store metadata and ownership/context, and enforce authorization on download.

Sensitive MPDSR evidence must remain private. Apply equivalent access controls to EmONC learning resources and assessment evidence according to their intended visibility.

### Notifications

Notifications may be generated by authentication/account lifecycle events and by MPDSR or EmONC workflow events. Keep notification creation separate from delivery so that in-app and configured external delivery channels can be managed consistently.

Never include passwords, raw invitation tokens, OTP values or refresh tokens in notification logs.

### Scheduled processing

Scheduled services support time-based workflow work such as MPDSR reminders and escalation checks. Scheduled tasks must be safe to retry and must avoid duplicate notifications/escalations.

If the API is deployed with multiple application instances, review whether scheduled jobs can run on every instance. Use an appropriate distributed lock, leader/worker arrangement or queue-based design to prevent duplicate processing.

## Audit trail

The shared audit trail is intended to provide administrators with visibility into important system and domain changes.

Audit events should record useful actor, action, module, target, outcome and timestamp information while avoiding sensitive values.

Do not log:

- Plaintext passwords.
- Password hashes.
- Raw access or refresh tokens.
- Raw invitation/reset tokens.
- OTP values.
- Sensitive file contents.

Audit logging should cover relevant authentication, user/role/permission administration, MPDSR workflow actions and EmONC workflow actions. Review coverage when adding new mutation endpoints.

## API documentation

The application uses a global `/api` prefix. When enabled, Swagger is available at:

```text
/api/docs
```

In production Swagger is off unless `SWAGGER_ENABLED=true`.

Use Swagger and the actual controller decorators as the source of truth for:

- Exact route paths and HTTP methods.
- Required headers.
- DTO schemas and validation constraints.
- Authentication requirements.
- Permission requirements.
- Response formats.

Broad route families include:

| Domain | API area |
|---|---|
| Authentication | Login, refresh, logout, invitations and password lifecycle |
| Shared platform | Users, roles, permissions and organization assignments |
| MPDSR | Cases, catalogues, reviews, recommendations, assignments, approvals, escalations and reports |
| EmONC | Mentors, mentees, cohorts, training sessions, modules, sections, learning materials, progress, assessments, feedback and site assessments |

Do not copy proposed endpoint lists from old design documents without checking that the route exists in the current branch.

## Testing and quality checks

Run tests appropriate to the change. Focused tests should be run first, followed by relevant regression tests.

Typical checks:

```bash
npm run build
npx tsc --noEmit
git diff --check
```

Run the test scripts and Vitest configuration defined by the repository. For end-to-end tests, use the dedicated E2E configuration where applicable.

### Authentication regression coverage

The auth-hardening work includes focused tests for:

- Login controller client IP and User-Agent forwarding.
- Generic handling of unknown, inactive and passwordless accounts.
- Account lockout and failed-attempt tracking.
- Successful login resetting failed attempts.
- Concurrent/late lockout preventing session creation.
- Audit records not exposing submitted passwords or password hashes.
- Login and related endpoint throttling by IP/email.

### Full-suite failures

A focused test pass does not mean the entire repository suite passes. When a broader suite fails:

1. Capture the failing test names and error messages.
2. Determine whether the failure is introduced by the current change.
3. Separate existing test-module/DI setup problems from regressions.
4. Do not silently ignore failures or claim the whole suite passes when only focused tests passed.

## Security considerations

- Keep secrets out of source control.
- Use HTTPS in production.
- Use a strict CORS allowlist.
- Configure trusted proxies precisely.
- Keep account lockout and HTTP throttling enabled.
- Use shared throttler storage when running multiple API instances.
- Apply organization-scope checks at service/query level.
- Keep file storage private and authorize every download.
- Use database transactions for multi-record state changes.
- Use pessimistic locking or another appropriate concurrency strategy for sensitive one-time operations.
- Avoid logging credentials, raw tokens, OTPs or sensitive patient data.
- Review role/permission changes carefully.
- Back up the database and test restoration.

### Redis and multiple instances

The current NestJS throttler setup uses its configured storage provider. If it uses the default in-memory storage, counters are local to each process.

For a single instance, this may be acceptable. For multiple instances behind a load balancer, configure shared Redis-backed throttler storage so all instances enforce common limits.

Redis may also support caching, queues and distributed coordination, but it does not replace MySQL as the system of record. Add those uses only with explicit expiry, invalidation, access-control and operational policies.

## Production deployment checklist

Before production go-live:

### Infrastructure

- [ ] Confirm whether the API runs as one instance or multiple instances.
- [ ] Configure HTTPS at the ingress/reverse proxy.
- [ ] Configure production MySQL, backups and recovery.
- [ ] Configure private file storage and access policies.
- [ ] Configure email delivery and verify invitation/reset links.
- [ ] Configure monitoring, logs and alerting.

### Multi-instance deployment

- [ ] If multiple instances are used, configure shared Redis-backed throttling.
- [ ] Verify IP and normalized-email limits across instances.
- [ ] Ensure scheduled jobs do not execute duplicate work on every instance.
- [ ] Verify proxy trust and client IP handling.

### Application security

- [ ] Set unique production secrets.
- [ ] Review `FRONTEND_URL` and `CORS_ORIGINS`.
- [ ] Set `TRUST_PROXY` to the exact trusted proxy hop count.
- [ ] Review login-lockout settings.
- [ ] Confirm no development credentials are deployed.
- [ ] Verify private file downloads and organization-scope enforcement.
- [ ] Verify audit events do not contain secrets.

### Database

- [ ] Back up the production database.
- [ ] Review every pending migration.
- [ ] Build the production application.
- [ ] Apply migrations through the controlled release process.
- [ ] Verify the resulting schema.
- [ ] Confirm the application starts successfully against that schema.

### Release verification

- [ ] Run build and type checks.
- [ ] Run focused authentication tests.
- [ ] Run login-throttling E2E tests.
- [ ] Run relevant MPDSR and EmONC regression tests.
- [ ] Review test failures.
- [ ] Review the complete Git diff, including untracked files.
- [ ] Confirm Swagger reflects the deployed API.
- [ ] Confirm backups and rollback/recovery procedures.

## Development conventions

- Inspect the current implementation before changing a workflow.
- Keep business rules in services/domain logic, not controllers.
- Validate incoming payloads with DTOs.
- Enforce both permission and organization scope.
- Use transactions for multi-step state changes.
- Add or update tests with behavior changes.
- Add migrations for schema changes; do not rely on synchronization.
- Keep MPDSR and EmONC domain data separate while reusing shared platform services.
- Preserve auditability for important state transitions.
- Update this README and Swagger annotations when architecture or externally visible behavior changes.

## Maintainers' note

This README is an orientation and operational guide. For exact behavior, the current source code, migrations, tests and Swagger specification take precedence. When a workflow decision changes, update the relevant service/tests and this document together.
