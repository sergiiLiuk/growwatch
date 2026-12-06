import { Injectable, inject, signal } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { GraphQLClientService } from './graphql-client.service';
import { Symptom } from '../constants/plant-problems';

export interface PlantIssueNote { at: Date; text: string; }

/** A problem (disease or pest) logged on a planting. */
export interface PlantIssue {
  id: string;
  plantId: string;
  /** Catalog key (see core/constants/plant-problems.ts), or 'other'. */
  key: string;
  customName: string | null;
  symptoms: string[];
  status: 'open' | 'resolved';
  startedAt: Date;
  resolvedAt: Date | null;
  /** When Home next asks whether it is better; null once resolved. */
  followUpAt: Date | null;
  notes: PlantIssueNote[];
}

interface RawIssue {
  id: string; plantId: string; key: string; customName: string | null; symptoms: string[]; status: string;
  startedAt: string; resolvedAt: string | null; followUpAt: string | null; notes: { at: string; text: string }[];
}

const FIELDS = 'id plantId key customName symptoms status startedAt resolvedAt followUpAt notes { at text }';

const map = (r: RawIssue): PlantIssue => ({
  id: r.id, plantId: r.plantId, key: r.key, customName: r.customName, symptoms: r.symptoms,
  status: r.status === 'resolved' ? 'resolved' : 'open',
  startedAt: new Date(r.startedAt),
  resolvedAt: r.resolvedAt ? new Date(r.resolvedAt) : null,
  followUpAt: r.followUpAt ? new Date(r.followUpAt) : null,
  notes: r.notes.map(n => ({ at: new Date(n.at), text: n.text })),
});

/** All of the user's plant problems, loaded once and kept in a signal (a home grower has few). */
@Injectable({ providedIn: 'root' })
export class PlantIssueService {
  private client: ApolloClient = inject(GraphQLClientService).client;

  readonly issues = signal<PlantIssue[]>([]);
  readonly loaded = signal(false);
  private requested = false;

  async load(force = false): Promise<void> {
    if (this.requested && !force) return;
    this.requested = true;
    try {
      const res = await this.client.query<{ plantIssues: RawIssue[] }>({
        query: gql`query PlantIssues { plantIssues { ${FIELDS} } }`,
        fetchPolicy: 'network-only',
      });
      this.issues.set((res.data?.plantIssues ?? []).map(map));
      this.loaded.set(true);
    } catch (err) {
      console.error('Failed to load plant problems:', err);
      this.requested = false;
    }
  }

  forPlant(plantId: string): PlantIssue[] {
    return this.issues().filter(i => i.plantId === plantId);
  }

  async report(plantId: string, key: string, symptoms: readonly Symptom[], customName?: string): Promise<PlantIssue> {
    const res = await this.client.mutate<{ reportPlantIssue: RawIssue }>({
      mutation: gql`mutation ReportPlantIssue($plantId: String!, $key: String!, $symptoms: [String!], $customName: String) {
        reportPlantIssue(plantId: $plantId, key: $key, symptoms: $symptoms, customName: $customName) { ${FIELDS} }
      }`,
      variables: { plantId, key, symptoms: [...symptoms], customName: customName ?? null },
    });
    const issue = map(res.data!.reportPlantIssue);
    this.issues.update(list => [issue, ...list]);
    return issue;
  }

  addNote(id: string, text: string): Promise<PlantIssue> {
    return this.change(id, gql`mutation AddPlantIssueNote($id: String!, $text: String!) { addPlantIssueNote(id: $id, text: $text) { ${FIELDS} } }`, { id, text }, 'addPlantIssueNote');
  }

  setStatus(id: string, status: 'open' | 'resolved'): Promise<PlantIssue> {
    return this.change(id, gql`mutation SetPlantIssueStatus($id: String!, $status: String!) { setPlantIssueStatus(id: $id, status: $status) { ${FIELDS} } }`, { id, status }, 'setPlantIssueStatus');
  }

  /** "Still there": Home asks again in a few days. */
  postponeFollowUp(id: string): Promise<PlantIssue> {
    return this.change(id, gql`mutation PostponePlantIssueFollowUp($id: String!) { postponePlantIssueFollowUp(id: $id) { ${FIELDS} } }`, { id }, 'postponePlantIssueFollowUp');
  }

  async remove(id: string): Promise<void> {
    await this.client.mutate({ mutation: gql`mutation RemovePlantIssue($id: String!) { removePlantIssue(id: $id) }`, variables: { id } });
    this.issues.update(list => list.filter(i => i.id !== id));
  }

  private async change(id: string, mutation: ReturnType<typeof gql>, variables: Record<string, unknown>, field: string): Promise<PlantIssue> {
    const res = await this.client.mutate<Record<string, RawIssue>>({ mutation, variables });
    const issue = map(res.data![field]);
    this.issues.update(list => list.map(i => (i.id === id ? issue : i)));
    return issue;
  }
}
