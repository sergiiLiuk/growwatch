import { Injectable, inject, signal, computed } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { Observable, defer } from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { GraphQLClientService } from './graphql-client.service';
import { ToastReport, ToastService, reportFor } from './toast.service';

export type PlantType =
  | 'TOMATO' | 'PEPPER' | 'CUCUMBER' | 'ZUCCHINI' | 'EGGPLANT'
  | 'LETTUCE' | 'SPINACH' | 'KALE' | 'ARUGULA' | 'RADISH'
  | 'BASIL' | 'MINT' | 'PARSLEY' | 'CILANTRO' | 'CHIVE'
  | 'OREGANO' | 'THYME' | 'ROSEMARY'
  | 'STRAWBERRY' | 'GRAPES' | 'MELON' | 'WATERMELON'
  | 'CHILI' | 'SQUASH' | 'PHYSALIS' | 'BEAN' | 'PEA'
  | 'CHARD' | 'PAK_CHOI' | 'SPRING_ONION' | 'CELERY'
  | 'DILL' | 'LEMON_BALM' | 'FIG' | 'PEACH'
  | 'POTATO' | 'CARROT' | 'BEETROOT' | 'ONION' | 'GARLIC' | 'LEEK' | 'CABBAGE' | 'BROCCOLI' | 'CAULIFLOWER' | 'KOHLRABI' | 'BUSH_BEAN' | 'BROAD_BEAN' | 'SWEET_CORN' | 'RHUBARB' | 'RASPBERRY' | 'CURRANT' | 'GOOSEBERRY' | 'BLUEBERRY' | 'OTHER';

export type StartedFrom = 'seed' | 'seedling';

export interface PlantTypeOption {
  value: PlantType;
  label: string;
  group: string;
}

/** The crop list shown in pickers. OTHER is not listed here; pickers add it last. */
export const PLANT_TYPE_OPTIONS: PlantTypeOption[] = [
  { value: 'TOMATO',     label: 'Tomato',      group: 'Fruiting vegetables' },
  { value: 'PEPPER',     label: 'Pepper',      group: 'Fruiting vegetables' },
  { value: 'CUCUMBER',   label: 'Cucumber',    group: 'Fruiting vegetables' },
  { value: 'ZUCCHINI',   label: 'Zucchini',    group: 'Fruiting vegetables' },
  { value: 'EGGPLANT',   label: 'Eggplant',    group: 'Fruiting vegetables' },
  { value: 'CHILI',      label: 'Chili',       group: 'Fruiting vegetables' },
  { value: 'SQUASH',     label: 'Squash or pumpkin', group: 'Fruiting vegetables' },
  { value: 'PHYSALIS',   label: 'Physalis',    group: 'Fruiting vegetables' },
  { value: 'SWEET_CORN', label: 'Sweet corn', group: 'Fruiting vegetables' },
  { value: 'BEAN',       label: 'Climbing beans', group: 'Legumes' },
  { value: 'PEA',        label: 'Peas',        group: 'Legumes' },
  { value: 'BUSH_BEAN', label: 'Bush beans', group: 'Legumes' },
  { value: 'BROAD_BEAN', label: 'Broad beans', group: 'Legumes' },
  { value: 'LETTUCE',    label: 'Lettuce',      group: 'Leafy greens' },
  { value: 'SPINACH',    label: 'Spinach',      group: 'Leafy greens' },
  { value: 'KALE',       label: 'Kale',         group: 'Leafy greens' },
  { value: 'ARUGULA',    label: 'Arugula',      group: 'Leafy greens' },
  { value: 'RADISH',     label: 'Radish',       group: 'Leafy greens' },
  { value: 'CHARD',      label: 'Chard',        group: 'Leafy greens' },
  { value: 'PAK_CHOI',   label: 'Pak choi',     group: 'Leafy greens' },
  { value: 'CELERY',     label: 'Celery',       group: 'Leafy greens' },
  { value: 'POTATO', label: 'Potato', group: 'Root vegetables' },
  { value: 'CARROT', label: 'Carrot', group: 'Root vegetables' },
  { value: 'BEETROOT', label: 'Beetroot', group: 'Root vegetables' },
  { value: 'ONION', label: 'Onion', group: 'Onion family' },
  { value: 'GARLIC', label: 'Garlic', group: 'Onion family' },
  { value: 'LEEK', label: 'Leek', group: 'Onion family' },
  { value: 'SPRING_ONION', label: 'Spring onion', group: 'Onion family' },
  { value: 'CABBAGE', label: 'Cabbage', group: 'Cabbage family' },
  { value: 'BROCCOLI', label: 'Broccoli', group: 'Cabbage family' },
  { value: 'CAULIFLOWER', label: 'Cauliflower', group: 'Cabbage family' },
  { value: 'KOHLRABI', label: 'Kohlrabi', group: 'Cabbage family' },
  { value: 'BASIL',      label: 'Basil',        group: 'Herbs' },
  { value: 'MINT',       label: 'Mint',         group: 'Herbs' },
  { value: 'PARSLEY',    label: 'Parsley',      group: 'Herbs' },
  { value: 'CILANTRO',   label: 'Cilantro',     group: 'Herbs' },
  { value: 'CHIVE',      label: 'Chive',        group: 'Herbs' },
  { value: 'OREGANO',    label: 'Oregano',      group: 'Herbs' },
  { value: 'THYME',      label: 'Thyme',        group: 'Herbs' },
  { value: 'ROSEMARY',   label: 'Rosemary',     group: 'Herbs' },
  { value: 'DILL',       label: 'Dill',         group: 'Herbs' },
  { value: 'LEMON_BALM', label: 'Lemon balm',   group: 'Herbs' },
  { value: 'STRAWBERRY', label: 'Strawberry',   group: 'Fruit' },
  { value: 'RASPBERRY', label: 'Raspberry', group: 'Fruit' },
  { value: 'CURRANT', label: 'Currant (black or red)', group: 'Fruit' },
  { value: 'GOOSEBERRY', label: 'Gooseberry', group: 'Fruit' },
  { value: 'BLUEBERRY', label: 'Blueberry', group: 'Fruit' },
  { value: 'RHUBARB', label: 'Rhubarb', group: 'Fruit' },
  { value: 'GRAPES',     label: 'Grapes',       group: 'Fruit' },
  { value: 'MELON',      label: 'Melon',        group: 'Fruit' },
  { value: 'WATERMELON', label: 'Watermelon',   group: 'Fruit' },
  { value: 'FIG',        label: 'Fig',          group: 'Fruit' },
  { value: 'PEACH',      label: 'Peach or nectarine', group: 'Fruit' },
];

export type WaterAmount = 1 | 2 | 3;
export type WateringFrequency = 'once_week' | 'twice_week' | 'once_two_weeks' | 'other';
export type FertilizerFrequency = 'once_week' | 'once_two_weeks' | 'once_month' | 'other';
export type HarvestRecommendation = 'yes' | 'maybe' | 'no';

export interface PlantCare {
  waterAmount: WaterAmount | null;
  waterFrequency: WateringFrequency | null;
  waterFrequencyOther: string | null;
  fertilizerFrequency: FertilizerFrequency | null;
  fertilizerFrequencyOther: string | null;
  fertilizerType: string | null;
}

/** Ratings are optional; a summary has at least one field. */
export interface HarvestSummary {
  taste: number | null;
  fertility: number | null;
  recommendation: HarvestRecommendation | null;
  notes: string | null;
  archivedAt: string;
}

/** What archive / rate sends: only the fields that were set. */
export interface HarvestSummaryInput {
  taste?: number;
  fertility?: number;
  recommendation?: HarvestRecommendation;
  notes?: string;
}

export interface Plant {
  id: string;
  name: string;
  type: PlantType;
  plantedDate: Date;
  count: number;
  monitored: boolean;
  archived: boolean;
  archivedAt: Date | null;
  code: string | null;
  care: PlantCare | null;
  harvestSummary: HarvestSummary | null;
  /** Only set for OTHER. */
  cropName: string | null;
  variety: string | null;
  startedFrom: StartedFrom | null;
  /** When the planting was added (null for very old records). */
  createdAt: Date | null;
  /** Sum of harvest amounts, one row per unit used. */
  harvestTotals?: HarvestTotal[];
  /** The bed this planting grows in; null/undefined = not placed yet. */
  bedId?: string | null;
  /** Growth milestones the grower marked, and the seed packet's days to harvest (see core/utils/growth.ts). */
  sproutedDate?: Date | null;
  plantedOutDate?: Date | null;
  daysToHarvest?: number | null;
}

export interface PlantGrowthInput {
  sproutedDate: string | null;
  plantedOutDate: string | null;
  daysToHarvest: number | null;
}

export interface HarvestTotal {
  unit: 'count' | 'kg';
  total: number;
}

const PLANT_FIELDS = `id name type plantedDate count monitored archived archivedAt code
  cropName variety startedFrom createdAt
  care { waterAmount waterFrequency waterFrequencyOther fertilizerFrequency fertilizerFrequencyOther fertilizerType }
  harvestSummary { taste fertility recommendation notes archivedAt }
  harvestTotals { unit total }
  bedId sproutedDate plantedOutDate daysToHarvest`;

const SET_PLANT_GROWTH = gql`
  mutation SetPlantGrowth($id: String!, $sproutedDate: String, $plantedOutDate: String, $daysToHarvest: Int) {
    setPlantGrowth(id: $id, sproutedDate: $sproutedDate, plantedOutDate: $plantedOutDate, daysToHarvest: $daysToHarvest) { ${PLANT_FIELDS} }
  }
`;

const SET_ARCHIVED = gql`
  mutation SetPlantArchived($id: String!, $archived: Boolean!) {
    setPlantArchived(id: $id, archived: $archived) { ${PLANT_FIELDS} }
  }
`;

const PLANTS_QUERY_ALL = gql`
  query GetAllPlants {
    plants(includeArchived: true) { ${PLANT_FIELDS} }
  }
`;

const ADD_PLANT = gql`
  mutation AddPlant($name: String!, $type: PlantType!, $plantedDate: String!, $count: Int!, $care: PlantCareInput,
                    $cropName: String, $variety: String, $startedFrom: StartedFrom, $bedId: String) {
    addPlant(name: $name, type: $type, plantedDate: $plantedDate, count: $count, care: $care,
             cropName: $cropName, variety: $variety, startedFrom: $startedFrom, bedId: $bedId) { ${PLANT_FIELDS} }
  }
`;

const UPDATE_PLANT = gql`
  mutation UpdatePlant($id: String!, $name: String!, $type: PlantType!, $plantedDate: String!, $count: Int!, $care: PlantCareInput,
                       $cropName: String, $variety: String, $startedFrom: StartedFrom) {
    updatePlant(id: $id, name: $name, type: $type, plantedDate: $plantedDate, count: $count, care: $care,
                cropName: $cropName, variety: $variety, startedFrom: $startedFrom) { ${PLANT_FIELDS} }
  }
`;

const ARCHIVE_PLANTS = gql`
  mutation ArchivePlants($ids: [String!]!) {
    archivePlants(ids: $ids)
  }
`;

const ARCHIVE_PLANT_WITH_SUMMARY = gql`
  mutation ArchivePlantWithSummary($id: String!, $summary: HarvestSummaryInput) {
    archivePlantWithSummary(id: $id, summary: $summary) { ${PLANT_FIELDS} }
  }
`;

const SET_HARVEST_SUMMARY = gql`
  mutation SetHarvestSummary($id: String!, $summary: HarvestSummaryInput!) {
    setHarvestSummary(id: $id, summary: $summary) { ${PLANT_FIELDS} }
  }
`;

const MOVE_PLANTS = gql`
  mutation MovePlants($ids: [String!]!, $bedId: String) {
    movePlants(ids: $ids, bedId: $bedId)
  }
`;

const REMOVE_PLANT = gql`
  mutation RemovePlant($id: String!) {
    removePlant(id: $id)
  }
`;

/** Drop empty strings/nulls so the input matches the optional schema fields. */
function stripCare(care: PlantCare | null): PlantCare | null {
  if (!care) return null;
  const out: any = {};
  if (care.waterAmount) out.waterAmount = care.waterAmount;
  if (care.waterFrequency) out.waterFrequency = care.waterFrequency;
  if (care.waterFrequencyOther?.trim()) out.waterFrequencyOther = care.waterFrequencyOther.trim();
  if (care.fertilizerFrequency) out.fertilizerFrequency = care.fertilizerFrequency;
  if (care.fertilizerFrequencyOther?.trim()) out.fertilizerFrequencyOther = care.fertilizerFrequencyOther.trim();
  if (care.fertilizerType?.trim()) out.fertilizerType = care.fertilizerType.trim();
  return Object.keys(out).length > 0 ? out : null;
}

/** Everything addPlant/updatePlant need. */
export interface PlantInput {
  name: string;
  type: PlantType;
  plantedDate: Date;
  count: number;
  care: PlantCare | null;
  cropName: string | null;
  variety: string | null;
  startedFrom: StartedFrom | null;
}

/** The current values of a planting, for an update that changes only some of them. */
export function plantInputFrom(p: Plant): PlantInput {
  return {
    name: p.name, type: p.type, plantedDate: p.plantedDate, count: p.count, care: p.care,
    cropName: p.cropName, variety: p.variety, startedFrom: p.startedFrom,
  };
}

function plantVariables(input: PlantInput) {
  return {
    name: input.name.trim(),
    type: input.type,
    plantedDate: dayjs(input.plantedDate).toISOString(),
    count: input.count,
    care: stripCare(input.care),
    cropName: input.type === 'OTHER' ? input.cropName?.trim() || null : null,
    variety: input.variety?.trim() || null,
    startedFrom: input.startedFrom,
  };
}

function optionalDate(value: string | null | undefined): Date | null {
  return value && dayjs(value).isValid() ? dayjs(value).toDate() : null;
}

interface RawPlant {
  id: string; name: string; type: string; plantedDate: string;
  count: number; monitored: boolean; archived: boolean; archivedAt: string | null; code: string | null;
  care: PlantCare | null;
  harvestSummary: HarvestSummary | null;
  cropName: string | null; variety: string | null; startedFrom: StartedFrom | null; createdAt: string | null;
  harvestTotals?: HarvestTotal[] | null;
  bedId?: string | null;
  sproutedDate?: string | null;
  plantedOutDate?: string | null;
  daysToHarvest?: number | null;
}

@Injectable({ providedIn: 'root' })
export class PlantService {
  private client: ApolloClient;
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);
  private allPlants = signal<Plant[]>([]);
  plantsLoading = signal(true);
  /** True when the last attempt to load the plant list failed. */
  plantsError = signal(false);
  /** What the failed load was, for the Report button on the load-error panel. */
  plantsErrorReport = signal<ToastReport | null>(null);

  // Default `plants` excludes archived for backwards compatibility with all existing callers
  // Sort by type then by name so plants of the same kind cluster together.
  private byTypeThenName = (a: Plant, b: Plant) =>
    a.type.localeCompare(b.type) || a.name.localeCompare(b.name);

  plants = computed(() => this.allPlants().filter(p => !p.archived).sort(this.byTypeThenName));
  archivedPlants = computed(() => this.allPlants().filter(p => p.archived).sort(this.byTypeThenName));

  constructor(gqlClient: GraphQLClientService) {
    this.client = gqlClient.client;
    this.loadPlants();
  }

  /** Localised plant type label, e.g. TOMATO → "Tomato" / "Tomat". */
  getTypeLabel(type: PlantType | string): string {
    return this.transloco.translate(`plantTypes.${type}`);
  }

  /** Plural crop label used in display names and headings: "Tomatoes", or the typed name for OTHER. */
  pluralLabel(type: PlantType, cropName: string | null): string {
    if (type === 'OTHER') return cropName?.trim() || this.transloco.translate('plantTypes.OTHER');
    return this.transloco.translate(`cropPlural.${type}`);
  }

  /** Singular crop label for a planting: "Tomato", or the typed name for OTHER. */
  cropLabel(p: Pick<Plant, 'type' | 'cropName'>): string {
    if (p.type === 'OTHER') return p.cropName?.trim() || this.transloco.translate('plantTypes.OTHER');
    return this.getTypeLabel(p.type);
  }

  /** Re-fetch the plant list (used by pull-to-refresh on the Plants page). */
  reload() { this.loadPlants(); }

  private loadPlants() {
    this.plantsLoading.set(true);
    this.plantsError.set(false);
    this.client
      .query<{ plants: RawPlant[] }>({ query: PLANTS_QUERY_ALL, fetchPolicy: 'network-only' })
      .then(result => {
        this.allPlants.set(this.mapPlants(result.data?.plants ?? []));
        this.plantsError.set(false);
      })
      .catch(err => {
        console.error('Failed to load plants:', err);
        const report = reportFor('loadPlants', err);
        this.plantsErrorReport.set(report);
        this.plantsError.set(true);
        // With no list yet, the pages show the load-error panel (with Report) instead of a toast.
        if (this.allPlants().length > 0) this.toast.error('common.loadFailedBody', undefined, report);
      })
      .finally(() => this.plantsLoading.set(false));
  }

  private mapPlants(raw: RawPlant[]): Plant[] {
    return raw.map(p => {
      const parsed = dayjs(p.plantedDate);
      return {
        ...p,
        type: p.type as PlantType,
        plantedDate: parsed.isValid() ? parsed.toDate() : new Date(),
        count: p.count ?? 1,
        monitored: p.monitored ?? true,
        archived: p.archived ?? false,
        archivedAt: p.archivedAt && dayjs(p.archivedAt).isValid() ? dayjs(p.archivedAt).toDate() : null,
        code: p.code ?? null,
        care: p.care ?? null,
        harvestSummary: p.harvestSummary ?? null,
        cropName: p.cropName ?? null,
        variety: p.variety ?? null,
        startedFrom: p.startedFrom ?? null,
        createdAt: p.createdAt && dayjs(p.createdAt).isValid() ? dayjs(p.createdAt).toDate() : null,
        harvestTotals: p.harvestTotals ?? [],
        bedId: p.bedId ?? null,
        sproutedDate: optionalDate(p.sproutedDate),
        plantedOutDate: optionalDate(p.plantedOutDate),
        daysToHarvest: p.daysToHarvest ?? null,
      };
    });
  }

  /** Adds a planting, optionally straight into a bed. */
  add(input: PlantInput, bedId: string | null = null): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ addPlant: RawPlant }>({
        mutation: ADD_PLANT,
        variables: { ...plantVariables(input), bedId },
      }).then(result => {
        const mapped = this.mapPlants([result.data!.addPlant])[0];
        this.allPlants.update(ps => [...ps, mapped]);
        return mapped;
      })
    );
  }

  update(id: string, input: PlantInput): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ updatePlant: RawPlant }>({
        mutation: UPDATE_PLANT,
        variables: { id, ...plantVariables(input) },
      }).then(result => {
        const mapped = this.mapPlants([result.data!.updatePlant])[0];
        this.allPlants.update(ps => ps.map(p => p.id === id ? mapped : p));
        return mapped;
      })
    );
  }

  /** Archives a planting; `summary` null archives without ratings. */
  archiveWithSummary(id: string, summary: HarvestSummaryInput | null): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ archivePlantWithSummary: RawPlant }>({
        mutation: ARCHIVE_PLANT_WITH_SUMMARY,
        variables: { id, summary },
      }).then(result => this.replacePlant(id, result.data!.archivePlantWithSummary))
    );
  }

  /** Adds or replaces the ratings of an archived planting ("Rate harvest"). */
  setHarvestSummary(id: string, summary: HarvestSummaryInput): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ setHarvestSummary: RawPlant }>({
        mutation: SET_HARVEST_SUMMARY,
        variables: { id, summary },
      }).then(result => this.replacePlant(id, result.data!.setHarvestSummary))
    );
  }

  /** Saves the growth details (milestones and the seed packet's days); null clears one. */
  setGrowth(id: string, growth: PlantGrowthInput): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ setPlantGrowth: RawPlant }>({
        mutation: SET_PLANT_GROWTH,
        variables: { id, ...growth },
      }).then(result => this.replacePlant(id, result.data!.setPlantGrowth))
    );
  }

  private replacePlant(id: string, raw: RawPlant): Plant {
    const mapped = this.mapPlants([raw])[0];
    this.allPlants.update(ps => ps.map(p => (p.id === id ? mapped : p)));
    return mapped;
  }

  remove(id: string): Observable<boolean> {
    return defer(() =>
      this.client.mutate<{ removePlant: boolean }>({
        mutation: REMOVE_PLANT,
        variables: { id },
      }).then(() => {
        this.allPlants.update(ps => ps.filter(p => p.id !== id));
        return true;
      })
    );
  }

  setArchived(id: string, archived: boolean): Observable<Plant> {
    return defer(() =>
      this.client.mutate<{ setPlantArchived: RawPlant }>({
        mutation: SET_ARCHIVED,
        variables: { id, archived },
      }).then(result => {
        const mapped = this.mapPlants([result.data!.setPlantArchived])[0];
        this.allPlants.update(ps => ps.map(p => p.id === id ? mapped : p));
        return mapped;
      })
    );
  }

  /** Archive several active plants at once (no harvest summary). Reloads to pick up archivedAt. */
  /** Moves plantings into a bed, or out of every bed with null. */
  movePlants(ids: string[], bedId: string | null): Observable<number> {
    return defer(() =>
      this.client.mutate<{ movePlants: number }>({
        mutation: MOVE_PLANTS,
        variables: { ids, bedId },
      }).then(result => {
        const set = new Set(ids);
        this.allPlants.update(ps => ps.map(p => (set.has(p.id) ? { ...p, bedId } : p)));
        return result.data?.movePlants ?? 0;
      })
    );
  }

  /** Bed removed on the server: its plantings are not placed any more. */
  clearBeds(bedIds: string[]) {
    const gone = new Set(bedIds);
    this.allPlants.update(ps => ps.map(p => (p.bedId && gone.has(p.bedId) ? { ...p, bedId: null } : p)));
  }

  archiveMany(ids: string[]): Observable<number> {
    return defer(() =>
      this.client.mutate<{ archivePlants: number }>({
        mutation: ARCHIVE_PLANTS,
        variables: { ids },
      }).then(result => {
        this.loadPlants();
        return result.data?.archivePlants ?? 0;
      })
    );
  }

  readonly typeGroups = Array.from(
    PLANT_TYPE_OPTIONS.reduce((map, opt) => {
      if (!map.has(opt.group)) map.set(opt.group, []);
      map.get(opt.group)!.push(opt);
      return map;
    }, new Map<string, PlantTypeOption[]>())
  ).map(([name, options]) => ({ name, options }));
}
