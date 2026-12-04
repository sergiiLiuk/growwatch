import { Injectable, computed, inject, signal } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { Observable, defer } from 'rxjs';
import { GraphQLClientService } from './graphql-client.service';
import { PlantService } from './plant.service';

export interface Bed { id: string; greenhouseId: string; name: string; order: number; }
export interface Greenhouse { id: string; name: string; order: number; beds: Bed[]; }
/** A bed with its greenhouse's name, for pickers and labels. */
export interface BedOption extends Bed { greenhouseName: string; }

const BED_FIELDS = 'id greenhouseId name order';
const GREENHOUSE_FIELDS = `id name order beds { ${BED_FIELDS} }`;

const GREENHOUSES = gql`query Greenhouses { greenhouses { ${GREENHOUSE_FIELDS} } }`;
const ADD_GREENHOUSE = gql`mutation AddGreenhouse($name: String!) { addGreenhouse(name: $name) { ${GREENHOUSE_FIELDS} } }`;
const RENAME_GREENHOUSE = gql`mutation RenameGreenhouse($id: String!, $name: String!) { renameGreenhouse(id: $id, name: $name) { ${GREENHOUSE_FIELDS} } }`;
const REMOVE_GREENHOUSE = gql`mutation RemoveGreenhouse($id: String!) { removeGreenhouse(id: $id) }`;
const ADD_BED = gql`mutation AddBed($name: String!, $greenhouseId: String) { addBed(name: $name, greenhouseId: $greenhouseId) { ${BED_FIELDS} } }`;
const RENAME_BED = gql`mutation RenameBed($id: String!, $name: String!) { renameBed(id: $id, name: $name) { ${BED_FIELDS} } }`;
const REMOVE_BED = gql`mutation RemoveBed($id: String!) { removeBed(id: $id) }`;
const REORDER_BEDS = gql`mutation ReorderBeds($greenhouseId: String!, $ids: [String!]!) { reorderBeds(greenhouseId: $greenhouseId, ids: $ids) { ${BED_FIELDS} } }`;

/** The user's greenhouses and beds, loaded once and kept in a signal. */
@Injectable({ providedIn: 'root' })
export class PlaceService {
  private client: ApolloClient = inject(GraphQLClientService).client;
  private plants = inject(PlantService);

  readonly greenhouses = signal<Greenhouse[]>([]);
  readonly loaded = signal(false);
  private loading = false;

  /** Every bed in display order, with its greenhouse's name. */
  readonly beds = computed<BedOption[]>(() =>
    this.greenhouses().flatMap(g => g.beds.map(b => ({ ...b, greenhouseName: g.name }))),
  );
  readonly bedById = computed(() => new Map(this.beds().map(b => [b.id, b])));

  /** Loads once per session; `force` reloads. */
  load(force = false) {
    if ((this.loaded() || this.loading) && !force) return;
    this.loading = true;
    this.client.query<{ greenhouses: Greenhouse[] }>({ query: GREENHOUSES, fetchPolicy: 'network-only' })
      .then(r => { this.greenhouses.set(r.data?.greenhouses ?? []); this.loaded.set(true); })
      .catch(err => console.error('Failed to load greenhouses:', err))
      .finally(() => { this.loading = false; });
  }

  addGreenhouse(name: string): Observable<Greenhouse> {
    return defer(() => this.client.mutate<{ addGreenhouse: Greenhouse }>({ mutation: ADD_GREENHOUSE, variables: { name } })
      .then(r => {
        const g = r.data!.addGreenhouse;
        this.greenhouses.update(list => [...list, g]);
        return g;
      }));
  }

  renameGreenhouse(id: string, name: string): Observable<Greenhouse> {
    return defer(() => this.client.mutate<{ renameGreenhouse: Greenhouse }>({ mutation: RENAME_GREENHOUSE, variables: { id, name } })
      .then(r => {
        const g = r.data!.renameGreenhouse;
        this.greenhouses.update(list => list.map(x => (x.id === id ? g : x)));
        return g;
      }));
  }

  removeGreenhouse(id: string): Observable<boolean> {
    return defer(() => this.client.mutate({ mutation: REMOVE_GREENHOUSE, variables: { id } })
      .then(() => {
        const bedIds = this.greenhouses().find(g => g.id === id)?.beds.map(b => b.id) ?? [];
        this.greenhouses.update(list => list.filter(g => g.id !== id));
        this.plants.clearBeds(bedIds);
        return true;
      }));
  }

  /**
   * Adds a bed to `greenhouseId`. Without one it goes into the first
   * greenhouse; when the user has none yet, one is created first with
   * `defaultGreenhouseName` (translated by the caller).
   */
  addBed(name: string, greenhouseId: string | null, defaultGreenhouseName: string): Observable<Bed> {
    return defer(async () => {
      let gid = greenhouseId ?? this.greenhouses()[0]?.id ?? null;
      if (!gid) {
        const r = await this.client.mutate<{ addGreenhouse: Greenhouse }>({ mutation: ADD_GREENHOUSE, variables: { name: defaultGreenhouseName } });
        const g = r.data!.addGreenhouse;
        this.greenhouses.update(list => [...list, g]);
        gid = g.id;
      }
      const r = await this.client.mutate<{ addBed: Bed }>({ mutation: ADD_BED, variables: { name, greenhouseId: gid } });
      const bed = r.data!.addBed;
      this.greenhouses.update(list => list.map(g => (g.id === bed.greenhouseId ? { ...g, beds: [...g.beds, bed] } : g)));
      return bed;
    });
  }

  renameBed(id: string, name: string): Observable<Bed> {
    return defer(() => this.client.mutate<{ renameBed: Bed }>({ mutation: RENAME_BED, variables: { id, name } })
      .then(r => {
        const bed = r.data!.renameBed;
        this.greenhouses.update(list => list.map(g => ({ ...g, beds: g.beds.map(b => (b.id === id ? bed : b)) })));
        return bed;
      }));
  }

  removeBed(id: string): Observable<boolean> {
    return defer(() => this.client.mutate({ mutation: REMOVE_BED, variables: { id } })
      .then(() => {
        this.greenhouses.update(list => list.map(g => ({ ...g, beds: g.beds.filter(b => b.id !== id) })));
        this.plants.clearBeds([id]);
        return true;
      }));
  }

  /** Moves a bed one place up (-1) or down (+1) within its greenhouse. */
  moveBed(bed: Bed, delta: -1 | 1): Observable<Bed[]> {
    const g = this.greenhouses().find(x => x.id === bed.greenhouseId);
    const ids = g ? g.beds.map(b => b.id) : [];
    const i = ids.indexOf(bed.id);
    const j = i + delta;
    if (i >= 0 && j >= 0 && j < ids.length) [ids[i], ids[j]] = [ids[j], ids[i]];
    // Show the new order at once; the server answer confirms it.
    this.greenhouses.update(list => list.map(x => (x.id === bed.greenhouseId
      ? { ...x, beds: ids.map(id => x.beds.find(b => b.id === id)!).filter(Boolean) } : x)));
    return defer(() => this.client.mutate<{ reorderBeds: Bed[] }>({ mutation: REORDER_BEDS, variables: { greenhouseId: bed.greenhouseId, ids } })
      .then(r => {
        const beds = r.data!.reorderBeds;
        this.greenhouses.update(list => list.map(x => (x.id === bed.greenhouseId ? { ...x, beds } : x)));
        return beds;
      }));
  }

  /** "Bed 2", or "Bed 2 · Greenhouse B" when the user has more than one greenhouse. */
  bedLabel(bedId: string | null | undefined): string | null {
    if (!bedId) return null;
    const b = this.bedById().get(bedId);
    if (!b) return null;
    return this.greenhouses().length > 1 ? `${b.name} · ${b.greenhouseName}` : b.name;
  }
}
