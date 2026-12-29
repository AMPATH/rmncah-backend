import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { User } from '../shared/users/entities/user.entity.js';
import { AccountStatus } from '../shared/users/enum/users.enum.js';
import { Role } from '../shared/rbac/roles/entities/role.entity.js';
import { SystemModule } from '../shared/rbac/enum/system-module.enum.js';
import { UserRoleAssignment } from '../shared/rbac/user-role-assignments/entities/user-role-assignment.entity.js';
import { PasswordService } from '../auth/password.service.js';

import {
  SystemBootstrap,
  SystemBootstrapStatus,
} from './entities/system-bootstrap.entity.js';

const BOOTSTRAP_KEY = 'INITIAL_SYSTEM_ADMIN';

export interface InitialAdminDetails {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

@Injectable()
export class SystemBootstrapService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly passwordService: PasswordService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
  ) {}

  async bootstrapInitialAdmin(details: InitialAdminDetails) {
    const firstName = details.firstName.trim();
    const lastName = details.lastName.trim();
    const email = details.email.trim().toLowerCase();
    const password = details.password;

    if (!firstName || !lastName || !email) {
      throw new BadRequestException(
        'First name, last name, and email are required.',
      );
    }

    if (
      password.length < 12 ||
      password.length > 128 ||
      !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s])(?=\S+$).+$/.test(
        password,
      )
    ) {
      throw new BadRequestException(
        'Password must be 12-128 characters and contain uppercase, lowercase, number, and special character, with no spaces.',
      );
    }

    const passwordHash = await this.passwordService.hash(password);

    const user = await this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const roles = manager.getRepository(Role);
      const assignments = manager.getRepository(UserRoleAssignment);
      const bootstraps = manager.getRepository(SystemBootstrap);

      const existingBootstrap = await bootstraps.findOne({
        where: { bootstrapKey: BOOTSTRAP_KEY },
      });

      if (existingBootstrap) {
        throw new ConflictException(
          'Initial administrator bootstrap has already been completed.',
        );
      }

      const existingUser = await users.findOne({
        where: { email },
        withDeleted: true,
      });

      if (existingUser) {
        throw new ConflictException(
          'An account with this email already exists. Bootstrap will not modify an existing account.',
        );
      }

      const adminRole = await roles.findOne({
        where: { code: 'SYSTEM_ADMIN', isActive: true },
      });

      if (!adminRole || adminRole.module !== SystemModule.PLATFORM) {
        throw new NotFoundException(
          'The active platform SYSTEM_ADMIN role was not found. Run the RBAC seed first.',
        );
      }

      const newUser = users.create({
        firstName,
        lastName,
        email,
        phoneNumber: null,
        invitationAcceptedAt: null,
        passwordHash,
        mustChangePassword: false,
        cadreId: null,
        status: AccountStatus.ACTIVE,
        lastLoginAt: null,
        createdBy: null,
      });

      const savedUser = await users.save(newUser);

      const assignment = assignments.create({
        userId: savedUser.id,
        roleId: adminRole.id,
        organizationAssignmentId: null,
        assignedBy: null,
        assignedAt: new Date(),
        expiresAt: null,
        revokedAt: null,
        revokedBy: null,
      });

      await assignments.save(assignment);

      const bootstrapRecord = bootstraps.create({
        bootstrapKey: BOOTSTRAP_KEY,
        initialAdminUserId: savedUser.id,
        status: SystemBootstrapStatus.COMPLETED,
      });

      await bootstraps.save(bootstrapRecord);

      return savedUser;
    });

    return {
      message: 'Initial system administrator created successfully.',
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        status: AccountStatus.ACTIVE,
        role: 'SYSTEM_ADMIN',
      },
    };
  }
}
