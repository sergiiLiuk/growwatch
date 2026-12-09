import { gql } from 'graphql-tag';

export const typeDefs = gql`
  enum PlantType {
    TOMATO
    PEPPER
    CUCUMBER
    ZUCCHINI
    EGGPLANT
    LETTUCE
    SPINACH
    KALE
    ARUGULA
    RADISH
    BASIL
    MINT
    PARSLEY
    CILANTRO
    CHIVE
    OREGANO
    THYME
    ROSEMARY
    STRAWBERRY
    GRAPES
    MELON
    WATERMELON
    CHILI
    SQUASH
    PHYSALIS
    BEAN
    PEA
    CHARD
    PAK_CHOI
    SPRING_ONION
    CELERY
    DILL
    LEMON_BALM
    FIG
    PEACH
    POTATO
    CARROT
    BEETROOT
    ONION
    GARLIC
    LEEK
    CABBAGE
    BROCCOLI
    CAULIFLOWER
    KOHLRABI
    BUSH_BEAN
    BROAD_BEAN
    SWEET_CORN
    RHUBARB
    RASPBERRY
    CURRANT
    GOOSEBERRY
    BLUEBERRY
    OTHER
  }

  enum StartedFrom {
    seed
    seedling
  }

  type PlantCare {
    waterAmount: Int
    waterFrequency: String
    waterFrequencyOther: String
    fertilizerFrequency: String
    fertilizerFrequencyOther: String
    fertilizerType: String
  }

  input PlantCareInput {
    waterAmount: Int
    waterFrequency: String
    waterFrequencyOther: String
    fertilizerFrequency: String
    fertilizerFrequencyOther: String
    fertilizerType: String
  }

  "Ratings are optional; a summary has at least one field."
  type HarvestSummary {
    taste: Int
    fertility: Int
    recommendation: String
    notes: String
    archivedAt: String!
  }

  input HarvestSummaryInput {
    taste: Int
    fertility: Int
    recommendation: String
    notes: String
  }

  type Plant {
    id: String!
    name: String!
    type: PlantType!
    plantedDate: String!
    count: Int!
    monitored: Boolean!
    archived: Boolean!
    archivedAt: String
    code: String
    care: PlantCare
    harvestSummary: HarvestSummary
    cropName: String
    variety: String
    startedFrom: StartedFrom
    createdAt: String
    "Sum of harvest amounts for this planting, one row per unit used."
    harvestTotals: [HarvestTotal!]!
    "The bed this planting grows in; null = not placed yet."
    bedId: String
    "Growth milestones the grower marked (ISO dates); they sharpen the harvest estimate."
    sproutedDate: String
    plantedOutDate: String
    "Days to first harvest from the seed packet; null = the crop's typical range."
    daysToHarvest: Int
  }

  enum HarvestUnit {
    count
    kg
  }

  type HarvestTotal {
    unit: HarvestUnit!
    total: Float!
  }

  enum PlantActionType {
    water
    fertilize
    prune
    harvest
    bloom
    note
  }

  type PlantAction {
    id: String!
    plantId: String!
    type: PlantActionType!
    note: String
    "Harvest entries only."
    amount: Float
    unit: HarvestUnit
    createdAt: String!
  }

  enum PlantEventStatus {
    completed
    upcoming
  }

  type PlantEvent {
    id: String!
    plantId: String!
    plantName: String!
    plantType: PlantType!
    type: PlantActionType!
    scheduledAt: String!
    status: PlantEventStatus!
    note: String
  }

  type Query {
    plants(includeArchived: Boolean): [Plant!]!
    plantActions(plantId: String, limit: Int): [PlantAction!]!
    plantEvents(from: String!, to: String!): [PlantEvent!]!
  }

  type Mutation {
    addPlant(name: String!, type: PlantType!, plantedDate: String!, count: Int!, care: PlantCareInput,
             cropName: String, variety: String, startedFrom: StartedFrom, bedId: String): Plant!
    updatePlant(id: String!, name: String!, type: PlantType!, plantedDate: String!, count: Int!, care: PlantCareInput,
                cropName: String, variety: String, startedFrom: StartedFrom): Plant!
    removePlant(id: String!): Boolean!
    setPlantMonitored(id: String!, monitored: Boolean!): Plant!
    setPlantArchived(id: String!, archived: Boolean!): Plant!
    archivePlants(ids: [String!]!): Int!
    archivePlantWithSummary(id: String!, summary: HarvestSummaryInput): Plant!
    setHarvestSummary(id: String!, summary: HarvestSummaryInput!): Plant!
    "Sets the growth details; null clears one."
    setPlantGrowth(id: String!, sproutedDate: String, plantedOutDate: String, daysToHarvest: Int): Plant!
    logPlantAction(plantId: String!, type: PlantActionType!, note: String, amount: Float, unit: HarvestUnit): PlantAction!
    updatePlantAction(id: String!, note: String, amount: Float, unit: HarvestUnit): PlantAction!
    removePlantAction(id: String!): Boolean!
  }
`;
