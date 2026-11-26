import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type Query {
    exportMyData: String!
    "False for accounts created through Google sign-in that never set a password."
    myAccountHasPassword: Boolean!
  }

  type Mutation {
    "Accounts with a password confirm with it; accounts without one confirm by typing their email address."
    deleteMyAccount(password: String, confirmEmail: String): Boolean!
  }
`;
