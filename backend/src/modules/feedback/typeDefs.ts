import { gql } from 'graphql-tag';

export const typeDefs = gql`
  input FeedbackContextInput {
    appVersion: String
    page: String
    userAgent: String
    viewport: String
    language: String
    failedAction: String
  }

  type FeedbackContext {
    appVersion: String
    page: String
    userAgent: String
    viewport: String
    language: String
    failedAction: String
  }

  type Feedback {
    id: ID!
    email: String!
    "problem | idea | other"
    type: String!
    message: String!
    context: FeedbackContext
    "new | done"
    status: String!
    createdAt: String!
    doneAt: String
  }

  type Query {
    "True when Home should ask for feedback: account at least 7 days old, at least one care action, not asked before."
    feedbackAskDue: Boolean!
    "Superuser: reports, newest first. status new | done; omitted means all. limit defaults to 50 (max 100)."
    feedback(status: String, offset: Int, limit: Int): [Feedback!]!
    "Superuser: number of reports with status new."
    feedbackNewCount: Int!
  }

  type Mutation {
    "Fails with feedback.invalidType, feedback.tooShort, feedback.tooLong or feedback.rateLimited (5 per hour)."
    sendFeedback(type: String!, message: String!, context: FeedbackContextInput): Boolean!
    "Hides the early-access strip for 14 days; returns the hidden-until ISO date."
    hideFeedbackStrip: String!
    "Records that the Home feedback card was answered (first time only)."
    markFeedbackAsked: Boolean!
    "Superuser: mark a report done or new."
    setFeedbackStatus(id: ID!, status: String!): Feedback!
  }
`;
