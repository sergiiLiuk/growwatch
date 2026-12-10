import { gql } from 'graphql-tag';

export const typeDefs = gql`
  "seasons is no longer offered; kept so earlier answers stay readable."
  enum ProFeature { photos shared report gardens ai seasons }

  type WaitlistEntry {
    joinedAt: String!
    "The first picked feature (older clients)."
    topFeature: ProFeature
    "Every feature the user picked; empty = no preference."
    features: [ProFeature!]!
    "Free text: what the user would most like in Pro. Null when none."
    wish: String
  }

  type Query {
    myWaitlist: WaitlistEntry
  }

  type Mutation {
    """
    Joins or updates the entry. \`features\` (any number) wins over the older single \`topFeature\`.
    A blank wish clears it; more than 500 characters fails with pro.wishTooLong.
    """
    joinWaitlist(topFeature: ProFeature, features: [ProFeature!], wish: String): WaitlistEntry!
    leaveWaitlist: Boolean!
  }
`;
