import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { KYSELY, type Db } from '../../database/database.types.js';
import { WeeklyReportReader } from '../application/ports.js';
import type { ReportPeriod } from '../domain/period.js';
import {
  mergeStats,
  type ReportSnapshot,
  type StatGroup,
} from '../domain/report.js';
type Group = StatGroup & {
  project_id: string;
  operation_id: string;
  protocol: string;
  method: string | null;
  window_name: string;
};
@Injectable()
export class PostgresReportReader extends WeeklyReportReader {
  constructor(@Inject(KYSELY) private readonly db: Db) {
    super();
  }
  async read(period: ReportPeriod): Promise<ReportSnapshot> {
    // Snapshot all queries together; late ingestion cannot mix counts and histogram cells.
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .execute(async (trx) => {
        const projects = await trx
          .selectFrom('projects')
          .select(['id', 'name'])
          .orderBy('position')
          .orderBy('id')
          .execute();
        const totals = await sql<
          Omit<Group, 'histogram'>
        >`select a.project_id,r.operation_id,r.protocol,r.method,case when r.minute>=${period.from}::timestamptz then 'current' else 'previous' end as window_name,sum(r.count)::float8 as count,sum(r.errors)::float8 as errors,min(r.min_ms)::float8 as min,max(r.max_ms)::float8 as max from requests_1m r join applications a on a.id=r.application_id where r.minute>=${period.previousFrom}::timestamptz and r.minute<${period.to}::timestamptz group by a.project_id,r.operation_id,r.protocol,r.method,window_name`.execute(
          trx,
        );
        const cells = await sql<{
          project_id: string;
          operation_id: string;
          protocol: string;
          method: string | null;
          window_name: string;
          bucket: number;
          n: number;
        }>`select a.project_id,r.operation_id,r.protocol,r.method,case when r.minute>=${period.from}::timestamptz then 'current' else 'previous' end as window_name,(cell.i-1)::int as bucket,sum(cell.n)::float8 as n from requests_1m r join applications a on a.id=r.application_id cross join unnest(r.histogram) with ordinality as cell(n,i) where r.minute>=${period.previousFrom}::timestamptz and r.minute<${period.to}::timestamptz and cell.n>0 group by a.project_id,r.operation_id,r.protocol,r.method,window_name,cell.i`.execute(
          trx,
        );
        const key = (row: {
          project_id: string;
          operation_id: string;
          protocol: string;
          method: string | null;
          window_name: string;
        }) =>
          JSON.stringify([
            row.project_id,
            row.operation_id,
            row.protocol,
            row.method,
            row.window_name,
          ]);
        const histograms = new Map<string, number[]>();
        for (const cell of cells.rows) {
          const k = key(cell);
          const h = histograms.get(k) ?? [];
          h[cell.bucket] = cell.n;
          histograms.set(k, h);
        }
        const groups: Group[] = totals.rows.map((row) => ({
          ...row,
          histogram: histograms.get(key(row)) ?? [],
        }));
        return {
          period,
          projects: projects.map((project) => {
            const rows = groups.filter((g) => g.project_id === project.id),
              current = rows.filter((g) => g.window_name === 'current');
            return {
              id: project.id,
              name: project.name,
              current: mergeStats(current),
              previous: mergeStats(
                rows.filter((g) => g.window_name === 'previous'),
              ),
              slowest: current
                .filter((g) => g.protocol === 'http' && g.count > 0)
                .map((g) => ({
                  name: `${g.method ? g.method + ' ' : ''}${g.operation_id}`,
                  p95: mergeStats([g]).p95!,
                }))
                .sort((a, b) => b.p95 - a.p95 || a.name.localeCompare(b.name))
                .slice(0, 3),
            };
          }),
        };
      });
  }
}
