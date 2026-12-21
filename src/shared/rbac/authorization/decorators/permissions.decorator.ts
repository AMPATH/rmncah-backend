import { SetMetadata } from '@nestjs/common';

import { SystemModule } from '../../enum/system-module.enum.js';

export const REQUIRED_PERMISSIONS_KEY = 'required_permissions';

export interface RequiredPermissionsMetadata {
  module: SystemModule;
  permissions: string[];
  match?: 'ALL' | 'ANY';
  allowScopeIndependentEmoncReports?: boolean;
}

const validatePermissions = (
  module: SystemModule,
  permissions: string[],
): void => {
  if (permissions.length === 0) {
    throw new Error('At least one permission is required.');
  }

  if (permissions.some((permission) => !permission.trim())) {
    throw new Error('Permission codes cannot be empty.');
  }

  const prefix = `${String(module).toLowerCase()}.`;
  const mismatched = permissions.filter(
    (permission) => !permission.startsWith(prefix),
  );

  if (mismatched.length > 0) {
    throw new Error(
      `Permissions [${mismatched.join(', ')}] do not belong to module ${module}. Expected prefix: ${prefix}`,
    );
  }
};

/**
 * Declares the module and permissions required by an endpoint.
 * All listed permissions must be held by the user.
 */
export const RequirePermissions = (
  module: SystemModule,
  ...permissions: string[]
) => {
  validatePermissions(module, permissions);

  return SetMetadata(REQUIRED_PERMISSIONS_KEY, {
    module,
    permissions,
    match: 'ALL',
  } satisfies RequiredPermissionsMetadata);
};

/**
 * Allows scope-independent EMONC report permissions for a valid
 * role-only Program Lead, but only on endpoints explicitly using
 * this decorator.
 */
export const RequireProgramLeadReportPermissions = (
  module: SystemModule,
  ...permissions: string[]
) => {
  if (module !== SystemModule.EMONC) {
    throw new Error(
      'RequireProgramLeadReportPermissions can only be used with EMONC.',
    );
  }

  validatePermissions(module, permissions);

  const allowedPermissions = [
    'emonc.reports.read',
    'emonc.reports.export',
  ];

  if (
    permissions.some(
      (permission) => !allowedPermissions.includes(permission),
    )
  ) {
    throw new Error(
      'Program Lead scope-independent access is limited to EMONC report read/export permissions.',
    );
  }

  return SetMetadata(REQUIRED_PERMISSIONS_KEY, {
    module,
    permissions,
    match: 'ALL',
    allowScopeIndependentEmoncReports: true,
  } satisfies RequiredPermissionsMetadata);
};

export const RequireAnyPermissions = (
  module: SystemModule,
  ...permissions: string[]
) => {
  validatePermissions(module, permissions);

  return SetMetadata(REQUIRED_PERMISSIONS_KEY, {
    module,
    permissions,
    match: 'ANY',
  } satisfies RequiredPermissionsMetadata);
};