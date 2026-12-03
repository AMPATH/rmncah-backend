# MPDSR Database Diagram

```dbml
Project MPDSR {
  database_type: 'MySQL'
  Note: 'Current MPDSR and shared-platform schema. UUID identifiers are generally varchar(36). This is a relationship-focused diagram; non-key payload columns are omitted where they do not affect the relationships.'
}

// ======================================================
// 1. ORGANIZATIONAL STRUCTURE
// ======================================================

Table counties {
  id varchar(36) [pk]
  name varchar(150) [not null, unique]
  code varchar(30) [unique]
}

Table subCounties {
  id varchar(36) [pk]
  countyId varchar(36) [not null]
  name varchar(150) [not null]

  indexes {
    (countyId, name) [unique]
  }
}

Table facilities {
  id varchar(36) [pk]
  subCountyId varchar(36) [not null]
  name varchar(200) [not null]
  code varchar(50) [unique]
}

Table communityUnits {
  id varchar(36) [pk]
  facilityId varchar(36) [not null]
  name varchar(150) [not null]
  code varchar(30)
}

// ======================================================
// 2. USERS, ORGANIZATION ASSIGNMENTS AND RBAC
// ======================================================

Table users {
  id varchar(36) [pk]
  fullName varchar(200) [not null]
  username varchar(100) [not null, unique]
  email varchar(150) [unique]
  passwordHash varchar(255)
  accountStatus varchar(30)
  createdAt datetime
  updatedAt datetime
  deletedAt datetime
}

Table roles {
  id varchar(36) [pk]
  code varchar(100) [not null, unique]
  name varchar(150) [not null]
  description text
}

Table permissions {
  id varchar(36) [pk]
  code varchar(150) [not null, unique]
  name varchar(150)
  description text
  module varchar(100)
}

Table rolePermissions {
  id varchar(36) [pk]
  roleId varchar(36) [not null]
  permissionId varchar(36) [not null]

  indexes {
    (roleId, permissionId) [unique]
  }
}

Table userOrganizationAssignments {
  id varchar(36) [pk]
  userId varchar(36) [not null]
  level varchar(30) [not null]
  countyId varchar(36)
  subCountyId varchar(36)
  facilityId varchar(36)
  communityUnitId varchar(36)
  assignedBy varchar(36)
}

Table userRoleAssignments {
  id varchar(36) [pk]
  userId varchar(36) [not null]
  roleId varchar(36) [not null]
  organizationAssignmentId varchar(36)
  assignedBy varchar(36)
  revokedBy varchar(36)
  revokedAt datetime
}

Table userLocations {
  id varchar(36) [pk]
  userId varchar(36) [not null]
  facilityId varchar(36) [not null]
}

// ======================================================
// 3. AUTHENTICATION AND ACCOUNT MANAGEMENT
// ======================================================

Table invitations {
  id varchar(36) [pk]
  userId varchar(36) [not null]
  invitedByUserId varchar(36) [not null]
  tokenHash varchar(255)
  expiresAt datetime
  acceptedAt datetime
}

Table passwordResets {
  id varchar(36) [pk]
  userId varchar(36) [not null]
  tokenHash varchar(255)
  expiresAt datetime
  usedAt datetime
}

Table userSessions {
  id varchar(36) [pk]
  userId varchar(36) [not null]
  expiresAt datetime
  revokedAt datetime
  createdAt datetime
}

Table userSessionRefreshTokens {
  id varchar(36) [pk]
  sessionId varchar(36) [not null]
  tokenHash char(64) [not null]
  expiresAt datetime
  revokedAt datetime
}

Table systemBootstrap {
  id varchar(36) [pk]
  initialAdminUserId varchar(36) [not null]
}

Table rbacAuditLogs {
  id varchar(36) [pk]
  actorUserId varchar(36)
  action varchar(50) [not null]
  entityType varchar(50) [not null]
  entityId varchar(36) [not null]
  details json
  createdAt datetime
}

// ======================================================
// 4. MPDSR CASES
// ======================================================

Table cases {
  id varchar(36) [pk]
  caseNumber varchar(100) [not null, unique]
  caseType varchar(30) [not null]
  status varchar(40) [not null]
  reportingSetting varchar(30) [not null]
  facilityId varchar(36)
  communityUnitId varchar(36)
  responsibleFacilityId varchar(36)
  reportedBy varchar(36)
  notificationDate datetime
  createdAt datetime
  updatedAt datetime
  deletedAt datetime
}

Table maternalCaseDetails {
  id varchar(36) [pk]
  caseId varchar(36) [not null, unique]
  dateOfDeath date
  deathPeriod varchar(50)
  gestationAtDeath int
  daysPostpartum int
  provisionalCauseId varchar(36) [not null]
  finalCauseId varchar(36)
}

Table perinatalCaseDetails {
  id varchar(36) [pk]
  caseId varchar(36) [not null, unique]
  birthOutcome varchar(50)
  dateOfDeath date
  gestationalAgeDays int
  provisionalCauseId varchar(36) [not null]
  finalCauseId varchar(36)
}

Table nearMissDetails {
  id varchar(36) [pk]
  caseId varchar(36) [not null, unique]
  periodOfComplication varchar(50)
  parity int
  gestationalAgeAtComplication int
  clinicalSummary text
}

Table caseStatusHistory {
  id varchar(36) [pk]
  caseId varchar(36) [not null]
  fromStatus varchar(40)
  toStatus varchar(40) [not null]
  changedBy varchar(36)
  reason text
  remarks text
  changedAt datetime
}

// ======================================================
// 5. CAUSES OF DEATH AND CONTRIBUTING FACTORS
// ======================================================

Table icd11Causes {
  id varchar(36) [pk]
  code varchar(50) [not null, unique]
  description text
}

Table icd11CauseTypes {
  id varchar(36) [pk]
  causeId varchar(36) [not null]
  caseType varchar(30) [not null]

  indexes {
    (causeId, caseType) [unique]
  }
}

Table contributingFactors {
  id varchar(36) [pk]
  code varchar(50) [not null, unique]
  delayLevel varchar(30) [not null]
  name varchar(255) [not null]
  isActive boolean
}

Table caseContributingFactors {
  id varchar(36) [pk]
  caseId varchar(36) [not null]
  contributingFactorId varchar(36) [not null]
  reporterSelected boolean
  source varchar(30)
  isActive boolean

  indexes {
    (caseId, contributingFactorId) [unique]
  }
}

// ======================================================
// 6. CASE REVIEWS
// ======================================================

Table caseReviews {
  id varchar(36) [pk]
  caseId varchar(36) [not null, unique]
  reviewedBy varchar(36) [not null]
  reviewDate datetime
}

Table caseReviewChanges {
  id varchar(36) [pk]
  caseReviewId varchar(36) [not null]
  itemType varchar(50) [not null]
  itemId varchar(36)
  action varchar(50) [not null]
  previousValue json
  newValue json
  changedBy varchar(36) [not null]
  remarks text
  changedAt datetime
}

// ======================================================
// 7. RECOMMENDATIONS AND ASSIGNMENTS
// ======================================================

Table caseRecommendations {
  id varchar(36) [pk]
  caseId varchar(36) [not null]
  caseContributingFactorId varchar(36) [not null]
  recommendation text [not null]
  source varchar(30)
  isActive boolean
}

Table caseRecommendationAssignments {
  id varchar(36) [pk]
  recommendationId varchar(36) [not null]
  classification varchar(30) [not null]
  targetLevel varchar(30) [not null]
  countyId varchar(36)
  subCountyId varchar(36)
  facilityId varchar(36)
  communityUnitId varchar(36)
  responsibleUserId varchar(36) [not null]
  assignedBy varchar(36) [not null]
  dueDate date
  status varchar(40) [not null]
  acceptedBy varchar(36)
  acceptedAt datetime
  declinedBy varchar(36)
  declinedAt datetime
  previousAssignmentId varchar(36)
  redoCount int

  indexes {
    previousAssignmentId [unique]
  }
}

Table recommendationActivities {
  id varchar(36) [pk]
  assignmentId varchar(36) [not null]
  activityDate date [not null]
  description text [not null]
  progressPercentage int
  createdBy varchar(36) [not null]
}

Table recommendationCompletionSubmissions {
  id varchar(36) [pk]
  assignmentId varchar(36) [not null]
  completionSummary text
  status varchar(40) [not null]
  submittedBy varchar(36) [not null]
  submittedAt datetime
  reviewedBy varchar(36)
  reviewedAt datetime
  reviewRemarks text
}

Table recommendationCompletionEvidence {
  id varchar(36) [pk]
  submissionId varchar(36) [not null]
  originalFilename varchar(255)
  contentType varchar(100)
  sizeBytes bigint
  objectKey varchar(500) [not null, unique]
  uploadedBy varchar(36) [not null]
  uploadedAt datetime
}

Table caseApprovals {
  id varchar(36) [pk]
  caseId varchar(36) [not null]
  decision varchar(30) [not null]
  decidedBy varchar(36) [not null]
  remarks text
  decidedAt datetime
}

// ======================================================
// 8. ESCALATIONS
// ======================================================

Table escalationMatrix {
  id varchar(36) [pk]
  facilityId varchar(36) [not null]
  escalateToUserId varchar(36) [not null]
  acceptanceDays int [not null]
  activeFrom date [not null]
  activeTo date
  createdBy varchar(36)
  updatedBy varchar(36)
  createdAt datetime
  updatedAt datetime

  Note: 'facilityId and escalateToUserId are indexed logical associations. The migration does not create database foreign keys for these columns.'
}

Table recommendationEscalations {
  id varchar(36) [pk]
  assignmentId varchar(36) [not null]
  type varchar(40) [not null]
  status varchar(30) [not null]
  escalatedAt datetime
  assignedCoordinatorUserId varchar(36)
  coordinatorRoleAssignmentId varchar(36)
  resolvedAt datetime
  resolvedBy varchar(36)
  resolutionReason text

  indexes {
    (assignmentId, type) [unique]
  }
}

Table recommendationEscalationNotifications {
  id varchar(36) [pk]
  assignmentId varchar(36) [not null]
  escalationId varchar(36)
  event varchar(50) [not null]
  referenceId varchar(36)
  recipientUserId varchar(36)
  recipientEmail varchar(150)
  status varchar(30) [not null]
  claimToken varchar(255)
  claimExpiresAt datetime
  sentAt datetime
  errorMessage text
}

// ======================================================
// 9. NOTIFICATIONS
// ======================================================

Table notifications {
  id varchar(36) [pk]
  recipientUserId varchar(36) [not null]
  event varchar(100) [not null]
  title varchar(200) [not null]
  message text
  resourceType varchar(100)
  resourceId varchar(36)
  actionPath varchar(500)
  dedupeKey varchar(255)
  isRead boolean
  readAt datetime
  createdAt datetime

  indexes {
    (recipientUserId, event, dedupeKey) [unique]
  }
}

Table notificationDeliveries {
  id varchar(36) [pk]
  notificationId varchar(36) [not null]
  channel varchar(30) [not null]
  recipientEmail varchar(150)
  status varchar(30) [not null]
  attemptCount int
  claimToken varchar(255)
  claimExpiresAt datetime
  sentAt datetime
  errorMessage text
}

// ======================================================
// 10. FOREIGN KEY RELATIONSHIPS
// Only database-backed foreign keys are represented here.
// ======================================================

// Organization
Ref: counties.id < subCounties.countyId
Ref: subCounties.id < facilities.subCountyId
Ref: facilities.id < communityUnits.facilityId

// User organization assignments
Ref: users.id < userOrganizationAssignments.userId
Ref: counties.id < userOrganizationAssignments.countyId
Ref: subCounties.id < userOrganizationAssignments.subCountyId
Ref: facilities.id < userOrganizationAssignments.facilityId
Ref: communityUnits.id < userOrganizationAssignments.communityUnitId
Ref: users.id < userOrganizationAssignments.assignedBy

// RBAC
Ref: roles.id < rolePermissions.roleId
Ref: permissions.id < rolePermissions.permissionId
Ref: users.id < userRoleAssignments.userId
Ref: roles.id < userRoleAssignments.roleId
Ref: userOrganizationAssignments.id < userRoleAssignments.organizationAssignmentId
Ref: users.id < userRoleAssignments.assignedBy
Ref: users.id < userRoleAssignments.revokedBy

// User locations
Ref: users.id < userLocations.userId
Ref: facilities.id < userLocations.facilityId

// Authentication
Ref: users.id < invitations.userId
Ref: users.id < invitations.invitedByUserId
Ref: users.id < passwordResets.userId
Ref: users.id < userSessions.userId
Ref: userSessions.id < userSessionRefreshTokens.sessionId
Ref: users.id < systemBootstrap.initialAdminUserId

// Cases
Ref: facilities.id < cases.facilityId
Ref: communityUnits.id < cases.communityUnitId
Ref: facilities.id < cases.responsibleFacilityId
Ref: cases.id - maternalCaseDetails.caseId
Ref: cases.id - perinatalCaseDetails.caseId
Ref: cases.id - nearMissDetails.caseId
Ref: cases.id < caseStatusHistory.caseId

// Causes
Ref: icd11Causes.id < icd11CauseTypes.causeId
Ref: icd11Causes.id < maternalCaseDetails.provisionalCauseId
Ref: icd11Causes.id < maternalCaseDetails.finalCauseId
Ref: icd11Causes.id < perinatalCaseDetails.provisionalCauseId
Ref: icd11Causes.id < perinatalCaseDetails.finalCauseId

// Contributing factors
Ref: cases.id < caseContributingFactors.caseId
Ref: contributingFactors.id < caseContributingFactors.contributingFactorId

// Reviews
Ref: cases.id - caseReviews.caseId
Ref: users.id < caseReviews.reviewedBy
Ref: caseReviews.id < caseReviewChanges.caseReviewId
Ref: users.id < caseReviewChanges.changedBy

// Recommendations
Ref: cases.id < caseRecommendations.caseId
Ref: caseContributingFactors.id < caseRecommendations.caseContributingFactorId
Ref: caseRecommendations.id < caseRecommendationAssignments.recommendationId
Ref: counties.id < caseRecommendationAssignments.countyId
Ref: subCounties.id < caseRecommendationAssignments.subCountyId
Ref: facilities.id < caseRecommendationAssignments.facilityId
Ref: communityUnits.id < caseRecommendationAssignments.communityUnitId
Ref: users.id < caseRecommendationAssignments.responsibleUserId
Ref: users.id < caseRecommendationAssignments.assignedBy
Ref: users.id < caseRecommendationAssignments.acceptedBy
Ref: users.id < caseRecommendationAssignments.declinedBy
Ref: caseRecommendationAssignments.id - caseRecommendationAssignments.previousAssignmentId

// Recommendation activities and completion
Ref: caseRecommendationAssignments.id < recommendationActivities.assignmentId
Ref: users.id < recommendationActivities.createdBy
Ref: caseRecommendationAssignments.id < recommendationCompletionSubmissions.assignmentId
Ref: users.id < recommendationCompletionSubmissions.submittedBy
Ref: users.id < recommendationCompletionSubmissions.reviewedBy
Ref: recommendationCompletionSubmissions.id < recommendationCompletionEvidence.submissionId
Ref: users.id < recommendationCompletionEvidence.uploadedBy

// Case approvals
Ref: cases.id < caseApprovals.caseId
Ref: users.id < caseApprovals.decidedBy

// Escalations
Ref: caseRecommendationAssignments.id < recommendationEscalations.assignmentId
Ref: users.id < recommendationEscalations.assignedCoordinatorUserId
Ref: userRoleAssignments.id < recommendationEscalations.coordinatorRoleAssignmentId
Ref: users.id < recommendationEscalations.resolvedBy

Ref: caseRecommendationAssignments.id < recommendationEscalationNotifications.assignmentId
Ref: recommendationEscalations.id < recommendationEscalationNotifications.escalationId
Ref: users.id < recommendationEscalationNotifications.recipientUserId

// Notifications
Ref: users.id < notifications.recipientUserId
Ref: notifications.id < notificationDeliveries.notificationId
