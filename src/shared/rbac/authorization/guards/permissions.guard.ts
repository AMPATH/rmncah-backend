import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  AuthorizationService,
  SCOPE_INDEPENDENT_MPDSR_PERMISSIONS,
} from '../authorization.service.js';
import {
  REQUIRED_PERMISSIONS_KEY,
  RequiredPermissionsMetadata,
} from '../decorators/permissions.decorator.js';

interface AuthenticatedUser {
  id: string;
}

interface AuthenticatedRequest {
  user?: AuthenticatedUser;
  headers: {
    'x-organization-assignment-id'?: string | string[];
  };
}



@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorizationService: AuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions =
      this.reflector.getAllAndOverride<RequiredPermissionsMetadata>(
        REQUIRED_PERMISSIONS_KEY,
        [context.getHandler(), context.getClass()],
      );

    if (!requiredPermissions) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const user = request.user;

    if (!user?.id) {
      throw new UnauthorizedException('Authentication is required.');
    }

    const { module, permissions } = requiredPermissions;

    const assignmentHeader = request.headers['x-organization-assignment-id'];

    if (Array.isArray(assignmentHeader)) {
      throw new ForbiddenException(
        'Only one organizational assignment can be selected.',
      );
    }

    const organizationAssignmentId = assignmentHeader?.trim() || undefined;

    const canUseScopeIndependentPermission =
      module === 'MPDSR' &&
      permissions.length > 0 &&
      (requiredPermissions.match === 'ANY'
        ? permissions.some((permission) =>
            SCOPE_INDEPENDENT_MPDSR_PERMISSIONS.includes(permission),
          )
        : permissions.every((permission) =>
            SCOPE_INDEPENDENT_MPDSR_PERMISSIONS.includes(permission),
          ));

    if (
      module !== 'PLATFORM' &&
      !organizationAssignmentId &&
      !canUseScopeIndependentPermission
    ) {
      throw new ForbiddenException(
        'An organizational assignment is required for this module permission.',
      );
    }

    if (module === 'PLATFORM' && organizationAssignmentId) {
      throw new ForbiddenException(
        'Platform permissions cannot use an organizational assignment.',
      );
    }

    // One permission lookup for the whole check. Both methods return false
    // for an empty list, so a missing permission list can never authorize.
    const authorized =
      requiredPermissions.match === 'ANY'
        ? await this.authorizationService.hasAnyPermission(
            user.id,
            permissions,
            module,
            organizationAssignmentId,
          )
        : await this.authorizationService.hasAllPermissions(
            user.id,
            permissions,
            module,
            organizationAssignmentId,
          );

    if (!authorized) {
      throw new ForbiddenException(
        'You do not have the required permissions to perform this action.',
      );
    }

    return true;
  }
}
