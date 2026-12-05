import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type UserLocation {
    lat: Float!
    lng: Float!
    city: String
  }

  input UserLocationInput {
    lat: Float!
    lng: Float!
    city: String
  }

  type UserSettings {
    name: String
    frostThreshold: Float
    heatThreshold: Float
    windThreshold: Float
    alertsEnabled: Boolean
    locale: String
    smartTipsEnabled: Boolean
    morningTipTime: String
    eveningTipTime: String
    timezone: String
    location: UserLocation
    "Home hides the set-a-reminder card until this time (ISO). Null when not snoozed."
    reminderNudgeSnoozedUntil: String
    "Home hides the All caught up card until this time (ISO). Null when shown."
    caughtUpHiddenUntil: String
    "When Not now was tapped on the Plants beds card (ISO). Null while it may show."
    bedsNudgeDismissedAt: String
    "The early-access strip is hidden until this time (ISO). Null when shown."
    feedbackStripHiddenUntil: String
    "When the Home feedback card was answered (ISO). Null when not yet."
    feedbackAskedAt: String
  }

  type Query {
    myUserSettings: UserSettings!
  }

  type Mutation {
    updateUserSettings(
      name: String
      frostThreshold: Float
      heatThreshold: Float
      windThreshold: Float
      alertsEnabled: Boolean
      locale: String
      smartTipsEnabled: Boolean
      morningTipTime: String
      eveningTipTime: String
      timezone: String
      location: UserLocationInput
    ): UserSettings!
    "Not now on the Home set-a-reminder card: hides it for 14 days."
    snoozeReminderNudge: UserSettings!
    "✕ on the Home All caught up card: hides it until the given time (the next reminder), at most a year ahead."
    hideCaughtUp(until: String!): UserSettings!
    "Not now on the Plants beds card: it never shows again."
    dismissBedsNudge: UserSettings!
  }
`;
