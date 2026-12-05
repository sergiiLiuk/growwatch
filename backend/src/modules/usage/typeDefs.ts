import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type UsageItem {
    "Event name, e.g. page.sow or sow.sowTap."
    name: String!
    "How often it happened in the period."
    count: Int!
    "How many different users did it."
    users: Int!
  }

  type UsageReport {
    "Users with any recorded event in the period."
    activeUsers: Int!
    items: [UsageItem!]!
  }

  type Query {
    "Superuser: page and feature use over the last N days (1-90)."
    adminUsage(days: Int!): UsageReport!
  }

  type Mutation {
    "Records a batch of usage events for the signed-in user. Unknown names are ignored. Always true."
    trackUsage(events: [String!]!): Boolean!
  }
`;
