import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type Query {
    exportMyData: String!
  }

  type Mutation {
    deleteMyAccount(password: String!): Boolean!
  }
`;
