import { gql } from 'graphql-tag';

export const typeDefs = gql`
  type Bed {
    id: String!
    greenhouseId: String!
    name: String!
    order: Int!
  }

  type Greenhouse {
    id: String!
    name: String!
    order: Int!
    "Beds in the user's order."
    beds: [Bed!]!
  }

  type Query {
    "The user's greenhouses with their beds, in order."
    greenhouses: [Greenhouse!]!
  }

  type Mutation {
    addGreenhouse(name: String!): Greenhouse!
    renameGreenhouse(id: String!, name: String!): Greenhouse!
    "Deletes the greenhouse and its beds; their plantings become not placed."
    removeGreenhouse(id: String!): Boolean!
    "Adds a bed. Without greenhouseId it goes in the first greenhouse, created as needed."
    addBed(name: String!, greenhouseId: String): Bed!
    renameBed(id: String!, name: String!): Bed!
    "Deletes the bed; its plantings become not placed."
    removeBed(id: String!): Boolean!
    "Sets the order of a greenhouse's beds; ids not listed keep their place after the listed ones."
    reorderBeds(greenhouseId: String!, ids: [String!]!): [Bed!]!
    "Moves plantings to a bed, or out of every bed with bedId null. Returns the number moved."
    movePlants(ids: [String!]!, bedId: String): Int!
  }
`;
