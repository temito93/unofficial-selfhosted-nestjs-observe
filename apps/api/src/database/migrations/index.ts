import type { Migration } from 'kysely/migration';
import { initialSchema } from './0001-initial-schema.js';
import { projectsApplications } from './0002-projects-applications.js';
import { dropApiKeyExpiryUsage } from './0003-drop-api-key-expiry-usage.js';
import { dropObjectives } from './0004-drop-objectives.js';
import { minuteRollups } from './0005-minute-rollups.js';
import { usersRollup } from './0006-users-rollup.js';
import { spanStats } from './0007-span-stats.js';
import { userActivity } from './0008-user-activity.js';
import { dropSpans } from './0009-drop-spans.js';
import { storageUsage } from './0010-storage-usage.js';
import { serviceVersions } from './0011-service-versions.js';
import { projectRangePresets } from './0012-project-range-presets.js';
import { updateCheck } from './0013-update-check.js';
import { selfObserve } from './0014-self-observe.js';
import { projectPosition } from './0015-project-position.js';
import { authSettings } from './0016-auth-settings.js';
import { customSpans } from './0017-custom-spans.js';
import { rateLimitBuckets } from './0018-rate-limit-buckets.js';
import { consoleUsers } from './0019-console-users.js';
import { weeklyEmail } from './0020-weekly-email.js';
import { errorGroupSample } from './0021-error-group-sample.js';
import { browser } from './0022-browser.js';

/**
 * All migrations, keyed by name. Names sort lexicographically, so keep the numeric
 * prefix. An explicit list (instead of FileMigrationProvider) keeps migrations
 * bundled with the compiled app and avoids ESM path issues on Windows.
 */
export const migrations: Record<string, Migration> = {
  '0001-initial-schema': initialSchema,
  '0002-projects-applications': projectsApplications,
  '0003-drop-api-key-expiry-usage': dropApiKeyExpiryUsage,
  '0004-drop-objectives': dropObjectives,
  '0005-minute-rollups': minuteRollups,
  '0006-users-rollup': usersRollup,
  '0007-span-stats': spanStats,
  '0008-user-activity': userActivity,
  '0009-drop-spans': dropSpans,
  '0010-storage-usage': storageUsage,
  '0011-service-versions': serviceVersions,
  '0012-project-range-presets': projectRangePresets,
  '0013-update-check': updateCheck,
  '0014-self-observe': selfObserve,
  '0015-project-position': projectPosition,
  '0016-auth-settings': authSettings,
  '0017-custom-spans': customSpans,
  '0018-rate-limit-buckets': rateLimitBuckets,
  '0019-console-users': consoleUsers,
  '0020-weekly-email': weeklyEmail,
  '0021-error-group-sample': errorGroupSample,
  '0022-browser': browser,
};
