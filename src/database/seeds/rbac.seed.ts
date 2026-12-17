import type { EntityManager } from 'typeorm';

import dataSource from '../data-source.js';

import { SystemModule } from '../../shared/rbac/enum/system-module.enum.js';
import { OrganizationLevel } from '../../shared/user-organization-assignments/enum/organization-level.enum.js';



import { Role } from '../../shared/rbac/roles/entities/role.entity.js';
import { Permission } from '../../shared/rbac/permissions/entities/permission.entity.js';
import { RolePermission } from '../../shared/rbac/role-permissions/entities/role-permission.entity.js';
import { RoleScopeType } from '../../shared/rbac/enum/role-scope-type.enum.js';

/*
|--------------------------------------------------------------------------
| ROLE DEFINITIONS
|--------------------------------------------------------------------------
*/

const roles = [
  {
    code: 'SYSTEM_ADMIN',
    name: 'System Administrator',
    description:
      'Manages platform configuration, user accounts and system access. Does not automatically grant access to clinical records.',
    module: SystemModule.PLATFORM,
    scopeType: RoleScopeType.PLATFORM,
    organizationLevel: null,
  },
  {
    code: 'CHA',
    name: 'Community Health Assistant',
    description:
      'Reports community incidents and accesses records within assigned community units.',
    module: SystemModule.MPDSR,
    scopeType: RoleScopeType.ORGANIZATION,
    organizationLevel: OrganizationLevel.COMMUNITY,
  },
  {
    code: 'FACILITY_REPORTER',
    name: 'Facility Reporter',
    description:
      'Reports facility incidents and follows up on submissions within the assigned facility.',
    module: SystemModule.MPDSR,
    scopeType: RoleScopeType.ORGANIZATION,
    organizationLevel: OrganizationLevel.FACILITY,
  },
  {
    code: 'FACILITY_CHAIR',
    name: 'Facility MPDSR Chair',
    description:
      'Coordinates facility reviews and approves or rejects completed recommendations.',
    module: SystemModule.MPDSR,
    scopeType: RoleScopeType.ORGANIZATION,
    organizationLevel: OrganizationLevel.FACILITY,
  },
  {
    code: 'FACILITY_IN_CHARGE',
    name: 'Facility In-Charge',
    description:
      'Provides facility-level leadership and oversight of MPDSR activities within the assigned facility.',
    module: SystemModule.MPDSR,
    scopeType: RoleScopeType.ORGANIZATION,
    organizationLevel: OrganizationLevel.FACILITY,
  },
  {
    code: 'PCN_COORDINATOR',
    name: 'PCN Coordinator',
    description:
      'Manages overdue or unaccepted recommendations and handles reassignment for assigned facilities.',
    module: SystemModule.MPDSR,
    scopeType: RoleScopeType.ROLE_ONLY,
    organizationLevel: null,
  },
  {
    code: 'SUBCOUNTY_COORDINATOR',
    name: 'Subcounty Coordinator',
    description:
      'Monitors MPDSR activities and recommendation implementation within the assigned subcounty.',
    module: SystemModule.MPDSR,
    scopeType: RoleScopeType.ORGANIZATION,
    organizationLevel: OrganizationLevel.SUB_COUNTY,
  },
  {
    code: 'COUNTY_SURVEILLANCE_LEAD',
    name: 'County Surveillance Lead',
    description:
      'Provides county-level MPDSR oversight, coordination and reporting.',
    module: SystemModule.MPDSR,
    scopeType: RoleScopeType.ORGANIZATION,
    organizationLevel: OrganizationLevel.COUNTY,
  },
  {
    code: 'PROGRAM_LEAD',
    name: 'EmONC Program Lead',
    description:
      'Manages EmONC training modules, learning content and program configuration.',
    module: SystemModule.EMONC,
    scopeType: RoleScopeType.ROLE_ONLY,
    organizationLevel: null,
  },
  {
    code: 'COUNTY_MENTOR_RH',
    name: 'County Mentor RH',
    description:
      'Coordinates mentors and mentees, manages training accounts and reviews cohort completion within the assigned county.',
    module: SystemModule.EMONC,
    scopeType: RoleScopeType.ORGANIZATION,
    organizationLevel: OrganizationLevel.COUNTY,
  },
  {
    code: 'MENTOR',
    name: 'Mentor',
    description:
      'Manages assigned cohorts, delivers training and records mentee assessments.',
    module: SystemModule.EMONC,
    scopeType: RoleScopeType.ORGANIZATION,
    organizationLevel: OrganizationLevel.FACILITY,
  },
  {
    code: 'MENTEE',
    name: 'Mentee',
    description:
      'Accesses learning materials, participates in training and completes assessments.',
    module: SystemModule.EMONC,
    scopeType: RoleScopeType.ORGANIZATION,
    organizationLevel: OrganizationLevel.FACILITY,
  },
];

/*
| Where each seeded role operates. All roles are managed through the
| RBAC administration interface after their initial creation.
*/

const roleScopes: Record<
  string,
  { scopeType: RoleScopeType; organizationLevel: OrganizationLevel | null }
> = {
  SYSTEM_ADMIN: { scopeType: RoleScopeType.PLATFORM, organizationLevel: null },
  CHA: { scopeType: RoleScopeType.ORGANIZATION, organizationLevel: OrganizationLevel.COMMUNITY },
  FACILITY_REPORTER: { scopeType: RoleScopeType.ORGANIZATION, organizationLevel: OrganizationLevel.FACILITY },
  FACILITY_CHAIR: { scopeType: RoleScopeType.ORGANIZATION, organizationLevel: OrganizationLevel.FACILITY },
  FACILITY_IN_CHARGE: { scopeType: RoleScopeType.ORGANIZATION, organizationLevel: OrganizationLevel.FACILITY },
  PCN_COORDINATOR: { scopeType: RoleScopeType.ROLE_ONLY, organizationLevel: null },
  SUBCOUNTY_COORDINATOR: { scopeType: RoleScopeType.ORGANIZATION, organizationLevel: OrganizationLevel.SUB_COUNTY },
  COUNTY_SURVEILLANCE_LEAD: { scopeType: RoleScopeType.ORGANIZATION, organizationLevel: OrganizationLevel.COUNTY },
  PROGRAM_LEAD: { scopeType: RoleScopeType.ROLE_ONLY, organizationLevel: null },
  COUNTY_MENTOR_RH: { scopeType: RoleScopeType.ORGANIZATION, organizationLevel: OrganizationLevel.COUNTY },
  MENTOR: { scopeType: RoleScopeType.ORGANIZATION, organizationLevel: OrganizationLevel.FACILITY },
  MENTEE: { scopeType: RoleScopeType.ORGANIZATION, organizationLevel: OrganizationLevel.FACILITY },
};

/*
|--------------------------------------------------------------------------
| PERMISSION DEFINITIONS
|--------------------------------------------------------------------------
|
| Permissions describe actions.
| Organizational scope and record ownership are enforced separately.
|
*/

const permissions = [
  /*
   * PLATFORM
   */

  {
    code: 'platform.facilities.import',
    name: 'Import Locations',
    description: 'Download templates and bulk import facilities and community units.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.facilities.create',
    name: 'Create Facilities',
    description: 'Register new health facilities.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.facilities.read',
    name: 'View Facilities',
    description: 'View and search facility master data.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.facilities.update',
    name: 'Update Facilities',
    description: 'Update facility master data.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.facilities.activate',
    name: 'Activate Facilities',
    description: 'Reactivate inactive facilities.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.facilities.deactivate',
    name: 'Deactivate Facilities',
    description: 'Deactivate facilities after reviewing their Community Units.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.community_units.create',
    name: 'Create Community Units',
    description: 'Register Community Units under facilities.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.community_units.read',
    name: 'View Community Units',
    description: 'View and search Community Unit master data.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.community_units.update',
    name: 'Update Community Units',
    description: 'Update Community Unit details and operational status.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.community_units.delete',
    name: 'Delete Community Units',
    description: 'Soft-delete Community Unit records.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.users.create',
    name: 'Create Users',
    description: 'Create platform user accounts.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.users.read',
    name: 'View Users',
    description: 'View platform user accounts.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.users.update',
    name: 'Update Users',
    description: 'Update platform user account information.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.users.deactivate',
    name: 'Manage User Status',
    description: 'Activate or deactivate user accounts.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.users.delete_permanently',
    name: 'Permanently Delete Users',
    description: 'Permanently delete user accounts when no protected records depend on them.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.roles.create',
    name: 'Create Roles',
    description: 'Create platform role definitions.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.roles.read',
    name: 'View Roles',
    description: 'View platform role definitions.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.roles.update',
    name: 'Update Roles',
    description: 'Update platform role definitions.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.roles.assign',
    name: 'Assign Roles',
    description: 'Assign roles to users.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.permissions.read',
    name: 'View Permissions',
    description: 'View available system permissions.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.permissions.manage',
    name: 'Manage Permissions',
    description:
      'Manage permission definitions and role-permission configuration.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.organization_assignments.create',
    name: 'Create Organizational Assignments',
    description: 'Assign users to organizational units.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.organization_assignments.read',
    name: 'View Organizational Assignments',
    description: 'View user organizational assignments.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.organization_assignments.update',
    name: 'Update Organizational Assignments',
    description: 'Update user organizational assignments.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.organization_assignments.revoke',
    name: 'Revoke Organizational Assignments',
    description: 'End or revoke user organizational assignments.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.recommendation_escalations.read',
    name: 'View Unassigned Recommendation Escalations',
    description:
      'Monitor unassigned recommendation escalations without access to clinical case details.',
    module: SystemModule.PLATFORM,
  },
  {
    code: 'platform.audit_logs.read',
    name: 'Read RBAC Audit Logs',
    description:
      'View audit history for roles, permissions and user role assignments.',
    module: SystemModule.PLATFORM,
  },

  /*
   * MPDSR - LOCATION LOOKUPS
   */

  {
    code: 'mpdsr.locations.read',
    name: 'View Operational Locations',
    description: 'View locations permitted by the user organizational scope for MPDSR workflows.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.facilities.read',
    name: 'View Operational Facilities',
    description: 'View facilities permitted by the user organizational scope for MPDSR workflows.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.community_units.read',
    name: 'View Operational Community Units',
    description: 'View community units permitted by the user organizational scope for MPDSR workflows.',
    module: SystemModule.MPDSR,
  },

  /*
   * MPDSR - CASES
   */

  {
    code: 'mpdsr.cases.create',
    name: 'Create Cases',
    description: 'Create maternal, perinatal or near-miss cases.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.cases.read',
    name: 'View Cases',
    description: 'View cases permitted by the users organizational scope.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.cases.update',
    name: 'Update Cases',
    description: 'Update permitted case information.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.cases.archive',
    name: 'Archive Cases',
    description: 'Archive cases according to system rules.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.cases.reopen',
    name: 'Reopen Cases',
    description: 'Reopen finalized cases through an authorized workflow.',
    module: SystemModule.MPDSR,
  },

  /*
   * MPDSR - CASE REVIEWS
   */

  {
    code: 'mpdsr.case_reviews.create',
    name: 'Create Case Reviews',
    description: 'Create a review for an MPDSR case.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.case_reviews.read',
    name: 'View Case Reviews',
    description: 'View case review information.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.case_reviews.update',
    name: 'Update Case Reviews',
    description: 'Update permitted case review information.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.case_reviews.finalize',
    name: 'Finalize Case Reviews',
    description: 'Finalize a case review.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.case_reviews.reopen',
    name: 'Reopen Case Reviews',
    description:
      'Reopen finalized case reviews through an authorized workflow.',
    module: SystemModule.MPDSR,
  },

  /*
   * MPDSR - CASE CLOSURE APPROVALS
   */

  {
    code: 'mpdsr.approvals.read',
    name: 'View Case Closure Approvals',
    description: 'View case closure readiness and decision history.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.approvals.decide',
    name: 'Decide Case Closure',
    description: 'Approve or reject final MPDSR case closure.',
    module: SystemModule.MPDSR,
  },

  /*
   * MPDSR - RECOMMENDATIONS
   */

  {
    code: 'mpdsr.recommendations.create',
    name: 'Create Recommendations',
    description: 'Create recommendations arising from MPDSR cases.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.read',
    name: 'View Recommendations',
    description: 'View recommendations within the authorized scope.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.update',
    name: 'Update Recommendations',
    description: 'Update permitted recommendation details.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.assign',
    name: 'Assign Recommendations',
    description: 'Assign recommendations to responsible persons.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.reassign',
    name: 'Reassign Recommendations',
    description: 'Reassign recommendations with a recorded reason.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.accept',
    name: 'Accept Recommendations',
    description: 'Accept responsibility for assigned recommendations.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.mark_done',
    name: 'Mark Recommendations Done',
    description: 'Submit a recommendation as completed for approval.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.approve',
    name: 'Approve Recommendations',
    description: 'Approve completed recommendations.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.reject',
    name: 'Reject Recommendations',
    description: 'Reject completed recommendations with a reason.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.request_correction',
    name: 'Request Recommendation Correction',
    description: 'Return a submitted recommendation for correction.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendations.reopen',
    name: 'Reopen Recommendations',
    description:
      'Reopen closed recommendations through an authorized workflow.',
    module: SystemModule.MPDSR,
  },

  /*
   * MPDSR - REPORTS
   */

  {
    code: 'mpdsr.reports.read',
    name: 'View MPDSR Reports',
    description: 'View MPDSR reports within the authorized scope.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.reports.export',
    name: 'Export MPDSR Reports',
    description: 'Export permitted MPDSR reports.',
    module: SystemModule.MPDSR,
  },

  /*
   * MPDSR - ESCALATION CONFIGURATION
   */

  {
    code: 'mpdsr.escalation_matrix.read',
    name: 'View Escalation Matrix',
    description: 'View recommendation escalation rules.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.escalation_matrix.manage',
    name: 'Manage Escalation Matrix',
    description: 'Configure recommendation escalation rules.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendation_escalations.read',
    name: 'View Assigned Recommendation Escalations',
    description:
      'View recommendation escalations assigned to the active PCN Coordinator role assignment.',
    module: SystemModule.MPDSR,
  },
  {
    code: 'mpdsr.recommendation_escalations.claim',
    name: 'Claim Recommendation Escalations',
    description:
      'Claim open recommendation escalations that have no assigned PCN Coordinator.',
    module: SystemModule.MPDSR,
  },

  /*
   * EMONC - OPERATIONAL LOCATIONS
   */

  {
    code: 'emonc.facilities.read',
    name: 'View Operational Facilities',
    description:
      'View active facilities permitted by the user organizational scope for EmONC workflows.',
    module: SystemModule.EMONC,
  },

  /*
   * EMONC - MODULES
   */

  {
    code: 'emonc.modules.create',
    name: 'Create Modules',
    description: 'Create EmONC learning modules.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.modules.read',
    name: 'View Modules',
    description: 'View published or otherwise authorized learning modules.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.modules.update',
    name: 'Update Modules',
    description: 'Update EmONC learning module content.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.modules.publish',
    name: 'Publish Modules',
    description: 'Publish module versions for training.',
    module: SystemModule.EMONC,
  },

  /*
   * EMONC - USER ACCOUNT CREATION
   */

  {
    code: 'emonc.users.create_mentor_mentee',
    name: 'Create EmONC Mentor and Mentee Accounts',
    description:
      'Allows County Mentor RH users to create shared user accounts with MENTOR or MENTEE roles.',
    module: SystemModule.EMONC,
  },

  /*
   * EMONC - COHORTS
   */

  {
    code: 'emonc.cohorts.create',
    name: 'Create Cohorts',
    description: 'Create mentor-led training cohorts.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.cohorts.read',
    name: 'View Cohorts',
    description: 'View authorized training cohorts.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.cohorts.update',
    name: 'Update Cohorts',
    description: 'Update permitted cohort information.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.cohorts.submit',
    name: 'Submit Cohorts',
    description: 'Submit completed cohorts for county review.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.cohorts.review',
    name: 'Review Cohorts',
    description: 'Review submitted cohort completion records.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.cohorts.approve',
    name: 'Approve Cohorts',
    description: 'Approve eligible cohort completion records.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.cohorts.return',
    name: 'Return Cohorts',
    description: 'Return cohort submissions for correction.',
    module: SystemModule.EMONC,
  },

  /*
   * EMONC - MENTEES
   */

  {
    code: 'emonc.mentees.create',
    name: 'Create Mentees',
    description: 'Create mentee accounts within the authorized county.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.mentees.read',
    name: 'View Mentees',
    description: 'View authorized mentee records.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.mentees.update',
    name: 'Update Mentees',
    description: 'Update mentee information.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.mentees.activate',
    name: 'Activate Mentees',
    description: 'Activate mentee accounts.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.mentees.deactivate',
    name: 'Deactivate Mentees',
    description: 'Deactivate mentee accounts.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.mentees.invite',
    name: 'Invite Mentees',
    description: 'Invite existing mentees to assigned cohorts.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.mentees.transfer',
    name: 'Transfer Mentees',
    description:
      'Authorize mentee transfers while preserving training history.',
    module: SystemModule.EMONC,
  },

  /*
   * EMONC - ASSESSMENTS
   */

  {
    code: 'emonc.assessments.create',
    name: 'Create Assessments',
    description: 'Record theory and practical assessments.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.assessments.read',
    name: 'View Assessments',
    description: 'View authorized assessment records.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.assessments.update',
    name: 'Update Assessments',
    description: 'Update assessments through an audited correction workflow.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.assessments.submit',
    name: 'Submit Assessments',
    description: 'Submit assessment responses or results.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.assessments.reassess',
    name: 'Reassess Mentees',
    description: 'Record a new assessment attempt.',
    module: SystemModule.EMONC,
  },
    /*
   * EMONC - SITE ASSESSMENTS
   */

  {
    code: 'emonc.site_assessments.create',
    name: 'Create Site Assessments',
    description: 'Create facility site assessment training needs records.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.site_assessments.read',
    name: 'View Site Assessments',
    description: 'View facility site assessment training needs records.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.site_assessments.update',
    name: 'Update Site Assessments',
    description: 'Update and submit facility site assessment training needs records.',
    module: SystemModule.EMONC,
  },

  /*
   * EMONC - TRAINING SESSIONS
   */

  {
    code: 'emonc.sessions.create',
    name: 'Create Training Sessions',
    description: 'Schedule theory and practical training sessions.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.sessions.read',
    name: 'View Training Sessions',
    description: 'View authorized training sessions.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.sessions.update',
    name: 'Update Training Sessions',
    description: 'Update training session details.',
    module: SystemModule.EMONC,
  },

  /*
   * EMONC - PROGRESS
   */

  {
    code: 'emonc.progress.read',
    name: 'View Training Progress',
    description: 'View training progress within the authorized scope.',
    module: SystemModule.EMONC,
  },

  /*
   * EMONC - FEEDBACK
   */

  {
    code: 'emonc.feedback.create',
    name: 'Submit Feedback',
    description: 'Submit training feedback or report challenges.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.feedback.read',
    name: 'View Feedback',
    description: 'View authorized training feedback.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.feedback.respond',
    name: 'Respond to Feedback',
    description: 'Respond to training feedback and reported challenges.',
    module: SystemModule.EMONC,
  },

  /*
   * EMONC - REPORTS
   */

  {
    code: 'emonc.reports.read',
    name: 'View EmONC Reports',
    description: 'View training and competency reports.',
    module: SystemModule.EMONC,
  },
  {
    code: 'emonc.reports.export',
    name: 'Export EmONC Reports',
    description: 'Export authorized training reports.',
    module: SystemModule.EMONC,
  },
];

/*
|--------------------------------------------------------------------------
| ROLE-PERMISSION MAPPINGS
|--------------------------------------------------------------------------
|
| These are capability assignments, not organizational data filters.
| Record-level scope must still be enforced by the relevant services.
|
*/

const rolePermissionMappings: Record<string, string[]> = {
  /*
   * PLATFORM
   */

  SYSTEM_ADMIN: [
    'platform.users.create',
    'platform.users.read',
    'platform.users.update',
    'platform.users.deactivate',
    'platform.users.delete_permanently',
    'platform.roles.create',
    'platform.roles.read',
    'platform.roles.update',
    'platform.roles.assign',
    'platform.permissions.read',
    'platform.permissions.manage',
    'platform.organization_assignments.create',
    'platform.organization_assignments.read',
    'platform.organization_assignments.update',
    'platform.organization_assignments.revoke',
    'platform.recommendation_escalations.read',
    'platform.audit_logs.read',
    'platform.facilities.import',
    'platform.facilities.create',
    'platform.facilities.read',
    'platform.facilities.update',
    'platform.facilities.activate',
    'platform.facilities.deactivate',
    'platform.community_units.create',
    'platform.community_units.read',
    'platform.community_units.update',
    'platform.community_units.delete',
  ],

  /*
   * MPDSR
   */

  CHA: [
    'mpdsr.cases.create',
    'mpdsr.cases.read',
    'mpdsr.cases.update',
    'mpdsr.recommendations.create',
    'mpdsr.recommendations.read',
    'mpdsr.recommendations.accept',
    'mpdsr.recommendations.mark_done',
    'mpdsr.locations.read',
    'mpdsr.facilities.read',
    'mpdsr.community_units.read',
  ],

  FACILITY_REPORTER: [
    'mpdsr.cases.create',
    'mpdsr.cases.read',
    'mpdsr.cases.update',
    'mpdsr.case_reviews.read',
    'mpdsr.recommendations.create',
    'mpdsr.recommendations.read',
    'mpdsr.recommendations.accept',
    'mpdsr.recommendations.mark_done',
    'mpdsr.recommendations.update',
    'mpdsr.locations.read',
    'mpdsr.facilities.read',
    'mpdsr.community_units.read',
  ],

  FACILITY_CHAIR: [
    'mpdsr.cases.read',
    'mpdsr.recommendations.reassign',
    'mpdsr.case_reviews.create',
    'mpdsr.case_reviews.read',
    'mpdsr.case_reviews.update',
    'mpdsr.case_reviews.finalize',
    'mpdsr.approvals.read',
    'mpdsr.approvals.decide',
    'mpdsr.recommendations.read',
    'mpdsr.recommendations.assign',
    'mpdsr.recommendations.approve',
    'mpdsr.recommendations.reject',
    'mpdsr.recommendations.request_correction',
    'mpdsr.reports.read',
    'mpdsr.escalation_matrix.read',
    'mpdsr.locations.read',
    'mpdsr.facilities.read',
    'mpdsr.community_units.read',
  ],

  FACILITY_IN_CHARGE: [
    'mpdsr.locations.read',
    'mpdsr.facilities.read',
    'mpdsr.community_units.read',
  ],

  PCN_COORDINATOR: [
    'mpdsr.recommendation_escalations.read',
    'mpdsr.recommendation_escalations.claim',
    'mpdsr.recommendations.reassign',
  ],

  SUBCOUNTY_COORDINATOR: [
    'mpdsr.cases.read',
    'mpdsr.recommendations.read',
    'mpdsr.recommendations.accept',
    'mpdsr.recommendations.mark_done',
    'mpdsr.reports.read',
    'mpdsr.locations.read',
    'mpdsr.facilities.read',
    'mpdsr.community_units.read',
  ],

  COUNTY_SURVEILLANCE_LEAD: [
    'mpdsr.cases.read',
    'mpdsr.recommendations.read',
    'mpdsr.recommendations.accept',
    'mpdsr.recommendations.reopen',
    'mpdsr.recommendations.mark_done',
    'mpdsr.reports.read',
    'mpdsr.reports.export',
    'mpdsr.escalation_matrix.read',
    'mpdsr.locations.read',
    'mpdsr.facilities.read',
    'mpdsr.community_units.read',
  ],

  /*
   * EMONC
   */

  PROGRAM_LEAD: [
    'emonc.modules.create',
    'emonc.modules.read',
    'emonc.modules.update',
    'emonc.modules.publish',
    'emonc.reports.read',
    'emonc.reports.export',
  ],

  COUNTY_MENTOR_RH: [
    'emonc.users.create_mentor_mentee',
    'emonc.facilities.read',
    'emonc.modules.read',
    'emonc.cohorts.read',
    'emonc.cohorts.review',
    'emonc.cohorts.approve',
    'emonc.cohorts.return',
    'emonc.mentees.create',
    'emonc.mentees.read',
    'emonc.mentees.update',
    'emonc.mentees.activate',
    'emonc.mentees.deactivate',
    'emonc.mentees.transfer',
    'emonc.assessments.read',
    'emonc.progress.read',
    'emonc.feedback.read',
    'emonc.feedback.respond',
    'emonc.reports.read',
    'emonc.reports.export',
  ],

  MENTOR: [
    'emonc.facilities.read',
    'emonc.modules.read',
    'emonc.cohorts.create',
    'emonc.cohorts.read',
    'emonc.cohorts.update',
    'emonc.cohorts.submit',
    'emonc.mentees.read',
    'emonc.mentees.invite',
    'emonc.assessments.create',
    'emonc.assessments.read',
    'emonc.assessments.update',
    'emonc.assessments.reassess',
    'emonc.site_assessments.create',
    'emonc.site_assessments.read',
    'emonc.site_assessments.update',
    'emonc.sessions.create',
    'emonc.sessions.read',
    'emonc.sessions.update',
    'emonc.progress.read',
    'emonc.feedback.create',
    'emonc.feedback.read',
    'emonc.reports.read',
    'emonc.reports.export',
  ],

  MENTEE: [
    'emonc.modules.read',
    'emonc.cohorts.read',
    'emonc.assessments.read',
    'emonc.assessments.submit',
    'emonc.sessions.read',
    'emonc.progress.read',
    'emonc.feedback.create',
      'emonc.reports.read',
  ],
};

/*
|--------------------------------------------------------------------------
| VALIDATE ROLE AND PERMISSION DEFINITIONS
|--------------------------------------------------------------------------
*/

function validateRolePermissionMappings(): void {
  const roleCodes = new Set<string>();
  const permissionCodes = new Set<string>();

  const permissionLookup = new Map(
    permissions.map((permission) => [permission.code, permission]),
  );

  const modulePrefixes: Record<SystemModule, string> = {
    [SystemModule.PLATFORM]: 'platform.',
    [SystemModule.MPDSR]: 'mpdsr.',
    [SystemModule.EMONC]: 'emonc.',
  };

  // Validate role definitions and mapping coverage.
  for (const role of roles) {
    if (!role.code.trim()) {
      throw new Error('Role code cannot be empty.');
    }

    if (roleCodes.has(role.code)) {
      throw new Error(`Duplicate role code: ${role.code}`);
    }

    roleCodes.add(role.code);

    if (!Object.hasOwn(rolePermissionMappings, role.code)) {
      throw new Error(`Missing permission mapping for role: ${role.code}`);
    }

    if (!Object.hasOwn(roleScopes, role.code)) {
      throw new Error(`Missing scope for role: ${role.code}`);
    }
  }

  // Validate permission definitions.
  for (const permission of permissions) {
    if (!permission.code.trim()) {
      throw new Error('Permission code cannot be empty.');
    }

    if (permissionCodes.has(permission.code)) {
      throw new Error(`Duplicate permission code: ${permission.code}`);
    }

    permissionCodes.add(permission.code);

    const expectedPrefix = modulePrefixes[permission.module];

    if (!permission.code.startsWith(expectedPrefix)) {
      throw new Error(
        `Permission "${permission.code}" does not match module "${permission.module}".`,
      );
    }
  }

  // Prevent mappings for undefined roles.
  for (const roleCode of Object.keys(rolePermissionMappings)) {
    if (!roleCodes.has(roleCode)) {
      throw new Error(`Unknown role in permission mappings: ${roleCode}`);
    }
  }

  // Validate every permission assigned to each role.
  for (const role of roles) {
    const assignedCodes = rolePermissionMappings[role.code];

    const assignedPermissionCodes = new Set<string>();

    for (const permissionCode of assignedCodes) {
      if (assignedPermissionCodes.has(permissionCode)) {
        throw new Error(
          `Duplicate permission "${permissionCode}" assigned to role "${role.code}".`,
        );
      }

      assignedPermissionCodes.add(permissionCode);

      const permission = permissionLookup.get(permissionCode);

      if (!permission) {
        throw new Error(
          `Unknown permission "${permissionCode}" assigned to role "${role.code}".`,
        );
      }

      if (permission.module !== role.module) {
        throw new Error(
          `Module mismatch: role "${role.code}" (${role.module}) cannot receive permission "${permissionCode}" (${permission.module}).`,
        );
      }
    }
  }
}

/*
|--------------------------------------------------------------------------
| SEED ROLES
|--------------------------------------------------------------------------
*/


async function seedRoles(
  manager: EntityManager,
): Promise<{
  roles: Map<string, Role>;
  newlyCreatedRoleIds: Set<string>;
}> {
  const repository = manager.getRepository(Role);
  const seededRoles = new Map<string, Role>();
  const newlyCreatedRoleIds = new Set<string>();

  for (const roleData of roles) {
    let role = await repository.findOne({
      where: { code: roleData.code },
    });

    const isNew = !role;

    if (role) {
      // Preserve administrator-managed module, scope and active state.
      role.name = roleData.name;
      role.description = roleData.description;
    } else {
      // New roles receive their complete definition from the seed.
      role = repository.create({
        ...roleData,
        isActive: true,
      });
    }

    const savedRole = await repository.save(role);

    if (isNew) {
      newlyCreatedRoleIds.add(savedRole.id);
    }

    seededRoles.set(savedRole.code, savedRole);

    console.log(`Seeded role: ${savedRole.code}`);
  }

  return {
    roles: seededRoles,
    newlyCreatedRoleIds,
  };
}

/*
|--------------------------------------------------------------------------
| SEED PERMISSIONS
|--------------------------------------------------------------------------
*/

async function seedPermissions(
  manager: EntityManager,
): Promise<Map<string, Permission>> {
  const repository = manager.getRepository(Permission);
  const seededPermissions = new Map<string, Permission>();

  for (const permissionData of permissions) {
    let permission = await repository.findOne({
      where: { code: permissionData.code },
    });

    if (permission) {
      Object.assign(permission, permissionData);
    } else {
      permission = repository.create(permissionData);
    }

    const savedPermission = await repository.save(permission);

    seededPermissions.set(savedPermission.code, savedPermission);

    console.log(`Seeded permission: ${savedPermission.code}`);
  }

  return seededPermissions;
}

/*
|--------------------------------------------------------------------------
| INITIAL ROLE-PERMISSION ASSIGNMENTS
|--------------------------------------------------------------------------
|
| The mappings below are the starting permissions of each built-in role.
| They are applied only when the seed creates the role. After that,
| administrators manage role permissions in the application, and the seed
| never adds or removes them, so their changes survive every seed run.
|
| Custom roles, permissions and user-role assignments are not deleted.
|
*/


async function seedRolePermissions(
  manager: EntityManager,
  seededRoles: Map<string, Role>,
  seededPermissions: Map<string, Permission>,
  newlyCreatedRoleIds: Set<string>,
): Promise<void> {
  const repository = manager.getRepository(RolePermission);

  for (const [roleCode, permissionCodes] of Object.entries(
    rolePermissionMappings,
  )) {
    const role = seededRoles.get(roleCode);

    if (!role) {
      throw new Error(
        `Role not found while seeding: ${roleCode}`,
      );
    }

    // Only initialize permissions for roles created during this seed run.
    // Existing role permissions remain administrator-managed.
    if (!newlyCreatedRoleIds.has(role.id)) {
      console.log(
        `Preserved administrator-managed permissions for role: ${roleCode}`,
      );
      continue;
    }

    for (const permissionCode of permissionCodes) {
      const permission = seededPermissions.get(permissionCode);

      if (!permission) {
        throw new Error(
          `Permission "${permissionCode}" not found while assigning it to "${roleCode}".`,
        );
      }

      const existing = await repository.findOne({
        where: {
          roleId: role.id,
          permissionId: permission.id,
        },
      });

      if (existing) {
        continue;
      }

      await repository.save(
        repository.create({
          roleId: role.id,
          permissionId: permission.id,
        }),
      );
    }

    console.log(
      `Applied initial permissions for new role: ${roleCode}`,
    );
  }
}

/*
|--------------------------------------------------------------------------
| MAIN SEED FUNCTION
|--------------------------------------------------------------------------
*/


async function seedRbac(): Promise<void> {
  try {
    // Validate definitions before connecting to the database.
    validateRolePermissionMappings();

    await dataSource.initialize();

    await dataSource.transaction(async (manager: EntityManager) => {
      console.log('Starting RBAC seeding...');

      const roleSeedResult = await seedRoles(manager);

      const seededPermissions = await seedPermissions(manager);

      await seedRolePermissions(
        manager,
        roleSeedResult.roles,
        seededPermissions,
        roleSeedResult.newlyCreatedRoleIds,
      );

      console.log('RBAC seeding completed successfully.');
    });
  } catch (error: unknown) {
    console.error('RBAC seeding failed:', error);

    process.exitCode = 1;
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

void seedRbac();