import type { DbDriver } from '../driver.js';
import { type AclRepository, createAclRepository } from './acl.js';
import { type AuditRepository, createAuditRepository } from './audit.js';
import { type AuthStatesRepository, createAuthStatesRepository } from './auth-states.js';
import { type GuildsRepository, createGuildsRepository } from './guilds.js';
import { type OidcRepository, createOidcRepository } from './oidc.js';
import { type PanelsRepository, createPanelsRepository } from './panels.js';
import { type PreferencesRepository, createPreferencesRepository } from './preferences.js';
import { type SystemKvRepository, createSystemKvRepository } from './system-kv.js';
import { type UserAccountsRepository, createUserAccountsRepository } from './user-accounts.js';

export interface Repositories {
  guilds: GuildsRepository;
  userAccounts: UserAccountsRepository;
  preferences: PreferencesRepository;
  authStates: AuthStatesRepository;
  oidc: OidcRepository;
  acl: AclRepository;
  panels: PanelsRepository;
  audit: AuditRepository;
  systemKv: SystemKvRepository;
}

export function createRepositories(driver: DbDriver): Repositories {
  return {
    guilds: createGuildsRepository(driver),
    userAccounts: createUserAccountsRepository(driver),
    preferences: createPreferencesRepository(driver),
    authStates: createAuthStatesRepository(driver),
    oidc: createOidcRepository(driver),
    acl: createAclRepository(driver),
    panels: createPanelsRepository(driver),
    audit: createAuditRepository(driver),
    systemKv: createSystemKvRepository(driver),
  };
}

export type {
  AclRepository,
  AuditRepository,
  AuthStatesRepository,
  GuildsRepository,
  OidcRepository,
  PanelsRepository,
  PreferencesRepository,
  SystemKvRepository,
  UserAccountsRepository,
};
