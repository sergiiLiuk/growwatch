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
  }
`;
