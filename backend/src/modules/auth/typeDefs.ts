import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type AuthPayload {
    token: String!
    email: String!
    role: String!
    userId: String!
    subscriptionTier: String!
    emailVerified: Boolean!
    features: [String!]!
  }

  type Query {
    me: AuthPayload!
  }

  type Mutation {
    login(email: String!, password: String!): AuthPayload!
    register(email: String!, password: String!, locale: String): AuthPayload!
    requestPasswordReset(email: String!): Boolean!
    resetPassword(token: String!, newPassword: String!): Boolean!
    requestEmailVerification: Boolean!
    resendVerificationEmail(email: String!): Boolean!
    verifyEmail(token: String!): Boolean!
  }
`;
