import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type User {
    id: String!
    email: String!
    role: String!
    subscriptionTier: String!
    createdAt: String!
    plantCount: Int!
    lastActiveAt: String
    emailVerified: Boolean!
    "Language saved in the user's settings; null when they never chose one."
    locale: String
  }

  "Sign-ups and active users on one UTC day (superusers left out)."
  type DayActivity {
    day: String!
    signups: Int!
    active: Int!
  }

  type Stage {
    count: Int!
    of: Int!
    pending: Int!
    target: Float!
  }

  type FeatureCount {
    "Null means the entry gave no answer."
    feature: String
    count: Int!
  }

  type Funnel {
    start: String!
    signups: Int!
    activation: Stage!
    retention: Stage!
    proInterest: Stage!
    topFeatures: [FeatureCount!]!
    "Waitlist wishes, newest first."
    wishes: [Wish!]!
    "Most common names typed for Other crops, all accounts."
    topOtherCrops: [CropCount!]!
  }

  type CropCount {
    name: String!
    count: Int!
  }

  type Wish {
    text: String!
    joinedAt: String!
    locale: String
  }

  type ReminderDay {
    day: String!
    notified: Int!
    sent: Int!
    undelivered: Int!
    failed: Int!
  }

  "Whether reminders are going out: the last check, push setup and the last 7 days."
  type ReminderHealth {
    lastPassAt: String
    retrying: Int!
    pushConfigured: Boolean!
    heartbeatConfigured: Boolean!
    devices: Int!
    usersWithPush: Int!
    days: [ReminderDay!]!
  }

  type Query {
    allUsers: [User!]!
    adminFunnel: Funnel!
    adminReminderHealth: ReminderHealth!
    "Sign-ups and active users per day for the last days (max 90), oldest first, today last."
    adminDailyActivity(days: Int!): [DayActivity!]!
  }

  type Mutation {
    setSubscriptionTier(userId: String!, tier: String!): User!
    adminUpdateUser(userId: String!, email: String, role: String, tier: String): User!
    adminDeleteUser(userId: String!): Boolean!
  }
`;
