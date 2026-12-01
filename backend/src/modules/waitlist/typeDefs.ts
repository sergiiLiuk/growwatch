import { gql } from 'graphql-tag';

export const typeDefs = gql`
  enum ProFeature { ai seasons photos report }

  type WaitlistEntry {
    joinedAt: String!
    topFeature: ProFeature
  }

  type Query {
    myWaitlist: WaitlistEntry
  }

  type Mutation {
    joinWaitlist(topFeature: ProFeature): WaitlistEntry!
    leaveWaitlist: Boolean!
  }
`;
