import { Injectable, inject, signal } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { GraphQLClientService } from './graphql-client.service';

export type GreenhouseJobKind = 'closeUp' | 'windSecure' | 'shadeWater' | 'ventClose' | 'ventOpen';

export interface GreenhouseJob {
  job: GreenhouseJobKind;
  /** Local date, YYYY-MM-DD. */
  day: string;
  /** °C, or m/s for windSecure. */
  value: number;
}

/** The Home weather warning (frost, wind, heat) that already says the same as a job. */
export const JOB_WARNING: Partial<Record<GreenhouseJobKind, 'frost' | 'wind' | 'heat'>> = { closeUp: 'frost', windSecure: 'wind', shadeWater: 'heat' };

export const JOB_EMOJI: Record<GreenhouseJobKind, string> = {
  closeUp: '❄️', windSecure: '💨', shadeWater: '🔥', ventClose: '🌙', ventOpen: '🌤️',
};

const JOBS = gql`query GreenhouseJobs { greenhouseJobs { job day value } }`;
const MARK = gql`mutation MarkJob($job: GreenhouseJobKind!, $day: String!) { markGreenhouseJobDone(job: $job, day: $day) }`;
const UNMARK = gql`mutation UnmarkJob($job: GreenhouseJobKind!, $day: String!) { unmarkGreenhouseJobDone(job: $job, day: $day) }`;

/** Today's greenhouse jobs from the outdoor forecast (worked out on the server, same rules as the evening push). */
@Injectable({ providedIn: 'root' })
export class GreenhouseJobService {
  private client: ApolloClient = inject(GraphQLClientService).client;

  readonly jobs = signal<GreenhouseJob[]>([]);

  load() {
    this.client.query<{ greenhouseJobs: GreenhouseJob[] }>({ query: JOBS, fetchPolicy: 'network-only' })
      .then(r => this.jobs.set(r.data?.greenhouseJobs ?? []))
      .catch(err => console.error('Failed to load greenhouse jobs:', err));
  }

  async markDone(job: GreenhouseJob): Promise<void> {
    await this.client.mutate({ mutation: MARK, variables: { job: job.job, day: job.day } });
  }

  async undo(job: GreenhouseJob): Promise<void> {
    await this.client.mutate({ mutation: UNMARK, variables: { job: job.job, day: job.day } });
  }
}
