import { gql } from 'graphql-tag';

export const typeDefs = gql`
  enum GreenhouseJobKind {
    closeUp
    windSecure
    shadeWater
    ventClose
    ventOpen
  }

  "A job for today from the outdoor forecast at the user's saved location."
  type GreenhouseJob {
    job: GreenhouseJobKind!
    "Local date, YYYY-MM-DD."
    day: String!
    "The forecast value the job is about: °C, or m/s for windSecure."
    value: Float!
  }

  type Query {
    "Today's jobs that are not marked done. Empty without a saved location or with weather warnings off."
    greenhouseJobs: [GreenhouseJob!]!
  }

  type Mutation {
    markGreenhouseJobDone(job: GreenhouseJobKind!, day: String!): Boolean!
    "Undo for markGreenhouseJobDone."
    unmarkGreenhouseJobDone(job: GreenhouseJobKind!, day: String!): Boolean!
  }
`;
