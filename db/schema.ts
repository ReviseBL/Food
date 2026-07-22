import { integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const votingRooms = sqliteTable("voting_rooms", {
  id: text("id").primaryKey(),
  location: text("location").notNull(),
  latitude: real("latitude"),
  longitude: real("longitude"),
  radiusKm: integer("radius_km").notNull(),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const votingVotes = sqliteTable("voting_votes", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull().references(() => votingRooms.id, { onDelete: "cascade" }),
  participantId: text("participant_id").notNull(),
  participantName: text("participant_name").notNull(),
  firstChoice: text("first_choice").notNull(),
  secondChoice: text("second_choice"),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [
  uniqueIndex("voting_votes_room_participant_idx").on(table.roomId, table.participantId),
]);
