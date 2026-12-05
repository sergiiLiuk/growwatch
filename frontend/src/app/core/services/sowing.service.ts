import { Injectable, computed, inject, signal } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { GraphQLClientService } from './graphql-client.service';
import { ToastService } from './toast.service';
import { GrowingSetup } from '../utils/sowing';

export type LastFrostSource = 'override' | 'estimate' | 'default' | 'mild';
export interface SowingSettings {
  /** "MM-DD". */
  lastFrost: string;
  lastFrostSource: LastFrostSource;
  /** Null until the grower answered "Where do you grow?". */
  growingSetup: GrowingSetup | null;
}

const FIELDS = 'lastFrost lastFrostSource growingSetup';

/** Sow & plant settings: the last frost date in use and the growing setup. Loaded once, kept in a signal. */
@Injectable({ providedIn: 'root' })
export class SowingService {
  private client: ApolloClient = inject(GraphQLClientService).client;
  private toast = inject(ToastService);

  readonly settings = signal<SowingSettings | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  /** The setup in use: unheated greenhouse until the grower says otherwise. */
  readonly setup = computed<GrowingSetup>(() => this.settings()?.growingSetup ?? 'unheated');
  private requested = false;

  /** Loads once; `force` reloads (e.g. after the location changed). */
  async load(force = false) {
    if (this.requested && !force) return;
    this.requested = true;
    this.loading.set(true);
    this.failed.set(false);
    try {
      const res = await this.client.query<{ mySowingSettings: SowingSettings }>({
        query: gql`query MySowingSettings { mySowingSettings { ${FIELDS} } }`,
        fetchPolicy: 'network-only',
      });
      this.settings.set(res.data?.mySowingSettings ?? null);
    } catch (err) {
      console.error('Failed to load sowing settings:', err);
      this.failed.set(true);
      this.requested = false;
    } finally {
      this.loading.set(false);
    }
  }

  async setGrowingSetup(setup: GrowingSetup): Promise<boolean> {
    const previous = this.settings();
    if (previous) this.settings.set({ ...previous, growingSetup: setup });
    try {
      const res = await this.client.mutate<{ setGrowingSetup: SowingSettings }>({
        mutation: gql`mutation SetGrowingSetup($setup: GrowingSetup!) { setGrowingSetup(setup: $setup) { ${FIELDS} } }`,
        variables: { setup },
      });
      if (res.data) this.settings.set(res.data.setGrowingSetup);
      return true;
    } catch (err) {
      console.error('Failed to save growing setup:', err);
      this.settings.set(previous);
      this.toast.error('common.saveFailed');
      return false;
    }
  }

  /** "MM-DD", or null to go back to the estimate. */
  async setLastFrost(date: string | null): Promise<boolean> {
    try {
      const res = await this.client.mutate<{ setLastFrostOverride: SowingSettings }>({
        mutation: gql`mutation SetLastFrostOverride($date: String) { setLastFrostOverride(date: $date) { ${FIELDS} } }`,
        variables: { date },
      });
      if (res.data) this.settings.set(res.data.setLastFrostOverride);
      return true;
    } catch (err) {
      console.error('Failed to save last frost date:', err);
      this.toast.error('common.saveFailed');
      return false;
    }
  }
}
