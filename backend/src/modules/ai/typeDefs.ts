import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type SmartTip {
    id: String!
    plantId: String!
    text: String!
    source: String!
    cycle: String
    generatedAt: String!
  }

  type DailyBriefing {
    id: String!
    cycle: String!
    overview: String!
    source: String!
    generatedAt: String!
  }

  type Query {
    smartTip(plantId: String!): SmartTip
    dailyBriefing: DailyBriefing
  }

  type Mutation {
    regenerateBriefing: DailyBriefing
  }
`;
