import { gql } from 'graphql-tag';

export const typeDefs = gql`
  enum ReminderActionType {
    water
    fertilize
    note
  }

  type PlantReminder {
    id: String!
    plantId: String!
    actionType: ReminderActionType!
    intervalDays: Int!
    notifyTime: String
    nextDueAt: String!
    snoozedUntil: String
    enabled: Boolean!
  }

  input PushSubscriptionInput {
    endpoint: String!
    p256dh: String!
    auth: String!
  }

  type Query {
    plantReminders(plantId: String): [PlantReminder!]!
    vapidPublicKey: String
  }

  type Mutation {
    setPlantReminder(plantId: String!, actionType: ReminderActionType!, intervalDays: Int!, enabled: Boolean!, notifyTime: String): PlantReminder!
    disableAllReminders: Int!
    removePlantReminder(id: String!): Boolean!
    snoozeReminder(id: String!, hours: Int): PlantReminder!
    subscribeToPush(subscription: PushSubscriptionInput!): Boolean!
    unsubscribeFromPush(endpoint: String!): Boolean!
  }
`;
