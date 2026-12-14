import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { IdentityModule } from '../identity/index.js';
import { ProfileController } from './controllers/profile.controller.js';
import { profileProvider } from './infrastructure/profile-provider.js';
@Module({ imports: [DatabaseModule, IdentityModule], controllers: [ProfileController], providers: [profileProvider] })
export class UsersModule {}
