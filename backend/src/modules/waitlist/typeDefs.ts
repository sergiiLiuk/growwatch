import { gql } from 'graphql-tag';

export const typeDefs = gql`
  enum ProFeature { ai seasons photos report }

  type WaitlistEntry {
    joinedAt: String!
    topFeature: ProFeature
    "Free text: what the user would most like in Pro. Null when none."
    wish: String
  }

  type Query {
    myWaitlist: WaitlistEntry
  }

  type Mutation {
    "Joins or updates the entry. A blank wish clears it; more than 500 characters fails with pro.wishTooLong."
    joinWaitlist(topFeature: ProFeature, wish: String): WaitlistEntry!
    leaveWaitlist: Boolean!
  }
`;
