import { Injectable } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { Observable, defer } from 'rxjs';
import { GraphQLClientService } from './graphql-client.service';

export type PlantActionType = 'water' | 'fertilize' | 'prune' | 'harvest' | 'bloom' | 'note';

export type HarvestUnit = 'count' | 'kg';

export interface PlantAction {
  id: string;
  plantId: string;
  type: PlantActionType;
  note: string | null;
  /** Harvest entries only. */
  amount?: number | null;
  unit?: HarvestUnit | null;
  createdAt: Date;
}

/** An optional harvest amount sent with a harvest entry. */
export interface HarvestAmountInput {
  amount: number | null;
  unit: HarvestUnit;
}

export interface SmartTip {
  id: string;
  plantId: string;
  text: string;
  source: string;
  cycle: 'morning' | 'evening' | null;
  generatedAt: Date;
}

const ACTIONS_QUERY = gql`
  query PlantActions($plantId: String, $limit: Int) {
    plantActions(plantId: $plantId, limit: $limit) {
      id plantId type note amount unit createdAt
    }
  }
`;

const LOG_ACTION = gql`
  mutation LogPlantAction($plantId: String!, $type: PlantActionType!, $note: String, $amount: Float, $unit: HarvestUnit) {
    logPlantAction(plantId: $plantId, type: $type, note: $note, amount: $amount, unit: $unit) {
      id plantId type note amount unit createdAt
    }
  }
`;

const UPDATE_ACTION = gql`
  mutation UpdatePlantAction($id: String!, $amount: Float, $unit: HarvestUnit) {
    updatePlantAction(id: $id, amount: $amount, unit: $unit) {
      id plantId type note amount unit createdAt
    }
  }
`;

const REMOVE_ACTION = gql`
  mutation RemovePlantAction($id: String!) {
    removePlantAction(id: $id)
  }
`;

const SMART_TIP_QUERY = gql`
  query SmartTip($plantId: String!) {
    smartTip(plantId: $plantId) {
      id plantId text source cycle generatedAt
    }
  }
`;

const DAILY_BRIEFING_QUERY = gql`
  query DailyBriefing {
    dailyBriefing { id cycle overview source generatedAt }
  }
`;

const REGENERATE_BRIEFING = gql`
  mutation RegenerateBriefing {
    regenerateBriefing { id cycle overview source generatedAt }
  }
`;

interface RawAction { id: string; plantId: string; type: PlantActionType; note: string | null; amount?: number | null; unit?: HarvestUnit | null; createdAt: string; }
interface RawTip { id: string; plantId: string; text: string; source: string; cycle: 'morning' | 'evening' | null; generatedAt: string; }
interface RawBriefing { id: string; cycle: 'morning' | 'evening'; overview: string; source: string; generatedAt: string; }

export interface DailyBriefing { id: string; cycle: 'morning' | 'evening'; overview: string; source: string; generatedAt: Date; }
function mapBriefing(r: RawBriefing): DailyBriefing { return { ...r, generatedAt: new Date(r.generatedAt) }; }

function mapAction(r: RawAction): PlantAction {
  return { ...r, createdAt: new Date(r.createdAt) };
}

function mapTip(r: RawTip): SmartTip {
  return { ...r, generatedAt: new Date(r.generatedAt) };
}

@Injectable({ providedIn: 'root' })
export class PlantActionService {
  private client: ApolloClient;

  constructor(gql: GraphQLClientService) {
    this.client = gql.client;
  }

  list(plantId: string, limit = 100): Observable<PlantAction[]> {
    return defer(() =>
      this.client.query<{ plantActions: RawAction[] }>({
        query: ACTIONS_QUERY,
        variables: { plantId, limit },
        fetchPolicy: 'network-only',
      }).then(r => (r.data?.plantActions ?? []).map(mapAction))
    );
  }

  /** Latest actions across every plant (omit plantId on the backend). */
  listAll(limit = 200): Observable<PlantAction[]> {
    return defer(() =>
      this.client.query<{ plantActions: RawAction[] }>({
        query: ACTIONS_QUERY,
        variables: { plantId: null, limit },
        fetchPolicy: 'network-only',
      }).then(r => (r.data?.plantActions ?? []).map(mapAction))
    );
  }

  log(plantId: string, type: PlantActionType, note?: string, harvest?: HarvestAmountInput | null): Observable<PlantAction> {
    const withAmount = type === 'harvest' && harvest?.amount != null;
    return defer(() =>
      this.client.mutate<{ logPlantAction: RawAction }>({
        mutation: LOG_ACTION,
        variables: { plantId, type, note: note ?? null, amount: withAmount ? harvest!.amount : null, unit: withAmount ? harvest!.unit : null },
      }).then(r => mapAction(r.data!.logPlantAction))
    );
  }

  /** Sets (or, with a null amount, clears) the amount of a harvest entry. */
  updateHarvestAmount(id: string, harvest: HarvestAmountInput): Observable<PlantAction> {
    return defer(() =>
      this.client.mutate<{ updatePlantAction: RawAction }>({
        mutation: UPDATE_ACTION,
        variables: { id, amount: harvest.amount, unit: harvest.amount == null ? null : harvest.unit },
      }).then(r => mapAction(r.data!.updatePlantAction))
    );
  }

  remove(id: string): Observable<boolean> {
    return defer(() =>
      this.client.mutate<{ removePlantAction: boolean }>({
        mutation: REMOVE_ACTION,
        variables: { id },
      }).then(() => true)
    );
  }

  getSmartTip(plantId: string): Observable<SmartTip | null> {
    return defer(() =>
      this.client.query<{ smartTip: RawTip | null }>({
        query: SMART_TIP_QUERY,
        variables: { plantId },
        fetchPolicy: 'network-only',
      }).then(r => r.data?.smartTip ? mapTip(r.data.smartTip) : null)
    );
  }

  getDailyBriefing(): Observable<DailyBriefing | null> {
    return defer(() =>
      this.client.query<{ dailyBriefing: RawBriefing | null }>({
        query: DAILY_BRIEFING_QUERY,
        fetchPolicy: 'network-only',
      }).then(r => r.data?.dailyBriefing ? mapBriefing(r.data.dailyBriefing) : null)
    );
  }

  regenerateBriefing(): Observable<DailyBriefing | null> {
    return defer(() =>
      this.client.mutate<{ regenerateBriefing: RawBriefing | null }>({
        mutation: REGENERATE_BRIEFING,
      }).then(r => r.data?.regenerateBriefing ? mapBriefing(r.data.regenerateBriefing) : null)
    );
  }
}
