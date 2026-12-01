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
    "One-time reminder: fires once, then switches off when that care is logged."
    once: Boolean!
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
    """
    once: a one-time reminder (intervalDays is kept for switching back). Omitted leaves it as it was.
    startOn: YYYY-MM-DD in the user's time zone, today or later; the next reminder is that day at notifyTime.
    Omitted: counted from the last matching care entry, or from now.
    """
    setPlantReminder(plantId: String!, actionType: ReminderActionType!, intervalDays: Int!, enabled: Boolean!, notifyTime: String, once: Boolean, startOn: String): PlantReminder!
    removePlantReminder(id: String!): Boolean!
    snoozeReminder(id: String!, hours: Int): PlantReminder!
    subscribeToPush(subscription: PushSubscriptionInput!): Boolean!
    unsubscribeFromPush(endpoint: String!): Boolean!
  }
`;
