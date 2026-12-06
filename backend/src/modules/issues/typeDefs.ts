import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type PlantIssueNote {
    at: String!
    text: String!
  }

  type PlantIssue {
    id: String!
    plantId: String!
    "Catalog key such as powdery_mildew, or other."
    key: String!
    "The grower's own name, for key other."
    customName: String
    symptoms: [String!]!
    "open or resolved"
    status: String!
    startedAt: String!
    resolvedAt: String
    "When Home next asks whether it is better (open problems only)."
    followUpAt: String
    notes: [PlantIssueNote!]!
  }

  type PlantIssueStat {
    key: String!
    count: Int!
    resolved: Int!
  }

  type Query {
    "The user's problems, newest first; for one planting when plantId is given."
    plantIssues(plantId: String): [PlantIssue!]!
    "Superuser: how often each problem was logged, and how many were resolved."
    adminPlantIssueStats: [PlantIssueStat!]!
  }

  type Mutation {
    reportPlantIssue(plantId: String!, key: String!, symptoms: [String!], customName: String): PlantIssue!
    addPlantIssueNote(id: String!, text: String!): PlantIssue!
    "status: open or resolved"
    setPlantIssueStatus(id: String!, status: String!): PlantIssue!
    "Still there: ask again in 3 days."
    postponePlantIssueFollowUp(id: String!): PlantIssue!
    removePlantIssue(id: String!): Boolean!
  }
`;
