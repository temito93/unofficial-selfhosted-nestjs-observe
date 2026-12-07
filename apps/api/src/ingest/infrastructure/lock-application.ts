import { UnauthorizedException } from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { Database } from '../../database/database.types.js';

/** Pair with project/application deletion: hold until every telemetry write commits. */
export async function lockApplicationForIngest(
  trx: Transaction<Database>,
  applicationId: string,
): Promise<void> {
  const application = await trx
    .selectFrom('applications')
    .select('id')
    .where('id', '=', applicationId)
    .forKeyShare()
    .executeTakeFirst();
  if (!application)
    throw new UnauthorizedException('The application no longer exists');
}
